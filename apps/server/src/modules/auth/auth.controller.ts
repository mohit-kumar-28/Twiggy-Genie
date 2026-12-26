import type { PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import type { LoginRequest, RegisterRequest } from "@twiggy-genie/shared";
import { SESSION_COOKIE_NAME } from "../../middleware/authenticate.js";
import {
  getAuthenticatedUser,
  getSessionTtlSeconds,
  loginUser,
  registerUser,
  revokeAllUserSessions,
  revokeSessionById
} from "./auth.service.js";

function getSessionCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  const rawSameSite = (process.env.COOKIE_SAME_SITE ?? (isProd ? "none" : "lax")).toLowerCase();
  const sameSite: "lax" | "strict" | "none" =
    rawSameSite === "none" || rawSameSite === "strict" ? rawSameSite : "lax";
  const secure = process.env.COOKIE_SECURE === "true" || isProd || sameSite === "none";

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: "/"
  };
}

function setSessionCookie(res: Response, rawToken: string): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    ...getSessionCookieOptions(),
    maxAge: getSessionTtlSeconds() * 1000
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieOptions());
}

export function createAuthController(prisma: PrismaClient) {
  return {
    register: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const result = await registerUser(prisma, req.body as RegisterRequest);
        setSessionCookie(res, result.rawSessionToken);
        res.status(201).json({ success: true, data: result.data });
      } catch (err) {
        next(err);
      }
    },

    login: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const previousCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
        const result = await loginUser(prisma, req.body as LoginRequest, previousCookie);
        setSessionCookie(res, result.rawSessionToken);
        res.status(200).json({ success: true, data: result.data });
      } catch (err) {
        next(err);
      }
    },

    me: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const data = await getAuthenticatedUser(prisma, req.auth!.userId);
        res.status(200).json({ success: true, data });
      } catch (err) {
        next(err);
      }
    },

    logout: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        if (req.auth?.sessionId) {
          await revokeSessionById(prisma, req.auth.sessionId);
        }
        clearSessionCookie(res);
        res.status(200).json({ success: true, data: { loggedOut: true } });
      } catch (err) {
        next(err);
      }
    },

    logoutAll: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        await revokeAllUserSessions(prisma, req.auth!.userId);
        clearSessionCookie(res);
        res.status(200).json({ success: true, data: { loggedOutAll: true } });
      } catch (err) {
        next(err);
      }
    }
  };
}
