import type { PrismaClient } from "@prisma/client";
import {
  paiseToRupees,
  type Allergen,
  type City,
  type OrderDetailView,
  type OrderPreviewRequest,
  type OrderPreviewResponse,
  type PlaceOrderRequest
} from "@twiggy-genie/shared";
import { hashToken } from "../../security/tokenHash.js";
import { AppError, ConflictError, NotFoundError } from "../../utils/errors.js";
import { generateOpaqueToken } from "../../utils/tokenGenerator.js";
import { evaluateRestaurantAvailability } from "../availability/restaurantHours.service.js";
import { calculateHaversineKm } from "../delivery/distance.service.js";
import { calculateMultiItemEta, getDeliverySpeedKmph } from "../delivery/eta.service.js";
import { evaluateDishEligibility } from "../discovery/eligibility.service.js";
import { calculateCartPricing, isTotalWithinBudget } from "../pricing/pricing.service.js";
import {
  getHighValueChallengeTtlSeconds,
  getHighValueThresholdPaise,
  getOrderConfirmationTtlSeconds,
  invalidatePendingConfirmations
} from "./confirmation.service.js";
import {
  computeSimulatedDeliveryAt,
  getNextTransitionAt
} from "../orders/orderStateMachine.service.js";
import { getSimulatorConfig } from "../simulator/simulatorConfig.js";

interface CartItemSnapshot {
  dishId: string;
  name: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
}

interface PricingSnapshot {
  subtotalPaise: number;
  deliveryFeePaise: number;
  packagingFeePaise: number;
  taxPaise: number;
  discountPaise: number;
  totalAmountPaise: number;
}

interface AddressSnapshot {
  addressId: string | null;
  city: string;
  label: string;
  addressLine: string | null;
  latitude: number;
  longitude: number;
  isApproximate: boolean;
}

async function resolveCheckoutAddress(
  tx: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0],
  userId: string,
  targetCity: City,
  addressId?: string | null
): Promise<AddressSnapshot> {
  if (addressId) {
    const addr = await tx.address.findFirst({ where: { id: addressId, userId } });
    if (!addr) {
      throw new NotFoundError("Selected delivery address not found.", "ADDRESS_REQUIRED");
    }
    return {
      addressId: addr.id,
      city: addr.city,
      label: addr.label,
      addressLine: addr.addressLine,
      latitude: addr.latitude,
      longitude: addr.longitude,
      isApproximate: false
    };
  }

  const defaultAddr = await tx.address.findFirst({
    where: { userId, isDefault: true, city: targetCity }
  });
  if (defaultAddr) {
    return {
      addressId: defaultAddr.id,
      city: defaultAddr.city,
      label: defaultAddr.label,
      addressLine: defaultAddr.addressLine,
      latitude: defaultAddr.latitude,
      longitude: defaultAddr.longitude,
      isApproximate: false
    };
  }

  const { CITY_FALLBACK_COORDINATES } = await import("@twiggy-genie/shared");
  const fallback = CITY_FALLBACK_COORDINATES[targetCity];
  return {
    addressId: null,
    city: targetCity,
    label: fallback.referenceArea,
    addressLine: null,
    latitude: fallback.lat,
    longitude: fallback.lng,
    isApproximate: true
  };
}

/**
 * Generates an authoritative checkout preview and persists a single-use confirmation digest.
 * Never creates an order or clears the cart.
 */
export async function previewOrder(
  prisma: PrismaClient,
  userId: string,
  input: OrderPreviewRequest,
  now: Date = new Date()
): Promise<OrderPreviewResponse> {
  return prisma.$transaction(async (tx) => {
    const lockedCarts = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM carts WHERE user_id = ${userId} AND status = 'ACTIVE' FOR UPDATE
    `;
    if (lockedCarts.length === 0) {
      throw new AppError(400, "EMPTY_CART", "Your cart is empty.");
    }

    const cart = await tx.cart.findUniqueOrThrow({
      where: { id: lockedCarts[0].id },
      include: {
        restaurant: true,
        items: { include: { dish: true }, orderBy: { createdAt: "asc" } }
      }
    });

    if (cart.items.length === 0 || !cart.restaurant) {
      throw new AppError(400, "EMPTY_CART", "Your cart is empty.");
    }

    if (input.cartVersion !== undefined && cart.version !== input.cartVersion) {
      throw new ConflictError(
        "Your cart was updated. Please review your cart and try again.",
        "CART_VERSION_MISMATCH"
      );
    }

    const profile = await tx.userProfile.findUniqueOrThrow({ where: { userId } });
    const targetAddressId = input.addressId ?? cart.addressId ?? undefined;
    const addressSnapshot = await resolveCheckoutAddress(
      tx,
      userId,
      cart.restaurant.city as City,
      targetAddressId
    );

    if (addressSnapshot.city !== cart.restaurant.city) {
      throw new AppError(
        400,
        "DELIVERY_LOCATION_MISMATCH",
        `Selected address is in ${addressSnapshot.city}, but ${cart.restaurant.name} delivers in ${cart.restaurant.city}.`
      );
    }

    const availability = evaluateRestaurantAvailability(cart.restaurant, now);
    if (!availability.isCurrentlyOpen) {
      throw new AppError(
        400,
        "RESTAURANT_CLOSED",
        availability.reason ?? "Restaurant is currently closed."
      );
    }

    const rawDistanceKm = calculateHaversineKm(
      addressSnapshot.latitude,
      addressSnapshot.longitude,
      cart.restaurant.lat,
      cart.restaurant.lng
    );

    const eta = calculateMultiItemEta(
      cart.items.map((i) => i.dish.prepMinutes),
      rawDistanceKm,
      getDeliverySpeedKmph()
    );

    if (
      cart.requestMaxEtaMinutes !== null &&
      eta.estimatedDeliveryMinutes > cart.requestMaxEtaMinutes
    ) {
      throw new AppError(
        400,
        "ETA_EXCEEDED",
        `Estimated delivery (${eta.estimatedDeliveryMinutes} min) exceeds ${cart.requestMaxEtaMinutes} min.`
      );
    }

    for (const item of cart.items) {
      const elig = evaluateDishEligibility(
        item.dish,
        cart.restaurant,
        {
          diet: profile.diet,
          allergens: profile.allergens as Allergen[],
          defaultBudgetPaise: null,
          city: cart.restaurant.city as City
        },
        {
          city: cart.restaurant.city as City,
          diet: cart.requestDiet ?? undefined,
          excludeAllergens: cart.requestAllergens as Allergen[],
          maxEtaMinutes: cart.requestMaxEtaMinutes ?? undefined,
          openOnly: true,
          availableOnly: true
        },
        {
          availability,
          distanceKm: rawDistanceKm,
          estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes
        }
      );

      if (!elig.eligible) {
        const first = elig.reasons[0];
        throw new AppError(400, first.code, `${item.dish.name}: ${first.message}`, {
          reasons: elig.reasons
        });
      }
    }

    const pricing = calculateCartPricing(
      cart.items.map((i) => ({ unitPricePaise: i.dish.pricePaise, quantity: i.quantity })),
      {
        profileBudgetPaise: profile.defaultBudgetPaise,
        requestBudgetPaise: cart.requestBudgetPaise,
        requestBudgetInclusive: cart.requestBudgetInclusive
      }
    );

    if (
      !isTotalWithinBudget(
        pricing.totalAmountPaise,
        pricing.effectiveBudgetPaise,
        pricing.effectiveBudgetInclusive
      )
    ) {
      throw new AppError(
        400,
        "BUDGET_EXCEEDED",
        `Order total ₹${pricing.totalAmountRupees} exceeds budget ₹${pricing.effectiveBudgetRupees}.`,
        {
          proposedTotalPaise: pricing.totalAmountPaise,
          effectiveBudgetPaise: pricing.effectiveBudgetPaise,
          inclusive: pricing.effectiveBudgetInclusive
        }
      );
    }

    // Invalidate older unconsumed previews for this user to prevent stale accidental placement
    await invalidatePendingConfirmations(tx, userId, "SUPERSEDED_BY_NEW_PREVIEW", now);

    const rawConfirmationId = generateOpaqueToken(32);
    const confirmationTokenHash = hashToken(rawConfirmationId);
    const expiresAt = new Date(now.getTime() + getOrderConfirmationTtlSeconds() * 1000);
    const requiresAdditionalConfirmation =
      pricing.totalAmountPaise > getHighValueThresholdPaise();

    const itemSnapshots: CartItemSnapshot[] = cart.items.map((i) => ({
      dishId: i.dishId,
      name: i.dish.name,
      quantity: i.quantity,
      unitPricePaise: i.dish.pricePaise,
      lineTotalPaise: i.dish.pricePaise * i.quantity,
      vegType: i.dish.vegType,
      jainFriendly: i.dish.jainFriendly,
      spiceLevel: i.dish.spiceLevel,
      allergens: i.dish.allergens,
      prepMinutes: i.dish.prepMinutes
    }));

    const pricingSnapshot: PricingSnapshot = {
      subtotalPaise: pricing.subtotalPaise,
      deliveryFeePaise: pricing.deliveryFeePaise,
      packagingFeePaise: pricing.packagingFeePaise,
      taxPaise: pricing.taxPaise,
      discountPaise: pricing.discountPaise,
      totalAmountPaise: pricing.totalAmountPaise
    };

    await tx.orderConfirmation.create({
      data: {
        userId,
        cartId: cart.id,
        cartVersion: cart.version,
        restaurantId: cart.restaurant.id,
        confirmationTokenHash,
        cartSnapshot: itemSnapshots as unknown as object,
        pricingSnapshot: pricingSnapshot as unknown as object,
        constraintsSnapshot: {
          requestDiet: cart.requestDiet,
          requestAllergens: cart.requestAllergens,
          requestBudgetPaise: cart.requestBudgetPaise,
          requestBudgetInclusive: cart.requestBudgetInclusive,
          requestMaxEtaMinutes: cart.requestMaxEtaMinutes,
          effectiveBudgetPaise: pricing.effectiveBudgetPaise,
          effectiveBudgetInclusive: pricing.effectiveBudgetInclusive
        },
        profileSnapshot: {
          diet: profile.diet,
          allergens: profile.allergens,
          defaultBudgetPaise: profile.defaultBudgetPaise,
          city: profile.city
        },
        addressSnapshot: addressSnapshot as unknown as object,
        profileUpdatedAt: profile.updatedAt,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
        totalAmountPaise: pricing.totalAmountPaise,
        expiresAt,
        requiresAdditionalConfirmation
      }
    });

    return {
      confirmationId: rawConfirmationId,
      expiresAt: expiresAt.toISOString(),
      cartVersion: cart.version,
      restaurant: {
        id: cart.restaurant.id,
        name: cart.restaurant.name,
        cuisine: cart.restaurant.cuisine,
        city: cart.restaurant.city
      },
      items: itemSnapshots.map((i) => ({
        dishId: i.dishId,
        name: i.name,
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
        lineTotalPaise: i.lineTotalPaise,
        vegType: i.vegType,
        jainFriendly: i.jainFriendly,
        allergens: i.allergens
      })),
      pricing: pricingSnapshot,
      budget: {
        effectiveBudgetPaise: pricing.effectiveBudgetPaise,
        remainingBudgetPaise: pricing.remainingBudgetPaise,
        inclusive: pricing.effectiveBudgetInclusive
      },
      delivery: {
        city: addressSnapshot.city as City,
        addressId: addressSnapshot.addressId,
        label: addressSnapshot.label,
        addressLine: addressSnapshot.addressLine,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
        isApproximate: addressSnapshot.isApproximate
      },
      requiresAdditionalConfirmation,
      status: "AWAITING_CONFIRMATION"
    };
  });
}

/**
 * Places an order atomically after validating confirmation digest, expiration,
 * cart version, authoritative prices, diet/allergens, budget, availability, ETA,
 * and high-value additional confirmation (> ₹2,000).
 */
export async function placeOrder(
  prisma: PrismaClient,
  userId: string,
  input: PlaceOrderRequest,
  now: Date = new Date()
): Promise<OrderDetailView> {
  const confirmationDigest = hashToken(input.confirmationId);

  const txResult = await prisma.$transaction(async (tx) => {
    const lockedConf = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM order_confirmations
      WHERE confirmation_token_hash = ${confirmationDigest}
      FOR UPDATE
    `;
    if (lockedConf.length === 0) {
      throw new AppError(404, "INVALID_CONFIRMATION", "Invalid order confirmation ID.");
    }

    const confirmation = await tx.orderConfirmation.findUniqueOrThrow({
      where: { id: lockedConf[0].id }
    });

    if (confirmation.userId !== userId) {
      throw new AppError(404, "INVALID_CONFIRMATION", "Invalid order confirmation ID.");
    }

    if (confirmation.consumedAt !== null) {
      throw new AppError(
        409,
        "CONFIRMATION_ALREADY_USED",
        "This confirmation has already been used to place an order."
      );
    }

    if (confirmation.invalidatedAt !== null) {
      throw new AppError(
        409,
        "CONFIRMATION_INVALIDATED",
        "Your checkout preview was invalidated due to a recent change. Please preview your cart again."
      );
    }

    if (now >= confirmation.expiresAt) {
      throw new AppError(
        400,
        "CONFIRMATION_EXPIRED",
        "Your order preview has expired. Please review your cart again."
      );
    }

    if (!confirmation.cartId) {
      throw new AppError(
        400,
        "CONFIRMATION_INVALID",
        "This confirmation is not valid for personal cart checkout."
      );
    }

    // Lock active cart in consistent order (confirmation -> cart)
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM carts WHERE id = ${confirmation.cartId} FOR UPDATE
    `;

    const cart = await tx.cart.findUnique({
      where: { id: confirmation.cartId },
      include: {
        restaurant: true,
        items: { include: { dish: true }, orderBy: { createdAt: "asc" } }
      }
    });

    if (!cart || cart.userId !== userId || cart.status !== "ACTIVE" || cart.items.length === 0 || !cart.restaurant) {
      throw new AppError(409, "CART_CHANGED", "Your cart has changed. Please preview your order again.");
    }

    if (cart.version !== confirmation.cartVersion) {
      throw new AppError(
        409,
        "CART_VERSION_MISMATCH",
        "Your cart was modified after preview. Please preview your order again."
      );
    }

    if (cart.restaurant.id !== confirmation.restaurantId) {
      throw new AppError(409, "CART_CHANGED", "Restaurant changed after preview.");
    }

    // Validate snapshot items & individual prices
    const snapItems = confirmation.cartSnapshot as unknown as CartItemSnapshot[];
    if (snapItems.length !== cart.items.length) {
      throw new AppError(409, "CART_CHANGED", "Cart items changed after preview.");
    }
    const snapMap = new Map(snapItems.map((s) => [s.dishId, s]));
    for (const item of cart.items) {
      const snap = snapMap.get(item.dishId);
      if (!snap || snap.quantity !== item.quantity) {
        throw new AppError(409, "CART_CHANGED", "Cart quantities changed after preview.");
      }
      if (snap.unitPricePaise !== item.dish.pricePaise) {
        throw new AppError(
          409,
          "PRICE_CHANGED",
          "The order price has changed. Please review the updated total."
        );
      }
    }

    const profile = await tx.userProfile.findUniqueOrThrow({ where: { userId } });
    const snapAddr = confirmation.addressSnapshot as unknown as AddressSnapshot;
    const currentAddr = await resolveCheckoutAddress(
      tx,
      userId,
      cart.restaurant.city as City,
      snapAddr.addressId
    );

    if (
      currentAddr.city !== snapAddr.city ||
      Math.abs(currentAddr.latitude - snapAddr.latitude) > 1e-6 ||
      Math.abs(currentAddr.longitude - snapAddr.longitude) > 1e-6
    ) {
      throw new AppError(
        409,
        "ADDRESS_CHANGED",
        "Your delivery address changed after preview. Please preview your order again."
      );
    }

    const availability = evaluateRestaurantAvailability(cart.restaurant, now);
    if (!availability.isCurrentlyOpen) {
      throw new AppError(
        400,
        "RESTAURANT_CLOSED",
        availability.reason ?? "Restaurant is currently closed."
      );
    }

    const rawDistanceKm = calculateHaversineKm(
      currentAddr.latitude,
      currentAddr.longitude,
      cart.restaurant.lat,
      cart.restaurant.lng
    );

    const eta = calculateMultiItemEta(
      cart.items.map((i) => i.dish.prepMinutes),
      rawDistanceKm,
      getDeliverySpeedKmph()
    );

    if (
      cart.requestMaxEtaMinutes !== null &&
      eta.estimatedDeliveryMinutes > cart.requestMaxEtaMinutes
    ) {
      throw new AppError(
        400,
        "ETA_EXCEEDED",
        `Estimated delivery (${eta.estimatedDeliveryMinutes} min) exceeds ${cart.requestMaxEtaMinutes} min.`
      );
    }

    for (const item of cart.items) {
      const elig = evaluateDishEligibility(
        item.dish,
        cart.restaurant,
        {
          diet: profile.diet,
          allergens: profile.allergens as Allergen[],
          defaultBudgetPaise: null,
          city: cart.restaurant.city as City
        },
        {
          city: cart.restaurant.city as City,
          diet: cart.requestDiet ?? undefined,
          excludeAllergens: cart.requestAllergens as Allergen[],
          maxEtaMinutes: cart.requestMaxEtaMinutes ?? undefined,
          openOnly: true,
          availableOnly: true
        },
        {
          availability,
          distanceKm: rawDistanceKm,
          estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes
        }
      );

      if (!elig.eligible) {
        const first = elig.reasons[0];
        throw new AppError(400, first.code, `${item.dish.name}: ${first.message}`, {
          reasons: elig.reasons
        });
      }
    }

    const pricing = calculateCartPricing(
      cart.items.map((i) => ({ unitPricePaise: i.dish.pricePaise, quantity: i.quantity })),
      {
        profileBudgetPaise: profile.defaultBudgetPaise,
        requestBudgetPaise: cart.requestBudgetPaise,
        requestBudgetInclusive: cart.requestBudgetInclusive
      }
    );

    const snapPricing = confirmation.pricingSnapshot as unknown as PricingSnapshot | null;
    if (
      !snapPricing ||
      snapPricing.subtotalPaise !== pricing.subtotalPaise ||
      snapPricing.deliveryFeePaise !== pricing.deliveryFeePaise ||
      snapPricing.packagingFeePaise !== pricing.packagingFeePaise ||
      snapPricing.taxPaise !== pricing.taxPaise ||
      snapPricing.discountPaise !== pricing.discountPaise ||
      snapPricing.totalAmountPaise !== pricing.totalAmountPaise
    ) {
      throw new AppError(
        409,
        "PRICE_CHANGED",
        "The order price has changed. Please review the updated total."
      );
    }

    if (
      !isTotalWithinBudget(
        pricing.totalAmountPaise,
        pricing.effectiveBudgetPaise,
        pricing.effectiveBudgetInclusive
      )
    ) {
      throw new AppError(
        400,
        "BUDGET_EXCEEDED",
        `Order total ₹${paiseToRupees(pricing.totalAmountPaise)} exceeds budget ₹${pricing.effectiveBudgetRupees}.`,
        {
          proposedTotalPaise: pricing.totalAmountPaise,
          effectiveBudgetPaise: pricing.effectiveBudgetPaise,
          inclusive: pricing.effectiveBudgetInclusive
        }
      );
    }

    // High-value > ₹2,000 two-step confirmation enforcement
    const needsHighValue =
      confirmation.requiresAdditionalConfirmation ||
      pricing.totalAmountPaise > getHighValueThresholdPaise();

    if (needsHighValue) {
      if (!input.additionalConfirmationId) {
        const rawChallenge = generateOpaqueToken(32);
        const challengeHash = hashToken(rawChallenge);
        const challengeExpiresAt = new Date(
          Math.min(
            now.getTime() + getHighValueChallengeTtlSeconds() * 1000,
            confirmation.expiresAt.getTime()
          )
        );

        await tx.orderConfirmation.update({
          where: { id: confirmation.id },
          data: {
            additionalChallengeHash: challengeHash,
            additionalChallengeExpiresAt: challengeExpiresAt
          }
        });

        return {
          kind: "challenge_required" as const,
          additionalConfirmationId: rawChallenge,
          totalAmountPaise: pricing.totalAmountPaise,
          expiresAt: challengeExpiresAt.toISOString()
        };
      }

      if (
        !confirmation.additionalChallengeHash ||
        confirmation.additionalChallengeHash !== hashToken(input.additionalConfirmationId)
      ) {
        throw new AppError(
          400,
          "ADDITIONAL_CONFIRMATION_INVALID",
          "Invalid additional confirmation challenge."
        );
      }

      if (
        !confirmation.additionalChallengeExpiresAt ||
        now >= confirmation.additionalChallengeExpiresAt
      ) {
        throw new AppError(
          400,
          "ADDITIONAL_CONFIRMATION_EXPIRED",
          "Additional confirmation challenge has expired. Please try placing the order again."
        );
      }
    }

    const restaurantSnapshot = {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      cuisine: cart.restaurant.cuisine,
      city: cart.restaurant.city
    };

    const simConfig = getSimulatorConfig();
    const estimatedDeliveryAt = new Date(
      now.getTime() + eta.estimatedDeliveryMinutes * 60 * 1000
    );
    const simulatedDeliveryAt = computeSimulatedDeliveryAt(
      now,
      eta.estimatedDeliveryMinutes,
      simConfig
    );
    const nextTransitionAt = getNextTransitionAt(
      "PLACED",
      now,
      eta.estimatedDeliveryMinutes,
      simConfig
    );

    const order = await tx.order.create({
      data: {
        userId,
        restaurantId: cart.restaurant.id,
        confirmationId: confirmation.id,
        deliveryAddressSnapshot: currentAddr as unknown as object,
        restaurantSnapshot: restaurantSnapshot as unknown as object,
        subtotalPaise: pricing.subtotalPaise,
        deliveryFeePaise: pricing.deliveryFeePaise,
        packagingFeePaise: pricing.packagingFeePaise,
        taxPaise: pricing.taxPaise,
        discountPaise: pricing.discountPaise,
        totalAmountPaise: pricing.totalAmountPaise,
        status: "PLACED",
        statusVersion: 1,
        estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
        estimatedDeliveryAt,
        simulatedDeliveryAt,
        simulatorStartedAt: now,
        nextTransitionAt,
        placedAt: now,
        items: {
          create: cart.items.map((item) => ({
            dishId: item.dishId,
            dishName: item.dish.name,
            quantity: item.quantity,
            unitPricePaise: item.dish.pricePaise,
            totalPricePaise: item.dish.pricePaise * item.quantity,
            dishSnapshot: {
              id: item.dish.id,
              name: item.dish.name,
              vegType: item.dish.vegType,
              jainFriendly: item.dish.jainFriendly,
              spiceLevel: item.dish.spiceLevel,
              allergens: item.dish.allergens,
              prepMinutes: item.dish.prepMinutes,
              category: item.dish.category
            }
          }))
        },
        statusHistory: {
          create: {
            previousStatus: null,
            status: "PLACED",
            timestamp: now,
            notes: "Order placed after confirmation.",
            source: "CHECKOUT",
            eventSequence: 1
          }
        }
      },
      include: {
        restaurant: true,
        items: true,
        statusHistory: { orderBy: { timestamp: "asc" } }
      }
    });

    await tx.orderConfirmation.update({
      where: { id: confirmation.id },
      data: {
        consumedAt: now,
        ...(needsHighValue ? { additionalConfirmedAt: now } : {})
      }
    });

    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: null,
        requestDiet: null,
        requestAllergens: [],
        requestBudgetPaise: null,
        requestBudgetInclusive: true,
        requestMaxEtaMinutes: null,
        version: { increment: 1 }
      }
    });

    return {
      kind: "created" as const,
      order
    };
  });

  if (txResult.kind === "challenge_required") {
    throw new AppError(
      400,
      "ADDITIONAL_CONFIRMATION_REQUIRED",
      `This order exceeds ₹${paiseToRupees(getHighValueThresholdPaise())}. Please confirm the total again.`,
      {
        additionalConfirmationId: txResult.additionalConfirmationId,
        totalAmountPaise: txResult.totalAmountPaise,
        expiresAt: txResult.expiresAt
      }
    );
  }

  const o = txResult.order;
  const restSnap = (o.restaurantSnapshot ?? {
    id: o.restaurant.id,
    name: o.restaurant.name,
    cuisine: o.restaurant.cuisine,
    city: o.restaurant.city
  }) as { id: string; name: string; cuisine?: string; city?: string };
  const addrSnap = o.deliveryAddressSnapshot as unknown as AddressSnapshot;

  return {
    orderId: o.id,
    status: o.status,
    restaurant: restSnap,
    itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
    itemSummary: o.items.map((i) => `${i.quantity}x ${i.dishName}`).join(", "),
    pricing: {
      subtotalPaise: o.subtotalPaise,
      deliveryFeePaise: o.deliveryFeePaise,
      packagingFeePaise: o.packagingFeePaise,
      taxPaise: o.taxPaise,
      discountPaise: o.discountPaise,
      totalAmountPaise: o.totalAmountPaise
    },
    estimatedDeliveryMinutes: o.estimatedDeliveryMinutes,
    placedAt: o.placedAt.toISOString(),
    deliveryAddress: {
      city: addrSnap.city,
      label: addrSnap.label,
      addressLine: addrSnap.addressLine,
      isApproximate: addrSnap.isApproximate
    },
    items: o.items.map((item) => {
      const snap = item.dishSnapshot as {
        vegType?: string;
        jainFriendly?: boolean;
        spiceLevel?: number;
        allergens?: string[];
      };
      return {
        id: item.id,
        dishId: item.dishId,
        name: item.dishName,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        lineTotalPaise: item.totalPricePaise,
        vegType: snap.vegType ?? "veg",
        jainFriendly: Boolean(snap.jainFriendly),
        spiceLevel: snap.spiceLevel ?? 0,
        allergens: Array.isArray(snap.allergens) ? snap.allergens : []
      };
    }),
    statusHistory: o.statusHistory.map((h) => ({
      id: h.id,
      status: h.status,
      timestamp: h.timestamp.toISOString(),
      notes: h.notes
    }))
  };
}
