import { z } from "zod";

export const MCP_TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order"
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

const McpDietEnum = z.enum(["veg", "nonveg", "jain", "eggetarian"]);

// ============================================================================
// Shared Output Building Blocks
// ============================================================================

export const McpErrorDetailSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.record(z.unknown()).optional(),
  additional_confirmation_id: z.string().optional(),
  total_amount_paise: z.number().int().nonnegative().optional(),
  expires_at: z.string().optional()
});

export const McpErrorOutputSchema = z.object({
  success: z.literal(false),
  error: McpErrorDetailSchema
});

export const McpDishSummarySchema = z.object({
  dish_id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  category: z.string().nullable(),
  price_paise: z.number().int().nonnegative(),
  price_rupees: z.number().nonnegative(),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  known_allergens: z.array(z.string()),
  prep_time_minutes: z.number().int().nonnegative(),
  estimated_delivery_minutes: z.number().int().nonnegative(),
  is_available: z.boolean(),
  eligible: z.boolean().optional()
});

export const McpPricingSchema = z.object({
  subtotal_paise: z.number().int().nonnegative(),
  delivery_fee_paise: z.number().int().nonnegative(),
  packaging_fee_paise: z.number().int().nonnegative(),
  tax_paise: z.number().int().nonnegative(),
  discount_paise: z.number().int().nonnegative(),
  total_amount_paise: z.number().int().nonnegative(),
  total_amount_rupees: z.number().nonnegative()
});

export const McpPaginationSchema = z.object({
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  total_pages: z.number().int().nonnegative()
});

// ============================================================================
// Tool 1: search_restaurants
// ============================================================================

export const SearchRestaurantsMcpInputSchema = z
  .object({
    query: z.string().trim().max(120).optional().describe("Optional dish, restaurant, or cuisine search text."),
    city: z.string().trim().max(40).optional().describe("Delivery city (defaults to user profile city)."),
    cuisine: z.string().trim().max(60).optional().describe("Filter by cuisine."),
    diet: McpDietEnum.optional().describe("Optional dietary preference filter (cannot weaken saved profile diet)."),
    veg_only: z.boolean().optional().describe("Restrict to vegetarian dishes."),
    jain_friendly: z.boolean().optional().describe("Restrict to verified Jain-friendly dishes."),
    exclude_allergens: z
      .array(z.string().trim().min(1).max(32))
      .max(15)
      .optional()
      .describe("Additional allergens to exclude beyond saved profile allergens."),
    min_price: z.number().nonnegative().max(100000).optional().describe("Minimum dish price in rupees."),
    max_price: z.number().nonnegative().max(100000).optional().describe("Maximum dish price in rupees."),
    max_price_inclusive: z
      .boolean()
      .optional()
      .describe("Whether max_price is inclusive (true) or strictly exclusive (false, e.g. under ₹300)."),
    budget: z.number().nonnegative().max(100000).optional().describe("Optional request budget in rupees (cannot exceed profile budget)."),
    min_rating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating."),
    min_spice: z.number().int().min(0).max(5).optional().describe("Minimum spice level (0-5)."),
    max_spice: z.number().int().min(0).max(5).optional().describe("Maximum spice level (0-5)."),
    max_eta_minutes: z.number().int().positive().max(180).optional().describe("Maximum estimated delivery time in minutes."),
    max_distance_km: z.number().positive().max(50).optional().describe("Maximum distance in km."),
    open_only: z.boolean().optional().describe("Only include currently open restaurants (defaults to true for ordering)."),
    sort_by: z
      .enum(["relevance", "rating", "price_asc", "price_desc", "eta", "distance", "less_spicy", "most_spicy", "best_value"])
      .optional()
      .describe("Sort order."),
    page: z.number().int().positive().max(100).optional().describe("Page number (default 1)."),
    limit: z.number().int().positive().max(25).optional().describe("Results per page (default 10, max 25)."),
    address_id: z.string().trim().min(1).max(64).optional().describe("Owned delivery address ID.")
  })
  .strict();

export const McpEligibleDishRecommendationSchema = z.object({
  dish_id: z.string(),
  dish_name: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  cuisine: z.string(),
  price_paise: z.number().int().nonnegative(),
  estimated_total_paise: z.number().int().nonnegative(),
  rating: z.number(),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  prep_minutes: z.number().int().nonnegative(),
  delivery_eta_minutes: z.number().int().nonnegative(),
  is_available: z.boolean(),
  is_open: z.boolean(),
  can_order_now: z.boolean(),
  eligibility_status: z.literal("ELIGIBLE")
});

export const SearchRestaurantsMcpOutputSchema = z.object({
  success: z.boolean(),
  error: McpErrorDetailSchema.optional(),
  city: z.string().optional(),
  matching_restaurant_count: z.number().int().nonnegative().optional(),
  eligible_dish_count: z.number().int().nonnegative().optional(),
  no_result_reason: z
    .enum([
      "NO_OPEN_RESTAURANTS",
      "NO_MATCHING_DISHES",
      "DIET_RESTRICTION",
      "ALLERGEN_RESTRICTION",
      "BUDGET_RESTRICTION",
      "ETA_RESTRICTION",
      "SPICE_RESTRICTION",
      "LOCATION_UNAVAILABLE"
    ])
    .nullable()
    .optional(),
  applied_constraints: z
    .object({
      diet: McpDietEnum,
      exclude_allergens: z.array(z.string()),
      budget_paise: z.number().int().nonnegative().nullable(),
      budget_inclusive: z.boolean(),
      budget_clamped_to_profile: z.boolean().optional(),
      max_eta_minutes: z.number().int().positive().optional(),
      min_spice: z.number().int().min(0).max(5).optional(),
      max_spice: z.number().int().min(0).max(5).optional(),
      open_only: z.boolean()
    })
    .optional(),
  eligible_dishes: z.array(McpEligibleDishRecommendationSchema).optional(),
  restaurants: z
    .array(
      z.object({
        restaurant_id: z.string(),
        name: z.string(),
        city: z.string(),
        cuisine: z.string(),
        rating: z.number(),
        is_open: z.boolean(),
        distance_km: z.number(),
        estimated_delivery_minutes: z.number().int().nonnegative(),
        minimum_price_paise: z.number().int().nonnegative().nullable(),
        matching_dish_count: z.number().int().nonnegative(),
        matching_dishes: z.array(McpDishSummarySchema)
      })
    )
    .optional(),
  pagination: McpPaginationSchema.optional()
});

// ============================================================================
// Tool 2: get_menu
// ============================================================================

export const GetMenuMcpInputSchema = z
  .object({
    restaurant_id: z.string().trim().min(1).max(64).describe("Target restaurant ID (e.g. R001)."),
    query: z.string().trim().max(120).optional().describe("Filter dishes by name."),
    category: z.string().trim().max(60).optional().describe("Filter dishes by category."),
    diet: McpDietEnum.optional().describe("Optional dietary filter (cannot weaken profile diet)."),
    veg_only: z.boolean().optional().describe("Restrict to vegetarian dishes."),
    jain_friendly: z.boolean().optional().describe("Restrict to Jain-friendly dishes."),
    exclude_allergens: z.array(z.string().trim().min(1).max(32)).max(15).optional().describe("Additional allergens to exclude."),
    min_price: z.number().nonnegative().max(100000).optional().describe("Minimum price in rupees."),
    max_price: z.number().nonnegative().max(100000).optional().describe("Maximum price in rupees."),
    max_price_inclusive: z.boolean().optional().describe("Whether max_price is inclusive (default true)."),
    min_spice: z.number().int().min(0).max(5).optional().describe("Minimum spice level (0-5)."),
    max_spice: z.number().int().min(0).max(5).optional().describe("Maximum spice level (0-5)."),
    max_eta_minutes: z.number().int().positive().max(180).optional().describe("Maximum delivery ETA in minutes."),
    available_only: z.boolean().optional().describe("Only include available dishes."),
    sort_by: z.enum(["relevance", "rating", "price_asc", "price_desc", "eta", "distance"]).optional(),
    page: z.number().int().positive().max(100).optional().describe("Page number (default 1)."),
    limit: z.number().int().positive().max(50).optional().describe("Items per page (default 20, max 50)."),
    address_id: z.string().trim().min(1).max(64).optional().describe("Owned delivery address ID.")
  })
  .strict();

export const GetMenuMcpOutputSchema = z.object({
  success: z.boolean(),
  error: McpErrorDetailSchema.optional(),
  restaurant: z
    .object({
      restaurant_id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      rating: z.number(),
      is_open: z.boolean(),
      open_hours: z.string(),
      closing_hours: z.string(),
      is_overnight: z.boolean(),
      distance_km: z.number()
    })
    .optional(),
  dishes: z.array(McpDishSummarySchema).optional(),
  pagination: McpPaginationSchema.optional()
});

// ============================================================================
// Tool 3 & 4: add_to_cart & view_cart
// ============================================================================

export const McpCartViewSchema = z.object({
  cart_id: z.string(),
  cart_version: z.number().int().nonnegative(),
  restaurant: z
    .object({
      restaurant_id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      is_open: z.boolean()
    })
    .nullable(),
  items: z.array(
    z.object({
      item_id: z.string(),
      dish_id: z.string(),
      name: z.string(),
      quantity: z.number().int().positive(),
      unit_price_paise: z.number().int().nonnegative(),
      line_total_paise: z.number().int().nonnegative(),
      veg_type: z.string(),
      jain_friendly: z.boolean(),
      spice_level: z.number().int().min(0).max(5),
      known_allergens: z.array(z.string())
    })
  ),
  item_count: z.number().int().nonnegative(),
  pricing: McpPricingSchema,
  effective_budget_paise: z.number().int().nonnegative().nullable(),
  remaining_budget_paise: z.number().int().nullable(),
  estimated_delivery_minutes: z.number().int().nonnegative().nullable(),
  is_valid: z.boolean(),
  warnings: z.array(
    z.object({
      code: z.string(),
      message: z.string(),
      dish_id: z.string().optional()
    })
  )
});

export const AddToCartMcpInputSchema = z
  .object({
    operation: z
      .enum(["add", "set_quantity", "remove", "substitute", "clear", "replace_cart"])
      .optional()
      .default("add")
      .describe("Cart operation to perform (default: add). Use replace_cart only after user confirms switching restaurants."),
    dish_id: z.string().trim().min(1).max(64).optional().describe("Dish ID to add (required for add and replace_cart)."),
    quantity: z.number().int().positive().max(20).optional().describe("Positive integer quantity (default 1 for add; required for set_quantity)."),
    item_id: z.string().trim().min(1).max(64).optional().describe("Existing cart item ID (required for set_quantity, remove, substitute)."),
    replacement_dish_id: z.string().trim().min(1).max(64).optional().describe("New dish ID (required for substitute)."),
    diet: McpDietEnum.optional().describe("Optional stricter request-level dietary restriction."),
    exclude_allergens: z.array(z.string().trim().min(1).max(32)).max(15).optional().describe("Additional allergens to exclude for this cart."),
    budget: z.number().nonnegative().max(100000).optional().describe("Optional request-level budget cap in rupees."),
    budget_inclusive: z.boolean().optional().describe("Whether budget is inclusive (true) or strictly exclusive (false)."),
    max_eta_minutes: z.number().int().positive().max(180).optional().describe("Optional maximum delivery ETA in minutes."),
    address_id: z.string().trim().min(1).max(64).optional().describe("Owned delivery address ID.")
  })
  .strict();

export const CartMcpOutputSchema = z.object({
  success: z.boolean(),
  error: McpErrorDetailSchema.optional(),
  cart: McpCartViewSchema.optional()
});

export const ViewCartMcpInputSchema = z.object({}).strict();

// ============================================================================
// Tool 5: preview_order
// ============================================================================

export const PreviewOrderMcpInputSchema = z
  .object({
    cart_version: z.number().int().positive().optional().describe("Optional expected cart version."),
    address_id: z.string().trim().min(1).max(64).optional().describe("Optional owned delivery address ID.")
  })
  .strict();

export const PreviewOrderMcpOutputSchema = z.object({
  success: z.boolean(),
  error: McpErrorDetailSchema.optional(),
  confirmation_id: z.string().optional(),
  expires_at: z.string().optional(),
  cart_version: z.number().int().positive().optional(),
  restaurant: z
    .object({
      restaurant_id: z.string(),
      name: z.string(),
      cuisine: z.string(),
      city: z.string()
    })
    .optional(),
  items: z
    .array(
      z.object({
        dish_id: z.string(),
        name: z.string(),
        quantity: z.number().int().positive(),
        unit_price_paise: z.number().int().nonnegative(),
        line_total_paise: z.number().int().nonnegative()
      })
    )
    .optional(),
  pricing: McpPricingSchema.optional(),
  estimated_delivery_minutes: z.number().int().nonnegative().optional(),
  delivery_location: z
    .object({
      city: z.string(),
      label: z.string(),
      is_approximate: z.boolean()
    })
    .optional(),
  requires_additional_confirmation: z.boolean().optional(),
  status: z.literal("AWAITING_CONFIRMATION").optional()
});

// ============================================================================
// Tool 6: place_order
// ============================================================================

export const PlaceOrderMcpInputSchema = z
  .object({
    confirmation_id: z
      .string()
      .trim()
      .min(1)
      .max(256)
      .describe("Single-use confirmation_id issued by preview_order after presenting the preview and obtaining explicit user approval."),
    additional_confirmation_id: z
      .string()
      .trim()
      .min(1)
      .max(256)
      .optional()
      .describe("Second-step challenge credential required for orders above ₹2,000 after separate user approval.")
  })
  .strict();

export const PlaceOrderMcpOutputSchema = z.object({
  success: z.boolean(),
  error: McpErrorDetailSchema.optional(),
  order_id: z.string().optional(),
  status: z.literal("PLACED").optional(),
  restaurant: z
    .object({
      restaurant_id: z.string(),
      name: z.string(),
      city: z.string()
    })
    .optional(),
  items: z
    .array(
      z.object({
        dish_id: z.string(),
        name: z.string(),
        quantity: z.number().int().positive(),
        unit_price_paise: z.number().int().nonnegative(),
        line_total_paise: z.number().int().nonnegative()
      })
    )
    .optional(),
  total_amount_paise: z.number().int().nonnegative().optional(),
  total_amount_rupees: z.number().nonnegative().optional(),
  estimated_delivery_minutes: z.number().int().nonnegative().optional(),
  placed_at: z.string().optional()
});

// ============================================================================
// Tool 7: track_order
// ============================================================================

export const TrackOrderMcpInputSchema = z
  .object({
    order_id: z.string().trim().min(1).max(64).describe("Order ID to track.")
  })
  .strict();

export const TrackOrderMcpOutputSchema = z.object({
  success: z.boolean(),
  error: McpErrorDetailSchema.optional(),
  order_id: z.string().optional(),
  status: z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]).optional(),
  status_version: z.number().int().positive().optional(),
  restaurant: z
    .object({
      restaurant_id: z.string(),
      name: z.string(),
      cuisine: z.string().optional(),
      city: z.string().optional()
    })
    .optional(),
  item_summary: z.string().optional(),
  total_amount_paise: z.number().int().nonnegative().optional(),
  placed_at: z.string().optional(),
  estimated_delivery_minutes: z.number().int().nonnegative().optional(),
  estimated_delivery_at: z.string().nullable().optional(),
  simulated_delivery_at: z.string().nullable().optional(),
  simulation_mode: z.enum(["demo", "eta"]).optional(),
  remaining_seconds: z.number().int().nonnegative().optional(),
  progress_percentage: z.number().int().min(0).max(100).optional(),
  can_cancel: z.boolean().optional(),
  cancellation_reason: z.string().nullable().optional(),
  order_cancellation_reason: z.string().nullable().optional(),
  is_terminal: z.boolean().optional(),
  timeline: z
    .array(
      z.object({
        event_sequence: z.number().int().positive(),
        previous_status: z.string().nullable(),
        status: z.string(),
        timestamp: z.string(),
        notes: z.string().nullable(),
        source: z.string()
      })
    )
    .optional()
});

// ============================================================================
// Tool 8: cancel_order
// ============================================================================

export const CancelOrderMcpInputSchema = z
  .object({
    order_id: z.string().trim().min(1).max(64).describe("Order ID to cancel."),
    reason: z
      .string()
      .trim()
      .min(2)
      .max(240)
      .optional()
      .default("Cancelled by user")
      .describe("Reason for cancelling the order.")
  })
  .strict();

export const CancelOrderMcpOutputSchema = z.object({
  success: z.boolean(),
  error: McpErrorDetailSchema.optional(),
  order_id: z.string().optional(),
  status: z.literal("CANCELLED").optional(),
  cancelled_at: z.string().optional(),
  reason: z.string().nullable().optional(),
  message: z.string().optional()
});
