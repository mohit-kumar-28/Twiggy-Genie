import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import {
  AddToCartMcpInputSchema,
  CartMcpOutputSchema,
  type AddCartItemRequest,
  type SubstituteCartItemRequest,
  type UpdateCartItemRequest
} from "@twiggy-genie/shared";
import {
  addItemToCart,
  clearCart,
  getActiveCart,
  removeCartItem,
  substituteCartItem,
  updateCartItemQuantity
} from "../../modules/cart/cart.service.js";
import { ValidationError } from "../../utils/errors.js";
import type { McpAuthContext } from "../context.js";
import { toMcpToolError } from "../errors.js";
import { serializeCartForMcp, toMcpToolSuccess } from "../serializers.js";

export function registerAddToCartTool(
  server: McpServer,
  prisma: PrismaClient,
  auth: McpAuthContext,
  clock: () => Date
): void {
  server.registerTool(
    "add_to_cart",
    {
      description:
        "Add a dish to the authenticated user's cart or manage cart items (add, set_quantity, remove, substitute, clear, replace_cart). Enforces dietary, allergen, budget, ETA, and single-restaurant guardrails. Use replace_cart or clear only after explicit user confirmation.",
      inputSchema: AddToCartMcpInputSchema,
      outputSchema: CartMcpOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false
      }
    },
    async (args) => {
      try {
        const input = AddToCartMcpInputSchema.parse(args ?? {});
        const now = clock();
        let cart;

        switch (input.operation) {
          case "add":
          case "replace_cart": {
            if (!input.dish_id) {
              throw new ValidationError("dish_id is required for add and replace_cart.");
            }
            const payload: AddCartItemRequest = {
              dishId: input.dish_id,
              quantity: input.quantity ?? 1,
              replaceCart: input.operation === "replace_cart",
              requestDiet: input.diet,
              excludeAllergens: input.exclude_allergens as AddCartItemRequest["excludeAllergens"],
              maxBudget: input.budget,
              maxBudgetInclusive: input.budget_inclusive,
              maxEta: input.max_eta_minutes,
              addressId: input.address_id
            };
            cart = await addItemToCart(prisma, auth.userId, payload, now);
            break;
          }
          case "set_quantity": {
            if (!input.item_id || input.quantity === undefined) {
              throw new ValidationError("item_id and quantity are required for set_quantity.");
            }
            const payload: UpdateCartItemRequest = { quantity: input.quantity };
            cart = await updateCartItemQuantity(prisma, auth.userId, input.item_id, payload, now);
            break;
          }
          case "remove": {
            if (!input.item_id) {
              throw new ValidationError("item_id is required for remove.");
            }
            cart = await removeCartItem(prisma, auth.userId, input.item_id, now);
            break;
          }
          case "substitute": {
            if ((!input.item_id && !input.dish_id) || !input.replacement_dish_id) {
              throw new ValidationError("item_id (or dish_id) and replacement_dish_id are required for substitute.");
            }
            let oldDishId = input.dish_id;
            if (!oldDishId && input.item_id) {
              const current = await getActiveCart(prisma, auth.userId, now);
              const matched = current.items.find(
                (i) => i.id === input.item_id || i.dishId === input.item_id
              );
              oldDishId = matched?.dishId ?? input.item_id;
            }
            const payload: SubstituteCartItemRequest = {
              oldDishId: oldDishId!,
              newDishId: input.replacement_dish_id,
              quantity: input.quantity
            };
            cart = await substituteCartItem(prisma, auth.userId, payload, now);
            break;
          }
          case "clear": {
            cart = await clearCart(prisma, auth.userId, now);
            break;
          }
        }

        const serialized = serializeCartForMcp(cart);
        const text =
          serialized.item_count === 0
            ? "Cart is now empty."
            : `Cart updated (${serialized.item_count} item(s), total ₹${serialized.pricing.total_amount_rupees.toFixed(2)}, v${serialized.cart_version}).`;

        return toMcpToolSuccess(text, {
          success: true,
          cart: serialized
        });
      } catch (err) {
        return toMcpToolError(err);
      }
    }
  );
}
