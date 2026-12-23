import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import type { ProfileUpdateRequest } from "@twiggy-genie/shared";
import { getUserProfile, updateUserProfile } from "./profile.service.js";

export function createProfileController(prisma: PrismaClient) {
  return {
    get: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const data = await getUserProfile(prisma, req.auth!.userId);
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    },

    update: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const data = await updateUserProfile(
          prisma,
          req.auth!.userId,
          req.body as ProfileUpdateRequest
        );
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    }
  };
}
