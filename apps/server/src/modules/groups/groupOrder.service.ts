import { Prisma, type PrismaClient } from "@prisma/client";
import {
  CITY_FALLBACK_COORDINATES,
  rupeesToPaise,
  type City,
  type CreateGroupOrderRequest,
  type UpdateGroupOrderRequest
} from "@twiggy-genie/shared";
import { generateOpaqueToken } from "../../utils/tokenGenerator.js";
import { hashToken } from "../../security/tokenHash.js";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError
} from "../../utils/errors.js";
import { evaluateRestaurantAvailability } from "../availability/restaurantHours.service.js";
import { calculateCartPricing } from "../pricing/pricing.service.js";
import {
  getHighValueChallengeTtlSeconds,
  getHighValueThresholdPaise,
  getOrderConfirmationTtlSeconds
} from "../checkout/confirmation.service.js";
import { calculateHaversineKm } from "../delivery/distance.service.js";
import { calculateMultiItemEta } from "../delivery/eta.service.js";
import { evaluateDishEligibility } from "../discovery/eligibility.service.js";
import { orderEventBus } from "../events/orderEvents.service.js";
import { getNextTransitionAt, getStatusMessage } from "../orders/orderStateMachine.service.js";
import { getSimulatorConfig } from "../simulator/simulatorConfig.js";
import { groupEventBus, type GroupSseEventType } from "./groupEvents.service.js";

type DbTx = Prisma.TransactionClient;

async function lockGroupRow(tx: DbTx, groupId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM group_orders WHERE id = ${groupId} FOR UPDATE`;
}

async function appendActivity(
  tx: DbTx,
  groupOrderId: string,
  memberId: string | null,
  eventType: GroupSseEventType | "group.created",
  safeMetadata?: Record<string, unknown>
): Promise<number> {
  const last = await tx.groupActivity.findFirst({
    where: { groupOrderId },
    orderBy: { eventSequence: "desc" },
    select: { eventSequence: true }
  });
  const nextSeq = (last?.eventSequence ?? 0) + 1;
  await tx.groupActivity.create({
    data: {
      groupOrderId,
      memberId,
      eventType,
      eventSequence: nextSeq,
      safeMetadata: (safeMetadata ?? {}) as Prisma.InputJsonValue
    }
  });
  return nextSeq;
}

async function invalidateGroupConfirmations(
  tx: DbTx,
  groupOrderId: string,
  reason: string,
  now: Date
): Promise<void> {
  await tx.orderConfirmation.updateMany({
    where: {
      groupOrderId,
      consumedAt: null,
      invalidatedAt: null
    },
    data: {
      invalidatedAt: now,
      invalidationReason: reason
    }
  });
}

async function resolveGroupDeliveryContext(
  prisma: PrismaClient | DbTx,
  hostUserId: string,
  deliveryAddressId: string | null,
  restaurantLat: number,
  restaurantLng: number,
  restaurantCity: string
) {
  if (deliveryAddressId) {
    const addr = await prisma.address.findFirst({
      where: { id: deliveryAddressId, userId: hostUserId }
    });
    if (!addr) throw new NotFoundError("ADDRESS_NOT_FOUND", "Host delivery address not found.");
    return {
      city: addr.city,
      lat: addr.latitude,
      lng: addr.longitude,
      snapshot: {
        id: addr.id,
        label: addr.label,
        addressLine: addr.addressLine,
        city: addr.city,
        latitude: addr.latitude,
        longitude: addr.longitude
      },
      distanceKm: calculateHaversineKm(addr.latitude, addr.longitude, restaurantLat, restaurantLng)
    };
  }

  const def = await prisma.address.findFirst({
    where: { userId: hostUserId, isDefault: true }
  });
  if (def) {
    return {
      city: def.city,
      lat: def.latitude,
      lng: def.longitude,
      snapshot: {
        id: def.id,
        label: def.label,
        addressLine: def.addressLine,
        city: def.city,
        latitude: def.latitude,
        longitude: def.longitude
      },
      distanceKm: calculateHaversineKm(def.latitude, def.longitude, restaurantLat, restaurantLng)
    };
  }

  const fb = CITY_FALLBACK_COORDINATES[restaurantCity as City] ?? { lat: restaurantLat, lng: restaurantLng };
  return {
    city: restaurantCity,
    lat: fb.lat,
    lng: fb.lng,
    snapshot: {
      label: "City Center Fallback",
      addressLine: `${restaurantCity} Central Delivery Zone`,
      city: restaurantCity,
      latitude: fb.lat,
      longitude: fb.lng
    },
    distanceKm: calculateHaversineKm(fb.lat, fb.lng, restaurantLat, restaurantLng)
  };
}

/**
 * Deterministic integer-paise allocation of shared fees across contributing members.
 * Sum of allocated totals is guaranteed to equal totalAmountPaise.
 */
export function allocateFeesDeterministically(
  memberSubtotals: Array<{ memberId: string; subtotalPaise: number }>,
  sharedFeesPaise: number,
  totalAmountPaise: number
): Map<string, number> {
  const result = new Map<string, number>();
  const contributors = memberSubtotals.filter((m) => m.subtotalPaise > 0);
  if (contributors.length === 0) {
    for (const m of memberSubtotals) result.set(m.memberId, 0);
    return result;
  }

  const totalSub = contributors.reduce((s, m) => s + m.subtotalPaise, 0);
  let assignedFees = 0;
  for (let i = 0; i < contributors.length; i += 1) {
    const m = contributors[i]!;
    const share =
      i === contributors.length - 1
        ? sharedFeesPaise - assignedFees
        : Math.floor((sharedFeesPaise * m.subtotalPaise) / totalSub);
    assignedFees += share;
    result.set(m.memberId, m.subtotalPaise + share);
  }
  for (const m of memberSubtotals) {
    if (!result.has(m.memberId)) result.set(m.memberId, 0);
  }

  const checkSum = Array.from(result.values()).reduce((s, v) => s + v, 0);
  if (checkSum !== totalAmountPaise && contributors.length > 0) {
    const firstId = contributors[0]!.memberId;
    result.set(firstId, (result.get(firstId) ?? 0) + (totalAmountPaise - checkSum));
  }
  return result;
}

export async function createGroupOrder(
  prisma: PrismaClient,
  hostUserId: string,
  input: CreateGroupOrderRequest,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const ttlMinutes = Number.parseInt(process.env.GROUP_ORDER_TTL_MINUTES ?? "240", 10);
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000);

  const [host, restaurant] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: hostUserId }, select: { id: true, name: true } }),
    prisma.restaurant.findUnique({ where: { id: input.restaurantId } })
  ]);
  if (!restaurant) {
    throw new NotFoundError("RESTAURANT_NOT_FOUND", `Restaurant '${input.restaurantId}' not found.`);
  }
  const avail = evaluateRestaurantAvailability(restaurant, now);
  if (!avail.isCurrentlyOpen) {
    throw new AppError(400, "RESTAURANT_CLOSED", avail.reason ?? "Restaurant is currently closed.");
  }

  if (input.deliveryAddressId) {
    const addr = await prisma.address.findFirst({
      where: { id: input.deliveryAddressId, userId: hostUserId }
    });
    if (!addr) throw new NotFoundError("ADDRESS_NOT_FOUND", "Delivery address not found.");
    if (addr.city !== restaurant.city) {
      throw new ValidationError("Delivery address city must match restaurant city.");
    }
  }

  const groupBudgetPaise =
    input.groupBudgetRupees !== undefined ? rupeesToPaise(input.groupBudgetRupees) : null;

  const created = await prisma.$transaction(async (tx) => {
    const group = await tx.groupOrder.create({
      data: {
        hostUserId,
        restaurantId: restaurant.id,
        deliveryAddressId: input.deliveryAddressId ?? null,
        name: input.name,
        status: "OPEN",
        version: 1,
        groupBudgetPaise,
        budgetInclusive: input.budgetInclusive ?? true,
        maxParticipants: input.maxParticipants ?? 10,
        expiresAt
      }
    });

    const hostMember = await tx.groupMember.create({
      data: {
        groupOrderId: group.id,
        userId: hostUserId,
        displayName: host.name,
        role: "HOST",
        status: "ACTIVE"
      }
    });

    await appendActivity(tx, group.id, hostMember.id, "group.created", {
      name: group.name,
      restaurantName: restaurant.name
    });

    return group;
  });

  return getGroupOrderDetails(prisma, hostUserId, created.id, clock);
}

export async function listUserGroups(prisma: PrismaClient, userId: string) {
  const memberships = await prisma.groupMember.findMany({
    where: { userId, status: "ACTIVE" },
    include: {
      groupOrder: {
        include: {
          restaurant: true,
          members: { where: { status: "ACTIVE" }, select: { id: true } },
          items: { include: { dish: true } }
        }
      }
    },
    orderBy: { joinedAt: "desc" }
  });

  return memberships.map((m) => {
    const g = m.groupOrder;
    const subtotalPaise = g.items.reduce((s, i) => s + i.quantity * i.dish.pricePaise, 0);
    return {
      id: g.id,
      name: g.name,
      role: m.role,
      status: g.status,
      version: g.version,
      restaurant: { id: g.restaurant.id, name: g.restaurant.name, city: g.restaurant.city },
      participantCount: g.members.length,
      maxParticipants: g.maxParticipants,
      subtotalPaise,
      groupBudgetPaise: g.groupBudgetPaise,
      finalOrderId: g.finalOrderId,
      expiresAt: g.expiresAt.toISOString()
    };
  });
}

export async function getGroupOrderDetails(
  prisma: PrismaClient,
  userId: string,
  groupId: string,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const group = await prisma.groupOrder.findUnique({
    where: { id: groupId },
    include: {
      restaurant: true,
      members: { orderBy: { joinedAt: "asc" } },
      items: { include: { dish: true, member: true }, orderBy: { createdAt: "asc" } },
      activities: { orderBy: { eventSequence: "desc" }, take: 25 },
      invites: {
        where: { revokedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: "desc" },
        select: { id: true, expiresAt: true, maximumUses: true, usedCount: true, createdAt: true }
      }
    }
  });
  if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");

  const membership = group.members.find((m) => m.userId === userId && m.status === "ACTIVE");
  if (!membership) {
    throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
  }

  const activeMembers = group.members.filter((m) => m.status === "ACTIVE");
  const pricing = calculateCartPricing(
    group.items.map((i) => ({
      dishId: i.dishId,
      name: i.dish.name,
      unitPricePaise: i.dish.pricePaise,
      quantity: i.quantity
    })),
    {
      profileBudgetPaise: group.groupBudgetPaise,
      requestBudgetPaise: null,
      requestBudgetInclusive: group.budgetInclusive
    }
  );

  const memberSubtotals = activeMembers.map((m) => ({
    memberId: m.id,
    subtotalPaise: group.items
      .filter((i) => i.memberId === m.id)
      .reduce((s, i) => s + i.quantity * i.dish.pricePaise, 0)
  }));
  const sharedFees =
    pricing.deliveryFeePaise + pricing.packagingFeePaise + pricing.taxPaise - pricing.discountPaise;
  const allocatedMap = allocateFeesDeterministically(
    memberSubtotals,
    sharedFees,
    pricing.totalAmountPaise
  );

  return {
    id: group.id,
    name: group.name,
    status: group.status,
    version: group.version,
    myRole: membership.role,
    myMemberId: membership.id,
    restaurant: {
      id: group.restaurant.id,
      name: group.restaurant.name,
      city: group.restaurant.city,
      cuisine: group.restaurant.cuisine
    },
    groupBudgetPaise: group.groupBudgetPaise,
    budgetInclusive: group.budgetInclusive,
    maxParticipants: group.maxParticipants,
    expiresAt: group.expiresAt.toISOString(),
    lockedAt: group.lockedAt?.toISOString() ?? null,
    finalOrderId: group.finalOrderId,
    pricing,
    members: activeMembers.map((m) => ({
      memberId: m.id,
      displayName: m.displayName,
      role: m.role,
      readyAt: m.readyAt?.toISOString() ?? null,
      subtotalPaise: memberSubtotals.find((s) => s.memberId === m.id)?.subtotalPaise ?? 0,
      allocatedTotalPaise: allocatedMap.get(m.id) ?? 0
    })),
    items: group.items.map((i) => ({
      id: i.id,
      memberId: i.memberId,
      memberName: i.member.displayName,
      isMine: i.memberId === membership.id,
      dishId: i.dishId,
      dishName: i.dish.name,
      quantity: i.quantity,
      unitPricePaise: i.dish.pricePaise,
      lineTotalPaise: i.quantity * i.dish.pricePaise
    })),
    activeInvites: membership.role === "HOST" ? group.invites : [],
    activities: group.activities.map((a) => ({
      eventType: a.eventType,
      eventSequence: a.eventSequence,
      safeMetadata: a.safeMetadata,
      createdAt: a.createdAt.toISOString()
    }))
  };
}

export async function createGroupInvite(
  prisma: PrismaClient,
  hostUserId: string,
  groupId: string,
  opts: { maximumUses?: number; expiresInMinutes?: number } = {},
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const group = await prisma.groupOrder.findUnique({ where: { id: groupId } });
  if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
  if (group.hostUserId !== hostUserId) {
    throw new ForbiddenError("ONLY_HOST_CAN_INVITE", "Only the group host can generate invitations.");
  }
  if (group.status !== "OPEN" || now >= group.expiresAt) {
    throw new ConflictError("GROUP_NOT_OPEN", "Group order is not open for invitations.");
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const ttlMin = opts.expiresInMinutes ?? Number.parseInt(process.env.GROUP_INVITE_TTL_MINUTES ?? "120", 10);
  const expiresAt = new Date(Math.min(group.expiresAt.getTime(), now.getTime() + ttlMin * 60_000));

  const invite = await prisma.groupInvite.create({
    data: {
      groupOrderId: groupId,
      tokenHash,
      expiresAt,
      maximumUses: opts.maximumUses ?? null
    }
  });

  const publicOrigin = (process.env.APP_PUBLIC_URL ?? "http://localhost:5173").replace(/\/$/, "");
  return {
    inviteId: invite.id,
    inviteToken: rawToken,
    inviteUrl: `${publicOrigin}/group/join/${rawToken}`,
    expiresAt: invite.expiresAt.toISOString()
  };
}

export async function revokeGroupInvite(
  prisma: PrismaClient,
  hostUserId: string,
  groupId: string,
  inviteId: string,
  clock: () => Date = () => new Date()
) {
  const group = await prisma.groupOrder.findUnique({ where: { id: groupId } });
  if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
  if (group.hostUserId !== hostUserId) {
    throw new ForbiddenError("ONLY_HOST_CAN_REVOKE", "Only the group host can revoke invitations.");
  }
  await prisma.groupInvite.updateMany({
    where: { id: inviteId, groupOrderId: groupId, revokedAt: null },
    data: { revokedAt: clock() }
  });
}

export async function getInvitePreview(
  prisma: PrismaClient,
  rawToken: string,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const invite = await prisma.groupInvite.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: {
      groupOrder: {
        include: {
          restaurant: { select: { id: true, name: true, city: true, cuisine: true } },
          hostUser: { select: { name: true } },
          members: { where: { status: "ACTIVE" }, select: { id: true } }
        }
      }
    }
  });

  if (!invite) throw new NotFoundError("INVITE_INVALID", "Invitation link is invalid.");
  if (invite.revokedAt) throw new AppError(410, "INVITE_REVOKED", "This invitation has been revoked.");
  if (now >= invite.expiresAt || now >= invite.groupOrder.expiresAt) {
    throw new AppError(410, "INVITE_EXPIRED", "This invitation has expired.");
  }
  if (invite.maximumUses !== null && invite.usedCount >= invite.maximumUses) {
    throw new AppError(409, "INVITE_LIMIT_REACHED", "This invitation has reached its usage limit.");
  }
  if (invite.groupOrder.status !== "OPEN") {
    throw new ConflictError("GROUP_NOT_OPEN", "This group order is no longer open.");
  }

  return {
    groupId: invite.groupOrder.id,
    groupName: invite.groupOrder.name,
    hostDisplayName: invite.groupOrder.hostUser.name,
    restaurant: invite.groupOrder.restaurant,
    participantCount: invite.groupOrder.members.length,
    maxParticipants: invite.groupOrder.maxParticipants
  };
}

export async function joinGroupOrder(
  prisma: PrismaClient,
  userId: string,
  rawToken: string,
  personalBudgetRupees?: number,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const tokenHash = hashToken(rawToken);

  const joined = await prisma.$transaction(async (tx) => {
    const invite = await tx.groupInvite.findUnique({ where: { tokenHash } });
    if (!invite) throw new NotFoundError("INVITE_INVALID", "Invitation link is invalid.");
    if (invite.revokedAt) throw new AppError(410, "INVITE_REVOKED", "Invitation has been revoked.");

    await lockGroupRow(tx, invite.groupOrderId);
    const group = await tx.groupOrder.findUniqueOrThrow({
      where: { id: invite.groupOrderId },
      include: { members: true }
    });

    if (now >= invite.expiresAt || now >= group.expiresAt) {
      throw new AppError(410, "INVITE_EXPIRED", "Invitation has expired.");
    }
    if (group.status !== "OPEN") {
      throw new ConflictError("GROUP_NOT_OPEN", "Group order is not open for joining.");
    }
    if (invite.maximumUses !== null && invite.usedCount >= invite.maximumUses) {
      throw new AppError(409, "INVITE_LIMIT_REACHED", "Invitation usage limit reached.");
    }

    const existing = group.members.find((m) => m.userId === userId);
    if (existing && existing.status === "ACTIVE") {
      return { groupId: group.id, eventSeq: null as number | null, displayName: existing.displayName };
    }
    if (existing && existing.status === "REMOVED") {
      throw new ForbiddenError("MEMBER_REMOVED", "You were removed from this group order.");
    }

    const activeCount = group.members.filter((m) => m.status === "ACTIVE").length;
    if (activeCount >= group.maxParticipants) {
      throw new ConflictError("GROUP_FULL", "This group order has reached maximum capacity.");
    }

    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    const member = existing
      ? await tx.groupMember.update({
          where: { id: existing.id },
          data: {
            status: "ACTIVE",
            leftAt: null,
            personalBudgetPaise:
              personalBudgetRupees !== undefined ? rupeesToPaise(personalBudgetRupees) : existing.personalBudgetPaise
          }
        })
      : await tx.groupMember.create({
          data: {
            groupOrderId: group.id,
            userId,
            displayName: user.name,
            role: "MEMBER",
            status: "ACTIVE",
            personalBudgetPaise:
              personalBudgetRupees !== undefined ? rupeesToPaise(personalBudgetRupees) : null
          }
        });

    await tx.groupInvite.update({
      where: { id: invite.id },
      data: { usedCount: { increment: 1 } }
    });
    await tx.groupOrder.update({
      where: { id: group.id },
      data: { version: { increment: 1 } }
    });
    await invalidateGroupConfirmations(tx, group.id, "Group membership changed", now);
    const eventSeq = await appendActivity(tx, group.id, member.id, "group.member_joined", {
      displayName: user.name
    });
    return { groupId: group.id, eventSeq, displayName: user.name };
  });

  if (joined.eventSeq !== null) {
    groupEventBus.publish({
      groupOrderId: joined.groupId,
      eventType: "group.member_joined",
      eventSequence: joined.eventSeq,
      payload: { displayName: joined.displayName }
    });
  }

  return getGroupOrderDetails(prisma, userId, joined.groupId, clock);
}

export async function addGroupCartItem(
  prisma: PrismaClient,
  userId: string,
  groupId: string,
  input: { dishId: string; quantity: number },
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const out = await prisma.$transaction(async (tx) => {
    await lockGroupRow(tx, groupId);
    const group = await tx.groupOrder.findUnique({
      where: { id: groupId },
      include: {
        restaurant: true,
        members: true,
        items: { include: { dish: true } }
      }
    });
    if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
    if (group.status !== "OPEN") {
      throw new ConflictError("GROUP_LOCKED", "Group cart cannot be modified in its current state.");
    }
    if (now >= group.expiresAt) {
      throw new ConflictError("GROUP_EXPIRED", "Group order has expired.");
    }

    const member = group.members.find((m) => m.userId === userId && m.status === "ACTIVE");
    if (!member) throw new ForbiddenError("NOT_A_MEMBER", "Active group membership required.");

    const dish = await tx.dish.findUnique({ where: { id: input.dishId } });
    if (!dish) throw new NotFoundError("DISH_NOT_FOUND", "Dish not found.");
    if (dish.restaurantId !== group.restaurantId) {
      throw new ConflictError(
        "GROUP_RESTAURANT_MISMATCH",
        `All group items must belong to ${group.restaurant.name}.`
      );
    }

    const profile = await tx.userProfile.findUniqueOrThrow({ where: { userId } });
    const restAvail = evaluateRestaurantAvailability(group.restaurant, now);
    if (!restAvail.isCurrentlyOpen) {
      throw new AppError(400, "RESTAURANT_CLOSED", restAvail.reason ?? "Restaurant is closed.");
    }

    // Enforce participant's own dietary & allergen restrictions strictly
    const elig = evaluateDishEligibility(
      dish,
      group.restaurant,
      {
        diet: profile.diet,
        allergens: profile.allergens as never[],
        defaultBudgetPaise: member.personalBudgetPaise ?? profile.defaultBudgetPaise,
        city: group.restaurant.city as City
      },
      {},
      { availability: restAvail, distanceKm: 2, estimatedDeliveryMinutes: 25 }
    );
    if (!elig.eligible) {
      const first = elig.reasons[0]!;
      throw new AppError(400, first.code, first.message);
    }

    const existingItem = group.items.find((i) => i.memberId === member.id && i.dishId === dish.id);
    const nextQty = (existingItem?.quantity ?? 0) + input.quantity;
    if (nextQty > 20) {
      throw new ValidationError("Maximum 20 units per dish per participant.");
    }

    const proposedItems = group.items
      .filter((i) => i.id !== existingItem?.id)
      .map((i) => ({ dishId: i.dishId, name: i.dish.name, unitPricePaise: i.dish.pricePaise, quantity: i.quantity }));
    proposedItems.push({ dishId: dish.id, name: dish.name, unitPricePaise: dish.pricePaise, quantity: nextQty });

    const pricing = calculateCartPricing(proposedItems, {
      profileBudgetPaise: group.groupBudgetPaise,
      requestBudgetPaise: null,
      requestBudgetInclusive: group.budgetInclusive
    });
    if (
      group.groupBudgetPaise !== null &&
      (group.budgetInclusive
        ? pricing.totalAmountPaise > group.groupBudgetPaise
        : pricing.totalAmountPaise >= group.groupBudgetPaise)
    ) {
      throw new AppError(400, "GROUP_BUDGET_EXCEEDED", "Adding this item exceeds the group budget.", {
        proposedTotalPaise: pricing.totalAmountPaise,
        groupBudgetPaise: group.groupBudgetPaise
      });
    }

    if (existingItem) {
      await tx.groupCartItem.update({
        where: { id: existingItem.id },
        data: { quantity: nextQty }
      });
    } else {
      await tx.groupCartItem.create({
        data: { groupOrderId: group.id, memberId: member.id, dishId: dish.id, quantity: nextQty }
      });
    }

    await tx.groupOrder.update({ where: { id: group.id }, data: { version: { increment: 1 } } });
    await invalidateGroupConfirmations(tx, group.id, "Group cart modified", now);
    const seq = await appendActivity(tx, group.id, member.id, "group.item_added", {
      memberName: member.displayName,
      dishName: dish.name,
      quantity: nextQty
    });
    return { seq, dishName: dish.name, memberName: member.displayName };
  });

  groupEventBus.publish({
    groupOrderId: groupId,
    eventType: "group.item_added",
    eventSequence: out.seq,
    payload: { memberName: out.memberName, dishName: out.dishName }
  });
  return getGroupOrderDetails(prisma, userId, groupId, clock);
}

export async function updateGroupCartItem(
  prisma: PrismaClient,
  userId: string,
  groupId: string,
  itemId: string,
  quantity: number,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const out = await prisma.$transaction(async (tx) => {
    await lockGroupRow(tx, groupId);
    const group = await tx.groupOrder.findUnique({
      where: { id: groupId },
      include: { members: true, items: { include: { dish: true } } }
    });
    if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
    if (group.status !== "OPEN") {
      throw new ConflictError("GROUP_LOCKED", "Group cart is locked.");
    }
    const member = group.members.find((m) => m.userId === userId && m.status === "ACTIVE");
    if (!member) throw new ForbiddenError("NOT_A_MEMBER", "Active group membership required.");

    const item = group.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundError("ITEM_NOT_FOUND", "Group cart item not found.");
    if (item.memberId !== member.id) {
      throw new ForbiddenError("FORBIDDEN_ITEM_EDIT", "You can only edit your own group cart items.");
    }

    const proposed = group.items.map((i) => ({
      dishId: i.dishId,
      name: i.dish.name,
      unitPricePaise: i.dish.pricePaise,
      quantity: i.id === itemId ? quantity : i.quantity
    }));
    const pricing = calculateCartPricing(proposed, {
      profileBudgetPaise: group.groupBudgetPaise,
      requestBudgetPaise: null,
      requestBudgetInclusive: group.budgetInclusive
    });
    if (group.groupBudgetPaise !== null && pricing.totalAmountPaise > group.groupBudgetPaise) {
      throw new AppError(400, "GROUP_BUDGET_EXCEEDED", "Quantity update exceeds group budget.");
    }

    await tx.groupCartItem.update({ where: { id: itemId }, data: { quantity } });
    await tx.groupOrder.update({ where: { id: groupId }, data: { version: { increment: 1 } } });
    await invalidateGroupConfirmations(tx, groupId, "Group item updated", now);
    const seq = await appendActivity(tx, groupId, member.id, "group.item_updated", {
      memberName: member.displayName,
      dishName: item.dish.name,
      quantity
    });
    return { seq };
  });

  groupEventBus.publish({
    groupOrderId: groupId,
    eventType: "group.item_updated",
    eventSequence: out.seq,
    payload: { itemId, quantity }
  });
  return getGroupOrderDetails(prisma, userId, groupId, clock);
}

export async function removeGroupCartItem(
  prisma: PrismaClient,
  userId: string,
  groupId: string,
  itemId: string,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const out = await prisma.$transaction(async (tx) => {
    await lockGroupRow(tx, groupId);
    const group = await tx.groupOrder.findUnique({
      where: { id: groupId },
      include: { members: true, items: { include: { dish: true } } }
    });
    if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
    if (group.status !== "OPEN") {
      throw new ConflictError("GROUP_LOCKED", "Group cart is locked.");
    }
    const member = group.members.find((m) => m.userId === userId && m.status === "ACTIVE");
    if (!member) throw new ForbiddenError("NOT_A_MEMBER", "Active group membership required.");

    const item = group.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundError("ITEM_NOT_FOUND", "Group cart item not found.");
    if (item.memberId !== member.id) {
      throw new ForbiddenError("FORBIDDEN_ITEM_REMOVE", "You can only remove your own items.");
    }

    await tx.groupCartItem.delete({ where: { id: itemId } });
    await tx.groupOrder.update({ where: { id: groupId }, data: { version: { increment: 1 } } });
    await invalidateGroupConfirmations(tx, groupId, "Group item removed", now);
    const seq = await appendActivity(tx, groupId, member.id, "group.item_removed", {
      memberName: member.displayName,
      dishName: item.dish.name
    });
    return { seq };
  });

  groupEventBus.publish({
    groupOrderId: groupId,
    eventType: "group.item_removed",
    eventSequence: out.seq,
    payload: { itemId }
  });
  return getGroupOrderDetails(prisma, userId, groupId, clock);
}

export async function setGroupMemberReady(
  prisma: PrismaClient,
  userId: string,
  groupId: string,
  ready: boolean,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const member = await prisma.groupMember.findFirst({
    where: { groupOrderId: groupId, userId, status: "ACTIVE" }
  });
  if (!member) throw new ForbiddenError("NOT_A_MEMBER", "Active group membership required.");

  const seq = await prisma.$transaction(async (tx) => {
    await tx.groupMember.update({
      where: { id: member.id },
      data: { readyAt: ready ? now : null }
    });
    return appendActivity(tx, groupId, member.id, "group.member_ready", {
      displayName: member.displayName,
      ready
    });
  });

  groupEventBus.publish({
    groupOrderId: groupId,
    eventType: "group.member_ready",
    eventSequence: seq,
    payload: { memberId: member.id, ready }
  });
  return getGroupOrderDetails(prisma, userId, groupId, clock);
}

export async function removeGroupMember(
  prisma: PrismaClient,
  hostUserId: string,
  groupId: string,
  memberId: string,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const out = await prisma.$transaction(async (tx) => {
    await lockGroupRow(tx, groupId);
    const group = await tx.groupOrder.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
    if (group.hostUserId !== hostUserId) {
      throw new ForbiddenError("ONLY_HOST_CAN_REMOVE", "Only the host can remove participants.");
    }
    const target = await tx.groupMember.findFirst({
      where: { id: memberId, groupOrderId: groupId, status: "ACTIVE" }
    });
    if (!target) throw new NotFoundError("MEMBER_NOT_FOUND", "Participant not found.");
    if (target.role === "HOST") {
      throw new ValidationError("Host cannot be removed.");
    }

    await tx.groupCartItem.deleteMany({ where: { groupOrderId: groupId, memberId: target.id } });
    await tx.groupMember.update({
      where: { id: target.id },
      data: { status: "REMOVED", leftAt: now }
    });
    await tx.groupOrder.update({ where: { id: groupId }, data: { version: { increment: 1 } } });
    await invalidateGroupConfirmations(tx, groupId, "Participant removed", now);
    const seq = await appendActivity(tx, groupId, target.id, "group.member_removed", {
      displayName: target.displayName
    });
    return { seq, removedUserId: target.userId };
  });

  groupEventBus.publish({
    groupOrderId: groupId,
    eventType: "group.member_removed",
    eventSequence: out.seq,
    removedUserId: out.removedUserId,
    payload: { memberId }
  });
}

export async function lockOrUnlockGroupOrder(
  prisma: PrismaClient,
  hostUserId: string,
  groupId: string,
  lock: boolean,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const out = await prisma.$transaction(async (tx) => {
    await lockGroupRow(tx, groupId);
    const group = await tx.groupOrder.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
    if (group.hostUserId !== hostUserId) {
      throw new ForbiddenError("ONLY_HOST_CAN_LOCK", "Only the host can lock or unlock the group.");
    }
    if (group.status === "ORDERED" || group.status === "CANCELLED") {
      throw new ConflictError("GROUP_TERMINAL", "Group order is already finalized.");
    }
    await tx.groupOrder.update({
      where: { id: groupId },
      data: {
        status: lock ? "LOCKED" : "OPEN",
        lockedAt: lock ? now : null,
        version: { increment: 1 }
      }
    });
    if (!lock) {
      await invalidateGroupConfirmations(tx, groupId, "Group unlocked", now);
    }
    const evt: GroupSseEventType = lock ? "group.locked" : "group.unlocked";
    const seq = await appendActivity(tx, groupId, null, evt, {});
    return { seq, evt };
  });

  groupEventBus.publish({
    groupOrderId: groupId,
    eventType: out.evt,
    eventSequence: out.seq,
    payload: { locked: lock }
  });
  return getGroupOrderDetails(prisma, hostUserId, groupId, clock);
}

export async function previewGroupOrder(
  prisma: PrismaClient,
  hostUserId: string,
  groupId: string,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  return prisma.$transaction(async (tx) => {
    await lockGroupRow(tx, groupId);
    const group = await tx.groupOrder.findUnique({
      where: { id: groupId },
      include: {
        restaurant: true,
        members: { include: { user: { include: { profile: true } } } },
        items: { include: { dish: true, member: true } }
      }
    });
    if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
    if (group.hostUserId !== hostUserId) {
      throw new ForbiddenError("HOST_ONLY_CHECKOUT", "Only the group host can preview checkout.");
    }
    if (group.status !== "LOCKED") {
      throw new ConflictError("GROUP_MUST_BE_LOCKED", "Lock the group before generating checkout preview.");
    }
    if (group.items.length === 0) {
      throw new AppError(400, "EMPTY_GROUP_CART", "Add at least one item before previewing.");
    }

    const restAvail = evaluateRestaurantAvailability(group.restaurant, now);
    if (!restAvail.isCurrentlyOpen) {
      throw new AppError(400, "RESTAURANT_CLOSED", restAvail.reason ?? "Restaurant is closed.");
    }

    // Revalidate every item against its intended participant's current profile
    for (const item of group.items) {
      const m = group.members.find((gm) => gm.id === item.memberId && gm.status === "ACTIVE");
      const prof = m?.user.profile;
      if (!m || !prof) {
        throw new ConflictError("MEMBER_INVALID", "Group participant is no longer active.");
      }
      const elig = evaluateDishEligibility(
        item.dish,
        group.restaurant,
        {
          diet: prof.diet,
          allergens: prof.allergens as never[],
          defaultBudgetPaise: m.personalBudgetPaise ?? prof.defaultBudgetPaise,
          city: group.restaurant.city as City
        },
        {},
        { availability: restAvail, distanceKm: 2, estimatedDeliveryMinutes: 25 }
      );
      if (!elig.eligible) {
        throw new AppError(400, elig.reasons[0]!.code, `Item '${item.dish.name}' failed validation for ${m.displayName}.`);
      }
    }

    const delivery = await resolveGroupDeliveryContext(
      tx,
      hostUserId,
      group.deliveryAddressId,
      group.restaurant.lat,
      group.restaurant.lng,
      group.restaurant.city
    );
    const pricing = calculateCartPricing(
      group.items.map((i) => ({
        dishId: i.dishId,
        name: i.dish.name,
        unitPricePaise: i.dish.pricePaise,
        quantity: i.quantity
      })),
      {
        profileBudgetPaise: group.groupBudgetPaise,
        requestBudgetPaise: null,
        requestBudgetInclusive: group.budgetInclusive
      }
    );
    if (group.groupBudgetPaise !== null && pricing.totalAmountPaise > group.groupBudgetPaise) {
      throw new AppError(400, "GROUP_BUDGET_EXCEEDED", "Group total exceeds group budget.");
    }

    const eta = calculateMultiItemEta(
      group.items.map((i) => i.dish.prepMinutes),
      delivery.distanceKm
    );

    const ttlSec = getOrderConfirmationTtlSeconds();
    const expiresAt = new Date(now.getTime() + ttlSec * 1000);
    const rawConfToken = generateOpaqueToken(32);
    const requiresAdditional = pricing.totalAmountPaise > getHighValueThresholdPaise();

    await invalidateGroupConfirmations(tx, group.id, "Superseded by new group preview", now);

    const conf = await tx.orderConfirmation.create({
      data: {
        userId: hostUserId,
        groupOrderId: group.id,
        cartVersion: group.version,
        restaurantId: group.restaurantId,
        confirmationTokenHash: hashToken(rawConfToken),
        cartSnapshot: group.items.map((i) => ({
          dishId: i.dishId,
          dishName: i.dish.name,
          quantity: i.quantity,
          unitPricePaise: i.dish.pricePaise,
          groupMemberId: i.memberId,
          groupMemberName: i.member.displayName
        })) as Prisma.InputJsonValue,
        pricingSnapshot: pricing as unknown as Prisma.InputJsonValue,
        addressSnapshot: delivery.snapshot as unknown as Prisma.InputJsonValue,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
        totalAmountPaise: pricing.totalAmountPaise,
        expiresAt,
        requiresAdditionalConfirmation: requiresAdditional
      }
    });

    return {
      confirmationId: rawConfToken,
      confirmationRecordId: conf.id,
      groupId: group.id,
      groupVersion: group.version,
      pricing,
      estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
      requiresAdditionalConfirmation: requiresAdditional,
      expiresAt: expiresAt.toISOString()
    };
  });
}

export async function placeGroupOrder(
  prisma: PrismaClient,
  hostUserId: string,
  groupId: string,
  input: { confirmationId: string; additionalConfirmationId?: string },
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const simCfg = getSimulatorConfig();
  const tokenHash = hashToken(input.confirmationId);

  const placed = await prisma.$transaction(async (tx) => {
    const [confRow] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM order_confirmations WHERE confirmation_token_hash = ${tokenHash} FOR UPDATE
    `;
    if (!confRow) {
      throw new AppError(400, "CONFIRMATION_INVALID", "Invalid group order confirmation.");
    }
    const conf = await tx.orderConfirmation.findUniqueOrThrow({ where: { id: confRow.id } });
    if (conf.userId !== hostUserId || conf.groupOrderId !== groupId) {
      throw new ForbiddenError("CONFIRMATION_FORBIDDEN", "Confirmation does not belong to this host/group.");
    }
    if (conf.consumedAt) {
      throw new ConflictError("CONFIRMATION_ALREADY_USED", "Confirmation has already been used.");
    }
    if (conf.invalidatedAt) {
      throw new ConflictError("CONFIRMATION_INVALIDATED", conf.invalidationReason ?? "Confirmation invalidated.");
    }
    if (now >= conf.expiresAt) {
      throw new AppError(400, "CONFIRMATION_EXPIRED", "Confirmation has expired.");
    }

    await lockGroupRow(tx, groupId);
    const group = await tx.groupOrder.findUniqueOrThrow({
      where: { id: groupId },
      include: { restaurant: true, items: { include: { dish: true, member: true } } }
    });
    if (group.status !== "LOCKED" || group.version !== conf.cartVersion) {
      throw new ConflictError("GROUP_STATE_CHANGED", "Group changed after preview. Generate a new preview.");
    }

    if (conf.requiresAdditionalConfirmation) {
      if (!input.additionalConfirmationId) {
        const challengeToken = generateOpaqueToken(32);
        const challengeExp = new Date(now.getTime() + getHighValueChallengeTtlSeconds() * 1000);
        await tx.orderConfirmation.update({
          where: { id: conf.id },
          data: {
            additionalChallengeHash: hashToken(challengeToken),
            additionalChallengeExpiresAt: challengeExp
          }
        });
        return {
          requiresAdditional: true as const,
          additionalConfirmationId: challengeToken,
          expiresAt: challengeExp.toISOString(),
          totalAmountPaise: conf.totalAmountPaise
        };
      }
      if (
        !conf.additionalChallengeHash ||
        hashToken(input.additionalConfirmationId) !== conf.additionalChallengeHash ||
        (conf.additionalChallengeExpiresAt && now >= conf.additionalChallengeExpiresAt)
      ) {
        throw new AppError(400, "ADDITIONAL_CONFIRMATION_INVALID", "High-value second confirmation is invalid or expired.");
      }
    }

    const pricing = conf.pricingSnapshot as unknown as {
      subtotalPaise: number;
      deliveryFeePaise: number;
      packagingFeePaise: number;
      taxPaise: number;
      discountPaise: number;
      totalAmountPaise: number;
    };
    const etaMinutes = conf.estimatedDeliveryMinutes ?? 30;
    const nextTransitionAt = getNextTransitionAt("PLACED", now, etaMinutes, simCfg);

    await tx.orderConfirmation.update({
      where: { id: conf.id },
      data: { consumedAt: now, additionalConfirmedAt: conf.requiresAdditionalConfirmation ? now : null }
    });

    const order = await tx.order.create({
      data: {
        userId: hostUserId,
        restaurantId: group.restaurantId,
        confirmationId: conf.id,
        deliveryAddressSnapshot: conf.addressSnapshot as Prisma.InputJsonValue,
        restaurantSnapshot: {
          id: group.restaurant.id,
          name: group.restaurant.name,
          city: group.restaurant.city,
          cuisine: group.restaurant.cuisine
        } as Prisma.InputJsonValue,
        subtotalPaise: pricing.subtotalPaise,
        deliveryFeePaise: pricing.deliveryFeePaise,
        packagingFeePaise: pricing.packagingFeePaise,
        taxPaise: pricing.taxPaise,
        discountPaise: pricing.discountPaise,
        totalAmountPaise: pricing.totalAmountPaise,
        status: "PLACED",
        statusVersion: 1,
        estimatedDeliveryMinutes: etaMinutes,
        estimatedDeliveryAt: new Date(now.getTime() + etaMinutes * 60_000),
        simulatorStartedAt: now,
        nextTransitionAt,
        placedAt: now,
        isGroupOrder: true,
        items: {
          create: group.items.map((i) => ({
            dishId: i.dishId,
            dishName: i.dish.name,
            quantity: i.quantity,
            unitPricePaise: i.dish.pricePaise,
            totalPricePaise: i.quantity * i.dish.pricePaise,
            groupMemberId: i.memberId,
            groupMemberName: i.member.displayName,
            dishSnapshot: {
              id: i.dish.id,
              name: i.dish.name,
              vegType: i.dish.vegType,
              jainFriendly: i.dish.jainFriendly,
              spiceLevel: i.dish.spiceLevel
            } as Prisma.InputJsonValue
          }))
        },
        statusHistory: {
          create: {
            previousStatus: null,
            status: "PLACED",
            timestamp: now,
            notes: `Group order (${group.name}) placed`,
            source: "CHECKOUT",
            eventSequence: 1
          }
        }
      }
    });

    await tx.groupOrder.update({
      where: { id: group.id },
      data: {
        status: "ORDERED",
        completedAt: now,
        finalOrderId: order.id,
        version: { increment: 1 }
      }
    });
    const seq = await appendActivity(tx, group.id, null, "group.order_placed", {
      orderId: order.id,
      totalAmountPaise: order.totalAmountPaise
    });

    return { requiresAdditional: false as const, order, seq };
  });

  if (placed.requiresAdditional) {
    throw new AppError(
      400,
      "ADDITIONAL_CONFIRMATION_REQUIRED",
      "High-value group order above ₹2,000 requires a second explicit confirmation.",
      {
        additionalConfirmationId: placed.additionalConfirmationId,
        expiresAt: placed.expiresAt,
        totalAmountPaise: placed.totalAmountPaise
      }
    );
  }

  groupEventBus.publish({
    groupOrderId: groupId,
    eventType: "group.order_placed",
    eventSequence: placed.seq,
    payload: { orderId: placed.order.id, status: "PLACED" }
  });
  orderEventBus.publish({
    eventType: "order.status_changed",
    userId: hostUserId,
    payload: {
      orderId: placed.order.id,
      previousStatus: null,
      status: "PLACED",
      statusVersion: 1,
      timestamp: now.toISOString(),
      remainingSeconds: placed.order.estimatedDeliveryMinutes * 60,
      progressPercentage: 10,
      canCancel: true,
      isTerminal: false,
      message: getStatusMessage("PLACED")
    },
    genieUpdate: {
      type: "order_update",
      orderId: placed.order.id,
      status: "PLACED",
      message: getStatusMessage("PLACED"),
      timestamp: now.toISOString()
    }
  });

  return {
    orderId: placed.order.id,
    groupId,
    status: placed.order.status,
    totalAmountPaise: placed.order.totalAmountPaise
  };
}

export async function updateGroupOrderSettings(
  prisma: PrismaClient,
  hostUserId: string,
  groupId: string,
  input: UpdateGroupOrderRequest,
  clock: () => Date = () => new Date()
) {
  const now = clock();
  const seq = await prisma.$transaction(async (tx) => {
    await lockGroupRow(tx, groupId);
    const group = await tx.groupOrder.findUnique({
      where: { id: groupId },
      include: { items: true }
    });
    if (!group) throw new NotFoundError("GROUP_NOT_FOUND", "Group order not found.");
    if (group.hostUserId !== hostUserId) {
      throw new ForbiddenError("ONLY_HOST_CAN_UPDATE", "Only the host can update group settings.");
    }
    if (group.status !== "OPEN") {
      throw new ConflictError("GROUP_NOT_OPEN", "Cannot modify settings unless group is OPEN.");
    }
    if (input.restaurantId && input.restaurantId !== group.restaurantId) {
      if (group.items.length > 0 && !input.confirmRestaurantChange) {
        throw new ConflictError(
          "GROUP_RESTAURANT_CHANGE_CONFIRM_REQUIRED",
          "Changing restaurant will clear existing participant items. Set confirmRestaurantChange=true to proceed."
        );
      }
      await tx.groupCartItem.deleteMany({ where: { groupOrderId: groupId } });
    }
    await tx.groupOrder.update({
      where: { id: groupId },
      data: {
        ...(input.name ? { name: input.name } : {}),
        ...(input.restaurantId ? { restaurantId: input.restaurantId } : {}),
        ...(input.groupBudgetRupees !== undefined
          ? {
              groupBudgetPaise:
                input.groupBudgetRupees === null ? null : rupeesToPaise(input.groupBudgetRupees)
            }
          : {}),
        version: { increment: 1 }
      }
    });
    await invalidateGroupConfirmations(tx, groupId, "Group settings updated", now);
    return appendActivity(tx, groupId, null, "group.budget_updated", {});
  });

  groupEventBus.publish({
    groupOrderId: groupId,
    eventType: "group.budget_updated",
    eventSequence: seq,
    payload: {}
  });
  return getGroupOrderDetails(prisma, hostUserId, groupId, clock);
}
