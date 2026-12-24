import type { PrismaClient } from "@prisma/client";
import {
  rupeesToPaise,
  type AuthUserResponse,
  type ProfileUpdateRequest
} from "@twiggy-genie/shared";
import { NotFoundError } from "../../utils/errors.js";
import { formatAuthResponse } from "../auth/auth.service.js";

export async function getUserProfile(
  prisma: PrismaClient,
  userId: string
): Promise<AuthUserResponse> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true }
  });
  if (!user || !user.profile) {
    throw new NotFoundError("User profile not found.");
  }
  return formatAuthResponse(user);
}

export async function updateUserProfile(
  prisma: PrismaClient,
  userId: string,
  input: ProfileUpdateRequest
): Promise<AuthUserResponse> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { id: userId },
      include: { profile: true }
    });
    if (!existing || !existing.profile) {
      throw new NotFoundError("User profile not found.");
    }

    if (input.name !== undefined) {
      await tx.user.update({
        where: { id: userId },
        data: { name: input.name }
      });
    }

    const profileData: {
      city?: string;
      diet?: "veg" | "nonveg" | "jain" | "eggetarian";
      allergens?: string[];
      defaultBudgetPaise?: number | null;
    } = {};

    if (input.city !== undefined) profileData.city = input.city;
    if (input.diet !== undefined) profileData.diet = input.diet;
    if (input.allergens !== undefined) profileData.allergens = input.allergens;
    if (input.budget !== undefined) {
      profileData.defaultBudgetPaise =
        input.budget === null ? null : rupeesToPaise(input.budget);
    }

    if (Object.keys(profileData).length > 0) {
      await tx.userProfile.update({
        where: { userId },
        data: profileData
      });

      // Invalidate any pending unconsumed confirmations when safety/budget/city preferences change.
      await tx.orderConfirmation.updateMany({
        where: {
          userId,
          consumedAt: null,
          invalidatedAt: null
        },
        data: {
          invalidatedAt: new Date(),
          invalidationReason: "PROFILE_UPDATED"
        }
      });
    }

    return tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: { profile: true }
    });
  });

  return formatAuthResponse(updated);
}
