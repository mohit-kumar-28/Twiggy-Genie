import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import type { CreateApiTokenRequest } from "@twiggy-genie/shared";
import { createMcpToken, listMcpTokens, revokeMcpToken } from "./token.service.js";

export function createTokenController(prisma: PrismaClient) {
  return {
    create: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await createMcpToken(
          prisma,
          req.auth!.userId,
          req.body as CreateApiTokenRequest
        );
        res.status(201).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    list: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const tokens = await listMcpTokens(prisma, req.auth!.userId);
        res.status(200).json({ success: true, data: { tokens } });
      } catch (err) {
        next(err);
      }
    },

    revoke: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        await revokeMcpToken(prisma, req.auth!.userId, String(req.params.id));
        res.status(200).json({ success: true, data: { revoked: true } });
      } catch (err) {
        next(err);
      }
    }
  };
}
