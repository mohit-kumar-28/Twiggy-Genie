import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import type { EvalTokenRequest } from "@twiggy-genie/shared";
import { EvalTokenResponseSchema } from "@twiggy-genie/shared";
import { issueEvalToken } from "./eval.service.js";

export function createEvalController(prisma: PrismaClient) {
  return {
    issueToken: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await issueEvalToken(prisma, req.body as EvalTokenRequest);
        const payload = EvalTokenResponseSchema.parse(result);
        // Exact required response contract: { "token": "..." } with HTTP 200
        res.status(200).json(payload);
      } catch (err) {
        next(err);
      }
    }
  };
}
