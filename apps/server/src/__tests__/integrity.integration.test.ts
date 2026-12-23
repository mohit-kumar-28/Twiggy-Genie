import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hashToken } from "../security/tokenHash.js";
import { createTestPrismaClient } from "./testDb.js";

describe("database integrity constraints (isolated test DB)", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = createTestPrismaClient();
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE order_status_history, order_items, orders, order_confirmations, cart_items, carts, messages, conversations, api_tokens, sessions, addresses, user_profiles, users, dishes, restaurants CASCADE`
    );

    await prisma.restaurant.create({
      data: {
        id: "R001",
        name: "Test Kitchen",
        city: "Bengaluru",
        cuisine: "South Indian",
        description: "Test restaurant",
        lat: 12.97,
        lng: 77.59,
        rating: 4.5,
        openHours: "10:00-23:00",
        closingHours: "23:00",
        isOvernight: false,
        isOpen: true,
        priceBand: 2
      }
    });

    await prisma.dish.create({
      data: {
        id: "D0001",
        restaurantId: "R001",
        name: "Masala Dosa",
        vegType: "veg",
        jainFriendly: false,
        spiceLevel: 2,
        allergens: [],
        pricePaise: 15000,
        prepMinutes: 15,
        rating: 4.6,
        isAvailable: true
      }
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("rejects duplicate user email", async () => {
    await prisma.user.create({
      data: { name: "Alice", email: "alice@example.com", passwordHash: "hash1" }
    });

    await expect(
      prisma.user.create({
        data: { name: "Alice Clone", email: "alice@example.com", passwordHash: "hash2" }
      })
    ).rejects.toThrow();
  });

  it("rejects multiple profiles for one user", async () => {
    const user = await prisma.user.create({
      data: { name: "Eval User", isEvalUser: true }
    });

    await prisma.userProfile.create({
      data: { userId: user.id, diet: "veg", allergens: ["peanut"], city: "Bengaluru" }
    });

    await expect(
      prisma.userProfile.create({
        data: { userId: user.id, diet: "jain", allergens: [], city: "Mumbai" }
      })
    ).rejects.toThrow();
  });

  it("rejects invalid foreign keys", async () => {
    await expect(
      prisma.address.create({
        data: {
          userId: "nonexistent-user-id",
          label: "Home",
          addressLine: "123 Main St",
          city: "Bengaluru",
          latitude: 12.97,
          longitude: 77.59
        }
      })
    ).rejects.toThrow();
  });

  it("rejects zero and negative cart item quantities", async () => {
    const user = await prisma.user.create({ data: { name: "Cart User" } });
    const cart = await prisma.cart.create({
      data: { userId: user.id, restaurantId: "R001", status: "ACTIVE" }
    });

    await expect(
      prisma.cartItem.create({
        data: { cartId: cart.id, dishId: "D0001", quantity: 0 }
      })
    ).rejects.toThrow();

    await expect(
      prisma.cartItem.create({
        data: { cartId: cart.id, dishId: "D0001", quantity: -2 }
      })
    ).rejects.toThrow();
  });

  it("rejects negative monetary values", async () => {
    const user = await prisma.user.create({ data: { name: "Budget User" } });

    await expect(
      prisma.userProfile.create({
        data: {
          userId: user.id,
          diet: "veg",
          allergens: [],
          defaultBudgetPaise: -100,
          city: "Delhi"
        }
      })
    ).rejects.toThrow();
  });

  it("rejects duplicate active carts for the same user", async () => {
    const user = await prisma.user.create({ data: { name: "MultiCart User" } });
    await prisma.cart.create({
      data: { userId: user.id, restaurantId: "R001", status: "ACTIVE" }
    });

    await expect(
      prisma.cart.create({
        data: { userId: user.id, restaurantId: "R001", status: "ACTIVE" }
      })
    ).rejects.toThrow();
  });

  it("rejects duplicate confirmation usage and preserves historical order snapshots", async () => {
    const user = await prisma.user.create({ data: { name: "Order User" } });
    const cart = await prisma.cart.create({
      data: { userId: user.id, restaurantId: "R001", status: "ACTIVE" }
    });

    const confirmation = await prisma.orderConfirmation.create({
      data: {
        userId: user.id,
        cartId: cart.id,
        cartVersion: 1,
        confirmationTokenHash: hashToken("confirm-secret-1"),
        cartSnapshot: [{ dishId: "D0001", quantity: 2, unitPricePaise: 15000 }],
        totalAmountPaise: 33000,
        expiresAt: new Date(Date.now() + 600_000),
        requiresAdditionalConfirmation: false
      }
    });

    const order = await prisma.order.create({
      data: {
        userId: user.id,
        restaurantId: "R001",
        confirmationId: confirmation.id,
        deliveryAddressSnapshot: { addressLine: "Indiranagar", city: "Bengaluru" },
        subtotalPaise: 30000,
        deliveryFeePaise: 3000,
        totalAmountPaise: 33000,
        estimatedDeliveryMinutes: 25,
        items: {
          create: [
            {
              dishId: "D0001",
              dishName: "Masala Dosa",
              quantity: 2,
              unitPricePaise: 15000,
              totalPricePaise: 30000,
              dishSnapshot: { id: "D0001", name: "Masala Dosa", pricePaise: 15000 }
            }
          ]
        }
      }
    });

    // Duplicate order with same confirmationId must fail
    await expect(
      prisma.order.create({
        data: {
          userId: user.id,
          restaurantId: "R001",
          confirmationId: confirmation.id,
          deliveryAddressSnapshot: { addressLine: "Indiranagar", city: "Bengaluru" },
          subtotalPaise: 30000,
          deliveryFeePaise: 3000,
          totalAmountPaise: 33000,
          estimatedDeliveryMinutes: 25
        }
      })
    ).rejects.toThrow();

    // Updating catalogue dish price & name must not alter historical order items
    await prisma.dish.update({
      where: { id: "D0001" },
      data: { name: "Masala Dosa Deluxe", pricePaise: 25000 }
    });

    const historicalItem = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: order.id }
    });
    expect(historicalItem.dishName).toBe("Masala Dosa");
    expect(historicalItem.unitPricePaise).toBe(15000);
    expect(historicalItem.totalPricePaise).toBe(30000);
  });
});
