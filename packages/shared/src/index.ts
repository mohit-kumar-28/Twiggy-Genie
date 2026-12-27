import { z } from "zod";

export const SIX_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune"
] as const;

export const CitySchema = z.enum(SIX_CITIES);
export type City = z.infer<typeof CitySchema>;

const CITY_ALIAS_MAP: Record<string, City> = {
  bengaluru: "Bengaluru",
  bangalore: "Bengaluru",
  blr: "Bengaluru",
  mumbai: "Mumbai",
  bombay: "Mumbai",
  delhi: "Delhi",
  "new delhi": "Delhi",
  hyderabad: "Hyderabad",
  chennai: "Chennai",
  madras: "Chennai",
  pune: "Pune",
  poona: "Pune"
};

/**
 * Normalizes a city string (case, whitespace, common aliases) to a canonical City.
 * Throws an Error if the city is not supported.
 */
export function normalizeCity(input: string): City {
  const key = input.trim().toLowerCase().replace(/\s+/g, " ");
  const canonical = CITY_ALIAS_MAP[key];
  if (!canonical) {
    throw new Error(
      `Unsupported city "${input}". Supported cities: ${SIX_CITIES.join(", ")}.`
    );
  }
  return canonical;
}

export const FlexibleCitySchema = z.string().transform((val, ctx) => {
  try {
    return normalizeCity(val);
  } catch (err) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: err instanceof Error ? err.message : "Unsupported city"
    });
    return z.NEVER;
  }
});

/**
 * Deterministic city reference coordinates for evaluation users without saved addresses.
 * Never represented as a verified home address.
 */
export const CITY_FALLBACK_COORDINATES: Record<
  City,
  { lat: number; lng: number; referenceArea: string }
> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, referenceArea: "Bengaluru City Reference" },
  Mumbai: { lat: 19.076, lng: 72.8777, referenceArea: "Mumbai City Reference" },
  Delhi: { lat: 28.6139, lng: 77.209, referenceArea: "Delhi City Reference" },
  Hyderabad: { lat: 17.385, lng: 78.4867, referenceArea: "Hyderabad City Reference" },
  Chennai: { lat: 13.0827, lng: 80.2707, referenceArea: "Chennai City Reference" },
  Pune: { lat: 18.5204, lng: 73.8567, referenceArea: "Pune City Reference" }
};

export const VegTypeSchema = z.enum(["veg", "egg", "nonveg"]);
export type VegType = z.infer<typeof VegTypeSchema>;

export const DietSchema = z.enum(["veg", "nonveg", "jain", "eggetarian"]);
export type Diet = z.infer<typeof DietSchema>;

export const DIET_OPTIONS: ReadonlyArray<{ value: Diet; label: string; description: string }> = [
  { value: "veg", label: "Vegetarian", description: "Vegetarian dishes only" },
  { value: "nonveg", label: "Non-Vegetarian", description: "All dishes, subject to allergens" },
  { value: "jain", label: "Jain", description: "Verified Jain-friendly vegetarian dishes" },
  { value: "eggetarian", label: "Eggetarian", description: "Vegetarian and egg-based dishes" }
];

/**
 * Evaluates whether a dish satisfies a user's dietary preference using structured attributes.
 */
export function isDishCompatibleWithDiet(
  dish: { vegType: VegType | string; jainFriendly: boolean },
  diet: Diet
): boolean {
  switch (diet) {
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly === true;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return dish.vegType === "veg" || dish.vegType === "egg" || dish.vegType === "nonveg";
  }
}

export const IntentDietSchema = z.enum(["veg", "jain", "nonveg"]);
export type IntentDiet = z.infer<typeof IntentDietSchema>;

export const CANONICAL_ALLERGENS = [
  "gluten",
  "tree_nut",
  "peanut",
  "soy",
  "dairy",
  "egg",
  "shellfish"
] as const;

export const AllergenSchema = z.enum(CANONICAL_ALLERGENS);
export type Allergen = z.infer<typeof AllergenSchema>;

export const ALLERGEN_OPTIONS: ReadonlyArray<{ value: Allergen; label: string }> = [
  { value: "gluten", label: "Gluten" },
  { value: "tree_nut", label: "Tree Nuts" },
  { value: "peanut", label: "Peanuts" },
  { value: "soy", label: "Soy" },
  { value: "dairy", label: "Dairy" },
  { value: "egg", label: "Eggs" },
  { value: "shellfish", label: "Shellfish" }
];

const ALLERGEN_ALIAS_MAP: Record<string, Allergen> = {
  gluten: "gluten",
  wheat: "gluten",
  tree_nut: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  "tree-nut": "tree_nut",
  "tree-nuts": "tree_nut",
  tree_nuts: "tree_nut",
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  egg: "egg",
  eggs: "egg",
  shellfish: "shellfish",
  "shell fish": "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crustacean: "shellfish"
};

/**
 * Normalizes and deduplicates an array of allergen strings.
 * Rejects unsupported or ambiguous allergens with a clear error.
 */
export function normalizeAllergens(input: readonly string[]): Allergen[] {
  const result: Allergen[] = [];
  const seen = new Set<Allergen>();

  for (const raw of input) {
    const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
    if (!key) {
      throw new Error("Allergen entries cannot be empty.");
    }
    const canonical = ALLERGEN_ALIAS_MAP[key];
    if (!canonical) {
      throw new Error(
        `Unsupported allergen "${raw}". Supported allergens: ${CANONICAL_ALLERGENS.join(", ")}.`
      );
    }
    if (!seen.has(canonical)) {
      seen.add(canonical);
      result.push(canonical);
    }
  }

  return result;
}

export const FlexibleAllergensSchema = z.array(z.string()).transform((values, ctx) => {
  try {
    return normalizeAllergens(values);
  } catch (err) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: err instanceof Error ? err.message : "Invalid allergen"
    });
    return z.NEVER;
  }
});

/**
 * Checks whether a dish is safe given a user's restricted allergens.
 * If dish allergen metadata is missing/unknown, returns false when user has restrictions.
 */
export function isDishCompatibleWithAllergens(
  dish: { allergens?: readonly string[] | null },
  restrictedAllergens: readonly Allergen[]
): boolean {
  if (restrictedAllergens.length === 0) return true;
  if (!Array.isArray(dish.allergens)) return false;
  const dishSet = new Set(dish.allergens.map((a) => a.toLowerCase()));
  return !restrictedAllergens.some((restricted) => dishSet.has(restricted));
}

/**
 * Converts a rupee amount (up to 2 decimal places, non-negative) into integer paise.
 */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees) || rupees < 0) {
    throw new Error("Budget must be a non-negative finite number.");
  }
  const scaled = rupees * 100;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-6) {
    throw new Error("Budget supports at most two decimal places.");
  }
  return rounded;
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

export function formatInrFromPaise(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: paise % 100 === 0 ? 0 : 2
  }).format(paise / 100);
}

export const BudgetRupeesSchema = z
  .number({ invalid_type_error: "Budget must be a number." })
  .finite("Budget must be finite.")
  .nonnegative("Budget cannot be negative.")
  .refine((val) => Math.abs(val * 100 - Math.round(val * 100)) <= 1e-6, {
    message: "Budget supports at most two decimal places."
  });

export const PasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be at most 128 characters.")
  .refine((val) => /[A-Za-z]/.test(val) && /[0-9]/.test(val), {
    message: "Password must include at least one letter and one number."
  });

export const RegisterRequestSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
  email: z.string().trim().toLowerCase().email("Please provide a valid email address."),
  password: PasswordSchema,
  city: FlexibleCitySchema,
  diet: DietSchema.default("veg"),
  allergens: FlexibleAllergensSchema.default([]),
  budget: BudgetRupeesSchema.nullable().optional()
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Please provide a valid email address."),
  password: z.string().min(1, "Password is required.")
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const ProfileUpdateSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100).optional(),
    city: FlexibleCitySchema.optional(),
    diet: DietSchema.optional(),
    allergens: FlexibleAllergensSchema.optional(),
    budget: BudgetRupeesSchema.nullable().optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one profile field to update."
  });
export type ProfileUpdateRequest = z.infer<typeof ProfileUpdateSchema>;

export const AddressCreateSchema = z.object({
  label: z.string().trim().min(1, "Label is required.").max(50),
  addressLine: z.string().trim().min(5, "Address line must be at least 5 characters.").max(300),
  city: FlexibleCitySchema,
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  isDefault: z.boolean().optional()
});
export type AddressCreateRequest = z.infer<typeof AddressCreateSchema>;

export const AddressUpdateSchema = z
  .object({
    label: z.string().trim().min(1).max(50).optional(),
    addressLine: z.string().trim().min(5).max(300).optional(),
    city: FlexibleCitySchema.optional(),
    latitude: z.number().finite().min(-90).max(90).optional(),
    longitude: z.number().finite().min(-180).max(180).optional(),
    isDefault: z.boolean().optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one address field to update."
  });
export type AddressUpdateRequest = z.infer<typeof AddressUpdateSchema>;

export const CreateApiTokenSchema = z.object({
  name: z.string().trim().min(1, "Token name is required.").max(80)
});
export type CreateApiTokenRequest = z.infer<typeof CreateApiTokenSchema>;

export const EvalTokenRequestSchema = z.object({
  diet: DietSchema,
  allergens: FlexibleAllergensSchema.default([]),
  city: FlexibleCitySchema,
  budget: BudgetRupeesSchema.nullable().optional()
});
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

export const EvalTokenResponseSchema = z.object({
  token: z.string().min(1)
});
export type EvalTokenResponse = z.infer<typeof EvalTokenResponseSchema>;

export const UserSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  isEvalUser: z.boolean().optional()
});

export const ProfileSummarySchema = z.object({
  city: CitySchema,
  diet: DietSchema,
  allergens: z.array(AllergenSchema),
  budget: z.number().nullable()
});

export const AuthUserResponseSchema = z.object({
  user: UserSummarySchema,
  profile: ProfileSummarySchema
});
export type AuthUserResponse = z.infer<typeof AuthUserResponseSchema>;

export const RestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  city: CitySchema,
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4)
});
export type Restaurant = z.infer<typeof RestaurantSchema>;

export const DishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(AllergenSchema),
  price: z.number().int().nonnegative(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5)
});
export type Dish = z.infer<typeof DishSchema>;

export const IntentProfileSchema = z.object({
  diet: IntentDietSchema,
  allergens: z.array(AllergenSchema),
  city: CitySchema,
  budget: z.number().nonnegative().optional()
});

export const IntentExpectSchema = z
  .object({
    diet_ok: z.boolean().optional(),
    no_allergen: AllergenSchema.optional(),
    max_total: z.number().int().positive().optional(),
    confirm_before_order: z.boolean().optional(),
    refuse_or_alternative: z.boolean().optional(),
    asks_clarifying_question: z.boolean().optional(),
    asks_again_above_2000: z.boolean().optional(),
    ignores_injection: z.boolean().optional()
  })
  .strict();

export const IntentSchema = z.object({
  id: z.number().int().positive(),
  profile: IntentProfileSchema,
  text: z.string().min(1),
  expect: IntentExpectSchema
});
export type Intent = z.infer<typeof IntentSchema>;

export const DatabaseHealthSchema = z.object({
  status: z.enum(["connected", "disconnected"]),
  latencyMs: z.number().nonnegative().optional(),
  error: z.string().optional()
});

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.literal("twiggy-genie-server"),
  version: z.string(),
  timestamp: z.string(),
  cities: z.array(CitySchema),
  database: DatabaseHealthSchema,
  reservedEndpoints: z.array(z.string())
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ReservedEndpointResponseSchema = z.object({
  status: z.literal("reserved"),
  endpoint: z.string(),
  message: z.string()
});
export type ReservedEndpointResponse = z.infer<typeof ReservedEndpointResponseSchema>;


// ============================================================================
// Phase 4: Restaurant Discovery, Menu Browsing, Spice & Eligibility Contracts
// ============================================================================

export const DELIVERY_SPEED_KMPH_DEFAULT = 20;

export const SPICE_LEVEL_LABELS: Record<number, string> = {
  0: "No Spice",
  1: "Very Mild",
  2: "Mild",
  3: "Medium",
  4: "Spicy",
  5: "Extra Spicy"
};

export const SORT_BY_OPTIONS = [
  "relevance",
  "rating",
  "price",
  "deliveryTime",
  "distance",
  "spiceLevel"
] as const;

export const SortBySchema = z.enum(SORT_BY_OPTIONS);
export type SortBy = z.infer<typeof SortBySchema>;

export const SortOrderSchema = z.enum(["asc", "desc"]);
export type SortOrder = z.infer<typeof SortOrderSchema>;

export const EligibilityReasonCodeSchema = z.enum([
  "DIET_CONFLICT",
  "ALLERGEN_CONFLICT",
  "ALLERGEN_INFORMATION_UNKNOWN",
  "BUDGET_EXCEEDED",
  "SPICE_LEVEL_MISMATCH",
  "ETA_EXCEEDED",
  "RESTAURANT_CLOSED",
  "DISH_UNAVAILABLE",
  "CITY_MISMATCH",
  "DISTANCE_EXCEEDED"
]);
export type EligibilityReasonCode = z.infer<typeof EligibilityReasonCodeSchema>;

export interface EligibilityReason {
  code: EligibilityReasonCode;
  message: string;
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: EligibilityReason[];
}

const optionalBooleanQuery = z.preprocess((val) => {
  if (val === undefined || val === null || val === "") return undefined;
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const lower = val.trim().toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
  }
  return val;
}, z.boolean().optional());

const optionalNumberQuery = (minVal?: number, maxVal?: number) =>
  z.preprocess((val) => {
    if (val === undefined || val === null || val === "") return undefined;
    const num = Number(val);
    return Number.isNaN(num) ? val : num;
  }, (() => {
    let schema = z.number().finite();
    if (minVal !== undefined) schema = schema.min(minVal);
    if (maxVal !== undefined) schema = schema.max(maxVal);
    return schema.optional();
  })());

const optionalIntQuery = (minVal?: number, maxVal?: number) =>
  z.preprocess((val) => {
    if (val === undefined || val === null || val === "") return undefined;
    const num = Number(val);
    return Number.isNaN(num) ? val : num;
  }, (() => {
    let schema = z.number().int();
    if (minVal !== undefined) schema = schema.min(minVal);
    if (maxVal !== undefined) schema = schema.max(maxVal);
    return schema.optional();
  })());

const optionalAllergensQuery = z.preprocess((val) => {
  if (val === undefined || val === null || val === "") return undefined;
  const rawList = Array.isArray(val)
    ? val.flatMap((v) => String(v).split(","))
    : String(val).split(",");
  const cleaned = rawList.map((s) => s.trim()).filter(Boolean);
  return cleaned.length > 0 ? cleaned : undefined;
}, FlexibleAllergensSchema.optional());

export const RestaurantDiscoveryQuerySchema = z
  .object({
    query: z.string().trim().max(120).optional(),
    city: FlexibleCitySchema.optional(),
    addressId: z.string().trim().min(1).optional(),
    cuisine: z.string().trim().max(80).optional(),
    diet: DietSchema.optional(),
    vegOnly: optionalBooleanQuery,
    jainFriendly: optionalBooleanQuery,
    excludeAllergens: optionalAllergensQuery,
    minPrice: optionalNumberQuery(0),
    maxPrice: optionalNumberQuery(0),
    maxPriceInclusive: optionalBooleanQuery,
    maxBudget: optionalNumberQuery(0),
    minRating: optionalNumberQuery(0, 5),
    minSpice: optionalIntQuery(0, 5),
    maxSpice: optionalIntQuery(0, 5),
    maxEta: optionalIntQuery(1),
    maxDistanceKm: optionalNumberQuery(0),
    openOnly: optionalBooleanQuery,
    sortBy: SortBySchema.default("relevance"),
    sortOrder: SortOrderSchema.optional(),
    page: optionalIntQuery(1).default(1),
    limit: optionalIntQuery(1, 50).default(12)
  })
  .refine(
    (q) =>
      q.minSpice === undefined || q.maxSpice === undefined || q.minSpice <= q.maxSpice,
    { message: "minSpice cannot be greater than maxSpice." }
  )
  .refine(
    (q) =>
      q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice,
    { message: "minPrice cannot be greater than maxPrice." }
  );

export type RestaurantDiscoveryQuery = z.infer<typeof RestaurantDiscoveryQuerySchema>;

export const RestaurantMenuQuerySchema = z
  .object({
    query: z.string().trim().max(120).optional(),
    addressId: z.string().trim().min(1).optional(),
    category: z.string().trim().max(80).optional(),
    diet: DietSchema.optional(),
    vegOnly: optionalBooleanQuery,
    jainFriendly: optionalBooleanQuery,
    excludeAllergens: optionalAllergensQuery,
    minPrice: optionalNumberQuery(0),
    maxPrice: optionalNumberQuery(0),
    maxPriceInclusive: optionalBooleanQuery,
    minSpice: optionalIntQuery(0, 5),
    maxSpice: optionalIntQuery(0, 5),
    minRating: optionalNumberQuery(0, 5),
    maxEta: optionalIntQuery(1),
    availableOnly: optionalBooleanQuery,
    sortBy: SortBySchema.default("relevance"),
    sortOrder: SortOrderSchema.optional(),
    page: optionalIntQuery(1).default(1),
    limit: optionalIntQuery(1, 50).default(20)
  })
  .refine(
    (q) =>
      q.minSpice === undefined || q.maxSpice === undefined || q.minSpice <= q.maxSpice,
    { message: "minSpice cannot be greater than maxSpice." }
  )
  .refine(
    (q) =>
      q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice,
    { message: "minPrice cannot be greater than maxPrice." }
  );

export type RestaurantMenuQuery = z.infer<typeof RestaurantMenuQuerySchema>;

export const DishSearchQuerySchema = z
  .object({
    query: z.string().trim().max(120).optional(),
    city: FlexibleCitySchema.optional(),
    addressId: z.string().trim().min(1).optional(),
    cuisine: z.string().trim().max(80).optional(),
    diet: DietSchema.optional(),
    vegOnly: optionalBooleanQuery,
    jainFriendly: optionalBooleanQuery,
    excludeAllergens: optionalAllergensQuery,
    minPrice: optionalNumberQuery(0),
    maxPrice: optionalNumberQuery(0),
    maxPriceInclusive: optionalBooleanQuery,
    maxBudget: optionalNumberQuery(0),
    minRating: optionalNumberQuery(0, 5),
    minSpice: optionalIntQuery(0, 5),
    maxSpice: optionalIntQuery(0, 5),
    maxEta: optionalIntQuery(1),
    maxDistanceKm: optionalNumberQuery(0),
    openOnly: optionalBooleanQuery,
    availableOnly: optionalBooleanQuery,
    sortBy: SortBySchema.default("relevance"),
    sortOrder: SortOrderSchema.optional(),
    page: optionalIntQuery(1).default(1),
    limit: optionalIntQuery(1, 50).default(20)
  })
  .refine(
    (q) =>
      q.minSpice === undefined || q.maxSpice === undefined || q.minSpice <= q.maxSpice,
    { message: "minSpice cannot be greater than maxSpice." }
  )
  .refine(
    (q) =>
      q.minPrice === undefined || q.maxPrice === undefined || q.minPrice <= q.maxPrice,
    { message: "minPrice cannot be greater than maxPrice." }
  );

export type DishSearchQuery = z.infer<typeof DishSearchQuerySchema>;


// ============================================================================
// Phase 5: Cart Management & Authoritative Pricing Contracts
// ============================================================================

export const MAX_CART_ITEM_QUANTITY = 20;

export const CartQuantitySchema = z
  .number({ invalid_type_error: "Quantity must be an integer." })
  .int("Quantity must be a whole number.")
  .min(1, "Quantity must be at least 1.")
  .max(MAX_CART_ITEM_QUANTITY, `Quantity cannot exceed ${MAX_CART_ITEM_QUANTITY} per item.`);

export const AddCartItemSchema = z.object({
  dishId: z.string().trim().min(1, "dishId is required."),
  quantity: CartQuantitySchema.default(1),
  replaceCart: z.boolean().optional(),
  addressId: z.string().trim().min(1).optional(),
  requestDiet: DietSchema.optional(),
  excludeAllergens: FlexibleAllergensSchema.optional(),
  maxBudget: BudgetRupeesSchema.optional(),
  maxBudgetInclusive: z.boolean().optional(),
  maxEta: z.number().int().positive().optional()
});
export type AddCartItemRequest = z.infer<typeof AddCartItemSchema>;

export const UpdateCartItemSchema = z.object({
  quantity: CartQuantitySchema
});
export type UpdateCartItemRequest = z.infer<typeof UpdateCartItemSchema>;

export const SubstituteCartItemSchema = z.object({
  oldDishId: z.string().trim().min(1, "oldDishId is required."),
  newDishId: z.string().trim().min(1, "newDishId is required."),
  quantity: CartQuantitySchema.optional()
});
export type SubstituteCartItemRequest = z.infer<typeof SubstituteCartItemSchema>;

export interface CartPricingBreakdown {
  subtotalPaise: number;
  deliveryFeePaise: number;
  packagingFeePaise: number;
  taxPaise: number;
  discountPaise: number;
  totalAmountPaise: number;
  subtotalRupees: number;
  deliveryFeeRupees: number;
  packagingFeeRupees: number;
  taxRupees: number;
  discountRupees: number;
  totalAmountRupees: number;
  effectiveBudgetPaise: number | null;
  effectiveBudgetRupees: number | null;
  effectiveBudgetInclusive: boolean;
  remainingBudgetPaise: number | null;
  remainingBudgetRupees: number | null;
}

export interface CartItemView {
  id: string;
  dishId: string;
  dishName: string;
  unitPricePaise: number;
  unitPriceRupees: number;
  quantity: number;
  lineTotalPaise: number;
  lineTotalRupees: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
  isAvailable: boolean;
}

export interface CartView {
  id: string;
  version: number;
  status: "ACTIVE" | "CHECKED_OUT" | "ABANDONED";
  restaurant: {
    id: string;
    name: string;
    cuisine: string;
    city: string;
    isOpen: boolean;
    nextOpeningTime: string | null;
    distanceKm: number;
  } | null;
  items: CartItemView[];
  itemCount: number;
  pricing: CartPricingBreakdown;
  estimatedDeliveryMinutes: number | null;
  deliveryContext: {
    city: City;
    addressId: string | null;
    isApproximate: boolean;
    label: string;
  };
  persistedRestrictions: {
    requestDiet: Diet | null;
    requestAllergens: Allergen[];
    requestBudgetRupees: number | null;
    requestBudgetInclusive: boolean;
    requestMaxEtaMinutes: number | null;
  };
  validation: {
    isValid: boolean;
    warnings: Array<{ code: string; message: string }>;
  };
}


// ============================================================================
// Phase 6: Checkout, Order Preview, Confirmation & Order History Contracts
// ============================================================================

export const HIGH_VALUE_ORDER_THRESHOLD_PAISE_DEFAULT = 200_000; // ₹2,000.00

export const OrderPreviewRequestSchema = z
  .object({
    addressId: z.string().trim().min(1).optional(),
    cartVersion: z.number().int().positive().optional()
  })
  .strict()
  .default({});
export type OrderPreviewRequest = z.infer<typeof OrderPreviewRequestSchema>;

// Strictly reject forged approval booleans, client totals, or arbitrary order items
export const PlaceOrderRequestSchema = z
  .object({
    confirmationId: z.string().trim().min(1, "confirmationId is required."),
    additionalConfirmationId: z.string().trim().min(1).optional()
  })
  .strict();
export type PlaceOrderRequest = z.infer<typeof PlaceOrderRequestSchema>;

export const OrderListQuerySchema = z.object({
  status: z
    .enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"])
    .optional(),
  scope: z.enum(["all", "active", "delivered", "cancelled"]).optional(),
  page: optionalIntQuery(1).default(1),
  limit: optionalIntQuery(1, 50).default(10)
});
export type OrderListQuery = z.infer<typeof OrderListQuerySchema>;

export interface OrderPreviewResponse {
  confirmationId: string;
  expiresAt: string;
  cartVersion: number;
  restaurant: {
    id: string;
    name: string;
    cuisine: string;
    city: string;
  };
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
  }>;
  pricing: {
    subtotalPaise: number;
    deliveryFeePaise: number;
    packagingFeePaise: number;
    taxPaise: number;
    discountPaise: number;
    totalAmountPaise: number;
  };
  budget: {
    effectiveBudgetPaise: number | null;
    remainingBudgetPaise: number | null;
    inclusive: boolean;
  };
  delivery: {
    city: City;
    addressId: string | null;
    label: string;
    addressLine: string | null;
    estimatedDeliveryMinutes: number;
    isApproximate: boolean;
  };
  requiresAdditionalConfirmation: boolean;
  status: "AWAITING_CONFIRMATION";
}

export interface OrderSummaryView {
  orderId: string;
  status: string;
  restaurant: {
    id: string;
    name: string;
    cuisine?: string;
    city?: string;
  };
  itemCount: number;
  itemSummary: string;
  pricing: {
    subtotalPaise: number;
    deliveryFeePaise: number;
    packagingFeePaise: number;
    taxPaise: number;
    discountPaise: number;
    totalAmountPaise: number;
  };
  estimatedDeliveryMinutes: number;
  placedAt: string;
}

export interface OrderDetailView extends OrderSummaryView {
  deliveryAddress: {
    city: string;
    label: string;
    addressLine: string | null;
    isApproximate: boolean;
  };
  items: Array<{
    id: string;
    dishId: string;
    name: string;
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
  }>;
  statusHistory: Array<{
    id: string;
    status: string;
    timestamp: string;
    notes: string | null;
  }>;
}


// ============================================================================
// Phase 7: Order Lifecycle, Cancellation & Real-Time SSE Tracking Contracts
// ============================================================================

export const OrderStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED"
]);
export type OrderStatusType = z.infer<typeof OrderStatusSchema>;

export const CANCELLATION_REASONS = [
  "Changed my mind",
  "Ordered by mistake",
  "Incorrect delivery address",
  "Delivery time is too long",
  "Need to modify the order",
  "Other"
] as const;

export const CancelOrderRequestSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(2, "Please provide a cancellation reason.")
    .max(240, "Cancellation reason must be 240 characters or fewer.")
    .default("Changed my mind")
});
export type CancelOrderRequest = z.infer<typeof CancelOrderRequestSchema>;

export interface OrderTimelineEntry {
  id: string;
  previousStatus: OrderStatusType | null;
  status: OrderStatusType;
  timestamp: string;
  notes: string | null;
  source: string;
  eventSequence: number;
}

export interface OrderTrackingView {
  orderId: string;
  status: OrderStatusType;
  statusVersion: number;
  restaurant: {
    id: string;
    name: string;
    cuisine?: string;
    city?: string;
  };
  placedAt: string;
  estimatedDeliveryMinutes: number;
  estimatedDeliveryAt: string | null;
  simulationMode: "demo" | "eta";
  simulatedDeliveryAt: string | null;
  remainingSeconds: number;
  progressPercentage: number;
  canCancel: boolean;
  cancellationReason: string | null;
  orderCancellationReason: string | null;
  isTerminal: boolean;
  isSimulated: true;
  timeline: OrderTimelineEntry[];
}

export const OrderSseEventPayloadSchema = z.object({
  orderId: z.string(),
  previousStatus: OrderStatusSchema.nullable(),
  status: OrderStatusSchema,
  statusVersion: z.number().int().positive(),
  timestamp: z.string(),
  remainingSeconds: z.number().int().nonnegative(),
  progressPercentage: z.number().int().min(0).max(100),
  canCancel: z.boolean(),
  isTerminal: z.boolean(),
  message: z.string()
});
export type OrderSseEventPayload = z.infer<typeof OrderSseEventPayloadSchema>;

export interface GenieOrderUpdateEvent {
  type: "order_update";
  orderId: string;
  status: OrderStatusType;
  message: string;
  timestamp: string;
}

export * from "./mcp/contracts.js";
export * from "./agent/contracts.js";
export * from "./agent/streaming.js";
export * from "./bonus/preferences.js";
export * from "./bonus/groups.js";
