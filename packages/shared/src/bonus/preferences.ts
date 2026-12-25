import { z } from "zod";

export const SupportedLanguageSchema = z.enum(["auto", "en", "hinglish", "hi"]);
export type SupportedLanguage = z.infer<typeof SupportedLanguageSchema>;

export const UpdatePreferenceSettingsSchema = z
  .object({
    memoryEnabled: z.boolean().optional(),
    personalizationEnabled: z.boolean().optional(),
    preferredLanguage: SupportedLanguageSchema.optional(),
    voiceRepliesEnabled: z.boolean().optional(),
    voicePreferredName: z.string().trim().max(120).nullable().optional(),
    voiceSpeechRate: z.number().finite().min(0.6).max(1.8).optional(),
    contextualSuggestionsEnabled: z.boolean().optional(),
    weatherSuggestionsEnabled: z.boolean().optional()
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "Provide at least one preference setting to update."
  });
export type UpdatePreferenceSettingsRequest = z.infer<typeof UpdatePreferenceSettingsSchema>;

export const AddFavoriteDishSchema = z.object({
  dishId: z.string().trim().min(1).max(64)
});

export const AddFavoriteRestaurantSchema = z.object({
  restaurantId: z.string().trim().min(1).max(64)
});

export const ResetMemorySchema = z.object({
  confirm: z.literal(true)
});

export const PrepareReorderSchema = z.object({
  orderId: z.string().trim().min(1).max(64).optional(),
  restaurantId: z.string().trim().min(1).max(64).optional(),
  replaceCart: z.boolean().optional()
});
export type PrepareReorderRequest = z.infer<typeof PrepareReorderSchema>;
