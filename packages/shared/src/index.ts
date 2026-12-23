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

export const VegTypeSchema = z.enum(["veg", "egg", "nonveg"]);
export type VegType = z.infer<typeof VegTypeSchema>;

export const DietSchema = z.enum(["veg", "nonveg", "jain", "eggetarian"]);
export type Diet = z.infer<typeof DietSchema>;

export const IntentDietSchema = z.enum(["veg", "jain", "nonveg"]);
export type IntentDiet = z.infer<typeof IntentDietSchema>;

export const AllergenSchema = z.enum([
  "gluten",
  "tree_nut",
  "peanut",
  "soy",
  "dairy",
  "egg",
  "shellfish"
]);
export type Allergen = z.infer<typeof AllergenSchema>;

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
  city: CitySchema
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
