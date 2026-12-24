import { randomUUID } from "node:crypto";
import type { Diet, Prisma, PrismaClient } from "@prisma/client";
import {
  MAX_CART_ITEM_QUANTITY,
  paiseToRupees,
  rupeesToPaise,
  type AddCartItemRequest,
  type Allergen,
  type CartItemView,
  type CartView,
  type City,
  type SubstituteCartItemRequest,
  type UpdateCartItemRequest
} from "@twiggy-genie/shared";
import { AppError, ConflictError, NotFoundError, ValidationError } from "../../utils/errors.js";
import { evaluateRestaurantAvailability } from "../availability/restaurantHours.service.js";
import {
  calculateHaversineKm,
  resolveDeliveryLocation,
  roundDistanceKm
} from "../delivery/distance.service.js";
import { calculateMultiItemEta, getDeliverySpeedKmph } from "../delivery/eta.service.js";
import { evaluateDishEligibility } from "../discovery/eligibility.service.js";
import { calculateCartPricing, isTotalWithinBudget } from "../pricing/pricing.service.js";
import { invalidatePendingConfirmations } from "../checkout/confirmation.service.js";

type DbClient = PrismaClient | Prisma.TransactionClient;

const DIET_STRICTNESS_ORDER: Record<Diet, number> = {
  nonveg: 1,
  eggetarian: 2,
  veg: 3,
  jain: 4
};

function pickStricterDiet(a: Diet | null, b: Diet | null): Diet | null {
  if (!a) return b;
  if (!b) return a;
  return DIET_STRICTNESS_ORDER[a] >= DIET_STRICTNESS_ORDER[b] ? a : b;
}

function mergeAllergens(a: readonly string[], b?: readonly string[]): string[] {
  const set = new Set<string>(a);
  if (b) {
    for (const item of b) set.add(item);
  }
  return [...set];
}

async function lockOrCreateActiveCart(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<{ id: string }> {
  const candidateId = randomUUID();
  await tx.$executeRaw`
    INSERT INTO carts (id, user_id, version, status, created_at, updated_at)
    VALUES (${candidateId}, ${userId}, 1, 'ACTIVE', NOW(), NOW())
    ON CONFLICT DO NOTHING
  `;

  const existing = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM carts WHERE user_id = ${userId} AND status = 'ACTIVE' FOR UPDATE
  `;
  return existing[0];
}

async function buildCartView(
  db: DbClient,
  userId: string,
  cartId: string,
  now: Date
): Promise<CartView> {
  const [cart, profile] = await Promise.all([
    db.cart.findUniqueOrThrow({
      where: { id: cartId },
      include: {
        restaurant: true,
        items: {
          include: { dish: true },
          orderBy: { createdAt: "asc" }
        }
      }
    }),
    db.userProfile.findUniqueOrThrow({ where: { userId } })
  ]);

  const targetCity = (cart.restaurant?.city ?? profile.city) as City;
  const location = await resolveDeliveryLocation(
    db as PrismaClient,
    userId,
    targetCity,
    cart.addressId ?? undefined
  );

  const items: CartItemView[] = cart.items.map((item) => ({
    id: item.id,
    dishId: item.dishId,
    dishName: item.dish.name,
    unitPricePaise: item.dish.pricePaise,
    unitPriceRupees: paiseToRupees(item.dish.pricePaise),
    quantity: item.quantity,
    lineTotalPaise: item.dish.pricePaise * item.quantity,
    lineTotalRupees: paiseToRupees(item.dish.pricePaise * item.quantity),
    vegType: item.dish.vegType,
    jainFriendly: item.dish.jainFriendly,
    spiceLevel: item.dish.spiceLevel,
    allergens: item.dish.allergens,
    prepMinutes: item.dish.prepMinutes,
    isAvailable: item.dish.isAvailable
  }));

  const pricing = calculateCartPricing(
    items.map((i) => ({ unitPricePaise: i.unitPricePaise, quantity: i.quantity })),
    {
      profileBudgetPaise: profile.defaultBudgetPaise,
      requestBudgetPaise: cart.requestBudgetPaise,
      requestBudgetInclusive: cart.requestBudgetInclusive
    }
  );

  const warnings: Array<{ code: string; message: string }> = [];
  let restaurantView: CartView["restaurant"] = null;
  let estimatedDeliveryMinutes: number | null = null;

  if (cart.restaurant) {
    const availability = evaluateRestaurantAvailability(cart.restaurant, now);
    const rawDistanceKm = calculateHaversineKm(
      location.latitude,
      location.longitude,
      cart.restaurant.lat,
      cart.restaurant.lng
    );

    restaurantView = {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      cuisine: cart.restaurant.cuisine,
      city: cart.restaurant.city,
      isOpen: availability.isCurrentlyOpen,
      nextOpeningTime: availability.nextOpeningTime,
      distanceKm: roundDistanceKm(rawDistanceKm)
    };

    if (!availability.isCurrentlyOpen) {
      warnings.push({
        code: "RESTAURANT_CLOSED",
        message: availability.reason ?? "Restaurant is currently closed."
      });
    }

    if (items.length > 0) {
      const eta = calculateMultiItemEta(
        items.map((i) => i.prepMinutes),
        rawDistanceKm,
        getDeliverySpeedKmph()
      );
      estimatedDeliveryMinutes = eta.estimatedDeliveryMinutes;

      if (
        cart.requestMaxEtaMinutes !== null &&
        estimatedDeliveryMinutes > cart.requestMaxEtaMinutes
      ) {
        warnings.push({
          code: "ETA_EXCEEDED",
          message: `Estimated delivery (${estimatedDeliveryMinutes} min) exceeds ${cart.requestMaxEtaMinutes} min.`
        });
      }

      for (const item of cart.items) {
        const elig = evaluateDishEligibility(
          item.dish,
          cart.restaurant,
          {
            diet: profile.diet,
            allergens: profile.allergens as Allergen[],
            defaultBudgetPaise: null,
            city: profile.city as City
          },
          {
            city: cart.restaurant.city as City,
            diet: cart.requestDiet ?? undefined,
            excludeAllergens: cart.requestAllergens as Allergen[],
            openOnly: false,
            availableOnly: true
          },
          {
            availability,
            distanceKm: rawDistanceKm,
            estimatedDeliveryMinutes
          }
        );
        if (!elig.eligible) {
          for (const r of elig.reasons) {
            warnings.push({ code: r.code, message: `${item.dish.name}: ${r.message}` });
          }
        }
      }
    }
  }

  if (
    !isTotalWithinBudget(
      pricing.totalAmountPaise,
      pricing.effectiveBudgetPaise,
      pricing.effectiveBudgetInclusive
    )
  ) {
    warnings.push({
      code: "BUDGET_EXCEEDED",
      message: `Cart total ₹${pricing.totalAmountRupees} exceeds budget ₹${pricing.effectiveBudgetRupees}.`
    });
  }

  return {
    id: cart.id,
    version: cart.version,
    status: cart.status,
    restaurant: restaurantView,
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    pricing,
    estimatedDeliveryMinutes,
    deliveryContext: {
      city: location.city,
      addressId: location.addressId,
      isApproximate: location.isApproximate,
      label: location.label
    },
    persistedRestrictions: {
      requestDiet: cart.requestDiet,
      requestAllergens: cart.requestAllergens as Allergen[],
      requestBudgetRupees:
        cart.requestBudgetPaise !== null ? paiseToRupees(cart.requestBudgetPaise) : null,
      requestBudgetInclusive: cart.requestBudgetInclusive,
      requestMaxEtaMinutes: cart.requestMaxEtaMinutes
    },
    validation: {
      isValid: warnings.length === 0,
      warnings
    }
  };
}

export async function getActiveCart(
  prisma: PrismaClient,
  userId: string,
  now: Date = new Date()
): Promise<CartView> {
  const cart = await prisma.$transaction((tx) => lockOrCreateActiveCart(tx, userId));
  return buildCartView(prisma, userId, cart.id, now);
}

export async function addItemToCart(
  prisma: PrismaClient,
  userId: string,
  input: AddCartItemRequest,
  now: Date = new Date()
): Promise<CartView> {
  const cartId = await prisma.$transaction(async (tx) => {
    const locked = await lockOrCreateActiveCart(tx, userId);
    const cart = await tx.cart.findUniqueOrThrow({
      where: { id: locked.id },
      include: { restaurant: true, items: { include: { dish: true } } }
    });
    const profile = await tx.userProfile.findUniqueOrThrow({ where: { userId } });

    const dish = await tx.dish.findUnique({
      where: { id: input.dishId },
      include: { restaurant: true }
    });
    if (!dish) {
      throw new NotFoundError("Dish not found.", "DISH_NOT_FOUND");
    }

    // Single-restaurant policy
    let activeItems = cart.items;
    let isSwitchingRestaurant = false;
    if (cart.restaurantId && cart.restaurantId !== dish.restaurantId && activeItems.length > 0) {
      if (input.replaceCart !== true) {
        throw new ConflictError(
          `Your cart currently contains items from ${cart.restaurant?.name ?? cart.restaurantId}. Confirm cart replacement to switch restaurants.`,
          "CART_RESTAURANT_CONFLICT",
          {
            currentRestaurant: {
              id: cart.restaurantId,
              name: cart.restaurant?.name ?? cart.restaurantId
            },
            attemptedRestaurant: {
              id: dish.restaurantId,
              name: dish.restaurant.name
            }
          }
        );
      }
      isSwitchingRestaurant = true;
    }

    // If replacing cart, do not carry over previous restaurant's request overrides unless supplied now
    const baseDiet = isSwitchingRestaurant ? null : cart.requestDiet;
    const baseAllergens = isSwitchingRestaurant ? [] : cart.requestAllergens;
    const baseBudgetPaise = isSwitchingRestaurant ? null : cart.requestBudgetPaise;
    const baseBudgetInclusive = isSwitchingRestaurant ? true : cart.requestBudgetInclusive;
    const baseMaxEta = isSwitchingRestaurant ? null : cart.requestMaxEtaMinutes;
    const effectiveAddressId = input.addressId ?? (isSwitchingRestaurant ? null : cart.addressId);

    const nextRequestDiet = pickStricterDiet(baseDiet, input.requestDiet ?? null);
    const nextRequestAllergens = mergeAllergens(baseAllergens, input.excludeAllergens);

    const incomingBudgetPaise =
      input.maxBudget !== undefined ? rupeesToPaise(input.maxBudget) : null;
    let nextRequestBudgetPaise = baseBudgetPaise;
    let nextRequestBudgetInclusive = baseBudgetInclusive;

    if (incomingBudgetPaise !== null) {
      if (nextRequestBudgetPaise === null || incomingBudgetPaise < nextRequestBudgetPaise) {
        nextRequestBudgetPaise = incomingBudgetPaise;
        nextRequestBudgetInclusive = input.maxBudgetInclusive ?? true;
      } else if (
        incomingBudgetPaise === nextRequestBudgetPaise &&
        input.maxBudgetInclusive === false
      ) {
        nextRequestBudgetInclusive = false;
      }
    }

    const nextMaxEta =
      input.maxEta !== undefined
        ? baseMaxEta !== null
          ? Math.min(baseMaxEta, input.maxEta)
          : input.maxEta
        : baseMaxEta;

    const location = await resolveDeliveryLocation(
      tx as unknown as PrismaClient,
      userId,
      dish.restaurant.city as City,
      effectiveAddressId ?? undefined
    );

    const availability = evaluateRestaurantAvailability(dish.restaurant, now);
    const rawDistanceKm = calculateHaversineKm(
      location.latitude,
      location.longitude,
      dish.restaurant.lat,
      dish.restaurant.lng
    );

    if (isSwitchingRestaurant) {
      activeItems = [];
    }

    const existingItem = activeItems.find((i) => i.dishId === dish.id);
    const newItemQty = (existingItem?.quantity ?? 0) + input.quantity;
    if (newItemQty > MAX_CART_ITEM_QUANTITY) {
      throw new ValidationError(
        `Quantity for "${dish.name}" cannot exceed ${MAX_CART_ITEM_QUANTITY}.`
      );
    }

    const proposedPrepList = [
      ...activeItems.filter((i) => i.dishId !== dish.id).map((i) => i.dish.prepMinutes),
      dish.prepMinutes
    ];
    const proposedEta = calculateMultiItemEta(
      proposedPrepList,
      rawDistanceKm,
      getDeliverySpeedKmph()
    );

    // Check safety, availability, and ETA (budget is checked across full cart total below)
    const eligibility = evaluateDishEligibility(
      dish,
      dish.restaurant,
      {
        diet: profile.diet,
        allergens: profile.allergens as Allergen[],
        defaultBudgetPaise: null,
        city: dish.restaurant.city as City
      },
      {
        city: dish.restaurant.city as City,
        diet: nextRequestDiet ?? undefined,
        excludeAllergens: nextRequestAllergens as Allergen[],
        maxEtaMinutes: nextMaxEta ?? undefined,
        openOnly: true,
        availableOnly: true
      },
      {
        availability,
        distanceKm: rawDistanceKm,
        estimatedDeliveryMinutes: proposedEta.estimatedDeliveryMinutes
      }
    );

    if (!eligibility.eligible) {
      const first = eligibility.reasons[0];
      throw new AppError(400, first.code, first.message, { reasons: eligibility.reasons });
    }

    // Authoritative full-cart budget check
    const currentPricing = calculateCartPricing(
      activeItems.map((i) => ({ unitPricePaise: i.dish.pricePaise, quantity: i.quantity })),
      {
        profileBudgetPaise: profile.defaultBudgetPaise,
        requestBudgetPaise: nextRequestBudgetPaise,
        requestBudgetInclusive: nextRequestBudgetInclusive
      }
    );

    const proposedLineInputs = [
      ...activeItems
        .filter((i) => i.dishId !== dish.id)
        .map((i) => ({ unitPricePaise: i.dish.pricePaise, quantity: i.quantity })),
      { unitPricePaise: dish.pricePaise, quantity: newItemQty }
    ];

    const proposedPricing = calculateCartPricing(proposedLineInputs, {
      profileBudgetPaise: profile.defaultBudgetPaise,
      requestBudgetPaise: nextRequestBudgetPaise,
      requestBudgetInclusive: nextRequestBudgetInclusive
    });

    if (
      !isTotalWithinBudget(
        proposedPricing.totalAmountPaise,
        proposedPricing.effectiveBudgetPaise,
        proposedPricing.effectiveBudgetInclusive
      )
    ) {
      throw new AppError(
        400,
        "BUDGET_EXCEEDED",
        `Adding ${dish.name} brings cart total to ₹${proposedPricing.totalAmountRupees}, exceeding budget ₹${proposedPricing.effectiveBudgetRupees}.`,
        {
          currentTotalPaise: currentPricing.totalAmountPaise,
          proposedTotalPaise: proposedPricing.totalAmountPaise,
          effectiveBudgetPaise: proposedPricing.effectiveBudgetPaise,
          inclusive: proposedPricing.effectiveBudgetInclusive
        }
      );
    }

    if (isSwitchingRestaurant) {
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    }

    await tx.cartItem.upsert({
      where: { cartId_dishId: { cartId: cart.id, dishId: dish.id } },
      create: { cartId: cart.id, dishId: dish.id, quantity: newItemQty },
      update: { quantity: newItemQty }
    });

    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: dish.restaurantId,
        addressId: location.addressId,
        requestDiet: nextRequestDiet,
        requestAllergens: nextRequestAllergens,
        requestBudgetPaise: nextRequestBudgetPaise,
        requestBudgetInclusive: nextRequestBudgetInclusive,
        requestMaxEtaMinutes: nextMaxEta,
        version: { increment: 1 }
      }
    });

    await invalidatePendingConfirmations(tx, userId, "CART_MODIFIED", now);

    return cart.id;
  });

  return buildCartView(prisma, userId, cartId, now);
}

export async function updateCartItemQuantity(
  prisma: PrismaClient,
  userId: string,
  itemId: string,
  input: UpdateCartItemRequest,
  now: Date = new Date()
): Promise<CartView> {
  const cartId = await prisma.$transaction(async (tx) => {
    const locked = await lockOrCreateActiveCart(tx, userId);
    const cart = await tx.cart.findUniqueOrThrow({
      where: { id: locked.id },
      include: { restaurant: true, items: { include: { dish: true } } }
    });
    const targetItem = cart.items.find((i) => i.id === itemId);
    if (!targetItem || !cart.restaurant) {
      throw new NotFoundError("Cart item not found.");
    }

    const profile = await tx.userProfile.findUniqueOrThrow({ where: { userId } });
    const location = await resolveDeliveryLocation(
      tx as unknown as PrismaClient,
      userId,
      cart.restaurant.city as City,
      cart.addressId ?? undefined
    );
    const availability = evaluateRestaurantAvailability(cart.restaurant, now);
    const rawDistanceKm = calculateHaversineKm(
      location.latitude,
      location.longitude,
      cart.restaurant.lat,
      cart.restaurant.lng
    );

    const eta = calculateMultiItemEta(
      cart.items.map((i) => i.dish.prepMinutes),
      rawDistanceKm,
      getDeliverySpeedKmph()
    );

    const eligibility = evaluateDishEligibility(
      targetItem.dish,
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

    if (!eligibility.eligible) {
      const first = eligibility.reasons[0];
      throw new AppError(400, first.code, first.message, { reasons: eligibility.reasons });
    }

    const currentPricing = calculateCartPricing(
      cart.items.map((i) => ({ unitPricePaise: i.dish.pricePaise, quantity: i.quantity })),
      {
        profileBudgetPaise: profile.defaultBudgetPaise,
        requestBudgetPaise: cart.requestBudgetPaise,
        requestBudgetInclusive: cart.requestBudgetInclusive
      }
    );

    const proposedPricing = calculateCartPricing(
      cart.items.map((i) => ({
        unitPricePaise: i.dish.pricePaise,
        quantity: i.id === itemId ? input.quantity : i.quantity
      })),
      {
        profileBudgetPaise: profile.defaultBudgetPaise,
        requestBudgetPaise: cart.requestBudgetPaise,
        requestBudgetInclusive: cart.requestBudgetInclusive
      }
    );

    if (
      !isTotalWithinBudget(
        proposedPricing.totalAmountPaise,
        proposedPricing.effectiveBudgetPaise,
        proposedPricing.effectiveBudgetInclusive
      )
    ) {
      throw new AppError(
        400,
        "BUDGET_EXCEEDED",
        `Updating quantity brings cart total to ₹${proposedPricing.totalAmountRupees}, exceeding budget ₹${proposedPricing.effectiveBudgetRupees}.`,
        {
          currentTotalPaise: currentPricing.totalAmountPaise,
          proposedTotalPaise: proposedPricing.totalAmountPaise,
          effectiveBudgetPaise: proposedPricing.effectiveBudgetPaise,
          inclusive: proposedPricing.effectiveBudgetInclusive
        }
      );
    }

    await tx.cartItem.update({
      where: { id: itemId },
      data: { quantity: input.quantity }
    });

    await tx.cart.update({
      where: { id: cart.id },
      data: { version: { increment: 1 } }
    });

    await invalidatePendingConfirmations(tx, userId, "CART_MODIFIED", now);

    return cart.id;
  });

  return buildCartView(prisma, userId, cartId, now);
}

export async function removeCartItem(
  prisma: PrismaClient,
  userId: string,
  itemId: string,
  now: Date = new Date()
): Promise<CartView> {
  const cartId = await prisma.$transaction(async (tx) => {
    const locked = await lockOrCreateActiveCart(tx, userId);
    const cart = await tx.cart.findUniqueOrThrow({
      where: { id: locked.id },
      include: { items: true }
    });

    const targetItem = cart.items.find((i) => i.id === itemId);
    if (!targetItem) {
      throw new NotFoundError("Cart item not found.");
    }

    await tx.cartItem.delete({ where: { id: itemId } });
    const remainingCount = cart.items.length - 1;

    await tx.cart.update({
      where: { id: cart.id },
      data: {
        ...(remainingCount === 0
          ? {
              restaurantId: null,
              requestDiet: null,
              requestAllergens: [],
              requestBudgetPaise: null,
              requestBudgetInclusive: true,
              requestMaxEtaMinutes: null
            }
          : {}),
        version: { increment: 1 }
      }
    });

    await invalidatePendingConfirmations(tx, userId, "CART_MODIFIED", now);

    return cart.id;
  });

  return buildCartView(prisma, userId, cartId, now);
}

export async function clearCart(
  prisma: PrismaClient,
  userId: string,
  now: Date = new Date()
): Promise<CartView> {
  const cartId = await prisma.$transaction(async (tx) => {
    const locked = await lockOrCreateActiveCart(tx, userId);
    await tx.cartItem.deleteMany({ where: { cartId: locked.id } });
    await tx.cart.update({
      where: { id: locked.id },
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
    await invalidatePendingConfirmations(tx, userId, "CART_CLEARED", now);
    return locked.id;
  });

  return buildCartView(prisma, userId, cartId, now);
}

export async function substituteCartItem(
  prisma: PrismaClient,
  userId: string,
  input: SubstituteCartItemRequest,
  now: Date = new Date()
): Promise<CartView> {
  const cartId = await prisma.$transaction(async (tx) => {
    const locked = await lockOrCreateActiveCart(tx, userId);
    const cart = await tx.cart.findUniqueOrThrow({
      where: { id: locked.id },
      include: { restaurant: true, items: { include: { dish: true } } }
    });

    const oldItem = cart.items.find((i) => i.dishId === input.oldDishId);
    if (!oldItem || !cart.restaurant) {
      throw new NotFoundError("Item to substitute was not found in your cart.");
    }

    const newDish = await tx.dish.findUnique({
      where: { id: input.newDishId },
      include: { restaurant: true }
    });
    if (!newDish) {
      throw new NotFoundError("Replacement dish not found.");
    }

    if (newDish.restaurantId !== cart.restaurantId) {
      throw new ConflictError(
        `Replacement dish belongs to ${newDish.restaurant.name}, but your cart is for ${cart.restaurant.name}.`,
        "CART_RESTAURANT_CONFLICT"
      );
    }

    const profile = await tx.userProfile.findUniqueOrThrow({ where: { userId } });
    const location = await resolveDeliveryLocation(
      tx as unknown as PrismaClient,
      userId,
      cart.restaurant.city as City,
      cart.addressId ?? undefined
    );
    const availability = evaluateRestaurantAvailability(cart.restaurant, now);
    const rawDistanceKm = calculateHaversineKm(
      location.latitude,
      location.longitude,
      cart.restaurant.lat,
      cart.restaurant.lng
    );

    const targetQty = input.quantity ?? oldItem.quantity;
    const remainingItems = cart.items.filter((i) => i.dishId !== input.oldDishId);
    const existingNew = remainingItems.find((i) => i.dishId === newDish.id);
    const mergedNewQty = (existingNew?.quantity ?? 0) + targetQty;

    if (mergedNewQty > MAX_CART_ITEM_QUANTITY) {
      throw new ValidationError(
        `Quantity for "${newDish.name}" cannot exceed ${MAX_CART_ITEM_QUANTITY}.`
      );
    }

    const proposedPreps = [
      ...remainingItems.filter((i) => i.dishId !== newDish.id).map((i) => i.dish.prepMinutes),
      newDish.prepMinutes
    ];
    const proposedEta = calculateMultiItemEta(
      proposedPreps,
      rawDistanceKm,
      getDeliverySpeedKmph()
    );

    const eligibility = evaluateDishEligibility(
      newDish,
      newDish.restaurant,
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
        estimatedDeliveryMinutes: proposedEta.estimatedDeliveryMinutes
      }
    );

    if (!eligibility.eligible) {
      const first = eligibility.reasons[0];
      throw new AppError(400, first.code, first.message, { reasons: eligibility.reasons });
    }

    const currentPricing = calculateCartPricing(
      cart.items.map((i) => ({ unitPricePaise: i.dish.pricePaise, quantity: i.quantity })),
      {
        profileBudgetPaise: profile.defaultBudgetPaise,
        requestBudgetPaise: cart.requestBudgetPaise,
        requestBudgetInclusive: cart.requestBudgetInclusive
      }
    );

    const proposedPricing = calculateCartPricing(
      [
        ...remainingItems
          .filter((i) => i.dishId !== newDish.id)
          .map((i) => ({ unitPricePaise: i.dish.pricePaise, quantity: i.quantity })),
        { unitPricePaise: newDish.pricePaise, quantity: mergedNewQty }
      ],
      {
        profileBudgetPaise: profile.defaultBudgetPaise,
        requestBudgetPaise: cart.requestBudgetPaise,
        requestBudgetInclusive: cart.requestBudgetInclusive
      }
    );

    if (
      !isTotalWithinBudget(
        proposedPricing.totalAmountPaise,
        proposedPricing.effectiveBudgetPaise,
        proposedPricing.effectiveBudgetInclusive
      )
    ) {
      throw new AppError(
        400,
        "BUDGET_EXCEEDED",
        `Substituting ${newDish.name} brings cart total to ₹${proposedPricing.totalAmountRupees}, exceeding budget ₹${proposedPricing.effectiveBudgetRupees}.`,
        {
          currentTotalPaise: currentPricing.totalAmountPaise,
          proposedTotalPaise: proposedPricing.totalAmountPaise,
          effectiveBudgetPaise: proposedPricing.effectiveBudgetPaise,
          inclusive: proposedPricing.effectiveBudgetInclusive
        }
      );
    }

    await tx.cartItem.delete({ where: { id: oldItem.id } });
    await tx.cartItem.upsert({
      where: { cartId_dishId: { cartId: cart.id, dishId: newDish.id } },
      create: { cartId: cart.id, dishId: newDish.id, quantity: mergedNewQty },
      update: { quantity: mergedNewQty }
    });

    await tx.cart.update({
      where: { id: cart.id },
      data: { version: { increment: 1 } }
    });

    await invalidatePendingConfirmations(tx, userId, "CART_SUBSTITUTED", now);

    return cart.id;
  });

  return buildCartView(prisma, userId, cartId, now);
}
