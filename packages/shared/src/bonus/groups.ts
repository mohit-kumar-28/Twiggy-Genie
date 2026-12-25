import { z } from "zod";

export const CreateGroupOrderSchema = z.object({
  name: z.string().trim().min(2).max(80),
  restaurantId: z.string().trim().min(1).max(64),
  deliveryAddressId: z.string().trim().min(1).max(64).optional(),
  groupBudgetRupees: z.number().finite().positive().max(100000).optional(),
  budgetInclusive: z.boolean().optional(),
  maxParticipants: z.number().int().min(2).max(25).optional()
});
export type CreateGroupOrderRequest = z.infer<typeof CreateGroupOrderSchema>;

export const UpdateGroupOrderSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    groupBudgetRupees: z.number().finite().positive().max(100000).nullable().optional(),
    restaurantId: z.string().trim().min(1).max(64).optional(),
    confirmRestaurantChange: z.boolean().optional()
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "Provide at least one field to update."
  });
export type UpdateGroupOrderRequest = z.infer<typeof UpdateGroupOrderSchema>;

export const CreateGroupInviteSchema = z.object({
  maximumUses: z.number().int().min(1).max(50).optional(),
  expiresInMinutes: z.number().int().min(5).max(1440).optional()
});

export const JoinGroupOrderSchema = z.object({
  inviteToken: z.string().trim().min(16).max(256),
  personalBudgetRupees: z.number().finite().positive().max(100000).optional()
});

export const AddGroupCartItemSchema = z.object({
  dishId: z.string().trim().min(1).max(64),
  quantity: z.number().int().min(1).max(20)
});

export const UpdateGroupCartItemSchema = z.object({
  quantity: z.number().int().min(1).max(20)
});

export const PlaceGroupOrderSchema = z.object({
  confirmationId: z.string().trim().min(16).max(256),
  additionalConfirmationId: z.string().trim().min(16).max(256).optional()
});
