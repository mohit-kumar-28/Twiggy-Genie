import type { ApiTokenType, PrismaClient } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import { hashToken } from "../security/tokenHash.js";
import { ForbiddenError, UnauthorizedError } from "../utils/errors.js";

export const SESSION_COOKIE_NAME = "tg_session";

export interface AuthContext {
  userId: string;
  authMethod: "session" | "bearer";
  isEvalUser: boolean;
  sessionId?: string;
  tokenId?: string;
  tokenType?: ApiTokenType;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const parts = header.split(" ");
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer" || !parts[1].trim()) {
    throw new UnauthorizedError("Invalid Authorization header format.", "INVALID_AUTH_HEADER");
  }
  return parts[1].trim();
}

function extractSessionCookie(req: Request): string | null {
  const raw = req.cookies?.[SESSION_COOKIE_NAME];
  return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : null;
}

/**
 * Resolves either a web session cookie or a Bearer API token into `req.auth`.
 * Rejects conflicting credentials if both are supplied for different users.
 */
export function createAuthenticateMiddleware(prisma: PrismaClient) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const bearerRaw = extractBearerToken(req);
      const sessionRaw = extractSessionCookie(req);

      if (!bearerRaw && !sessionRaw) {
        req.auth = undefined;
        next();
        return;
      }

      const now = new Date();
      let bearerAuth: AuthContext | undefined;
      let sessionAuth: AuthContext | undefined;

      if (bearerRaw) {
        const tokenDigest = hashToken(bearerRaw);
        const tokenRecord = await prisma.apiToken.findUnique({
          where: { tokenHash: tokenDigest },
          include: { user: { select: { id: true, isEvalUser: true } } }
        });

        if (
          !tokenRecord ||
          tokenRecord.revokedAt !== null ||
          tokenRecord.expiresAt <= now
        ) {
          throw new UnauthorizedError("Invalid or expired bearer token.", "INVALID_TOKEN");
        }

        await prisma.apiToken.update({
          where: { id: tokenRecord.id },
          data: { lastUsedAt: now }
        });

        bearerAuth = {
          userId: tokenRecord.user.id,
          authMethod: "bearer",
          isEvalUser: tokenRecord.user.isEvalUser,
          tokenId: tokenRecord.id,
          tokenType: tokenRecord.type
        };
      }

      if (sessionRaw) {
        const sessionDigest = hashToken(sessionRaw);
        const sessionRecord = await prisma.session.findUnique({
          where: { tokenHash: sessionDigest },
          include: { user: { select: { id: true, isEvalUser: true } } }
        });

        if (
          !sessionRecord ||
          sessionRecord.revokedAt !== null ||
          sessionRecord.expiresAt <= now
        ) {
          if (!bearerAuth) {
            throw new UnauthorizedError("Invalid or expired session.", "INVALID_SESSION");
          }
        } else {
          sessionAuth = {
            userId: sessionRecord.user.id,
            authMethod: "session",
            isEvalUser: sessionRecord.user.isEvalUser,
            sessionId: sessionRecord.id
          };
        }
      }

      if (bearerAuth && sessionAuth && bearerAuth.userId !== sessionAuth.userId) {
        throw new UnauthorizedError(
          "Conflicting session and bearer credentials.",
          "CONFLICTING_CREDENTIALS"
        );
      }

      req.auth = bearerAuth ?? sessionAuth;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(new UnauthorizedError("Authentication required."));
    return;
  }
  next();
}

export function requireSession(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(new UnauthorizedError("Authentication required."));
    return;
  }
  if (req.auth.authMethod !== "session") {
    next(new ForbiddenError("This endpoint requires a web session."));
    return;
  }
  next();
}

export function requireBearer(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(new UnauthorizedError("Bearer authentication required."));
    return;
  }
  if (req.auth.authMethod !== "bearer") {
    next(new ForbiddenError("This endpoint requires a bearer token."));
    return;
  }
  next();
}

/**
 * Protects cookie-authenticated state-changing requests against cross-site CSRF.
 * Bearer-authenticated requests are immune to browser cookie CSRF.
 */
export function requireCsrfProtection(allowedOrigins: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
      next();
      return;
    }

    // If authenticating with Authorization: Bearer, cookies are not relied upon.
    if (req.headers.authorization) {
      next();
      return;
    }

    const origin = req.headers.origin;
    if (origin && !allowedOrigins.includes(origin)) {
      next(new ForbiddenError("Cross-origin state-changing request rejected.", "CSRF_FORBIDDEN"));
      return;
    }

    next();
  };
}
