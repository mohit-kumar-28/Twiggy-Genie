import type { PrismaClient } from "@prisma/client";
import {
  paiseToRupees,
  rupeesToPaise,
  type AuthUserResponse,
  type LoginRequest,
  type RegisterRequest
} from "@twiggy-genie/shared";
import { hashToken } from "../../security/tokenHash.js";
import { ConflictError, UnauthorizedError } from "../../utils/errors.js";
import { hashPassword, verifyPassword } from "../../utils/password.js";
import { generateOpaqueToken } from "../../utils/tokenGenerator.js";

const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function getSessionTtlSeconds(): number {
  const parsed = Number(process.env.SESSION_TTL ?? DEFAULT_SESSION_TTL_SECONDS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SESSION_TTL_SECONDS;
}

export function formatAuthResponse(user: {
  id: string;
  name: string;
  email: string | null;
  isEvalUser: boolean;
  profile: {
    city: string;
    diet: "veg" | "nonveg" | "jain" | "eggetarian";
    allergens: string[];
    defaultBudgetPaise: number | null;
  } | null;
}): AuthUserResponse {
  if (!user.profile) {
    throw new Error("Authenticated user is missing a profile.");
  }
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      isEvalUser: user.isEvalUser
    },
    profile: {
      city: user.profile.city as AuthUserResponse["profile"]["city"],
      diet: user.profile.diet,
      allergens: user.profile.allergens as AuthUserResponse["profile"]["allergens"],
      budget:
        user.profile.defaultBudgetPaise !== null
          ? paiseToRupees(user.profile.defaultBudgetPaise)
          : null
    }
  };
}

export async function registerUser(
  prisma: PrismaClient,
  input: RegisterRequest
): Promise<{ data: AuthUserResponse; rawSessionToken: string }> {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new ConflictError("An account with this email already exists.", "EMAIL_EXISTS");
  }

  const passwordHash = await hashPassword(input.password);
  const rawSessionToken = generateOpaqueToken(32);
  const sessionDigest = hashToken(rawSessionToken);
  const expiresAt = new Date(Date.now() + getSessionTtlSeconds() * 1000);
  const budgetPaise = input.budget != null ? rupeesToPaise(input.budget) : null;

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        isEvalUser: false,
        profile: {
          create: {
            city: input.city,
            diet: input.diet,
            allergens: input.allergens,
            defaultBudgetPaise: budgetPaise
          }
        },
        sessions: {
          create: {
            tokenHash: sessionDigest,
            expiresAt
          }
        }
      },
      include: { profile: true }
    });
    return user;
  });

  return {
    data: formatAuthResponse(created),
    rawSessionToken
  };
}

export async function loginUser(
  prisma: PrismaClient,
  input: LoginRequest,
  previousSessionToken?: string
): Promise<{ data: AuthUserResponse; rawSessionToken: string }> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { profile: true }
  });

  if (!user || user.isEvalUser || !user.passwordHash) {
    throw new UnauthorizedError("Invalid email or password.", "INVALID_CREDENTIALS");
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    throw new UnauthorizedError("Invalid email or password.", "INVALID_CREDENTIALS");
  }

  const rawSessionToken = generateOpaqueToken(32);
  const sessionDigest = hashToken(rawSessionToken);
  const expiresAt = new Date(Date.now() + getSessionTtlSeconds() * 1000);

  await prisma.$transaction(async (tx) => {
    if (previousSessionToken) {
      await tx.session.updateMany({
        where: { tokenHash: hashToken(previousSessionToken), revokedAt: null },
        data: { revokedAt: new Date() }
      });
    }
    await tx.session.create({
      data: {
        userId: user.id,
        tokenHash: sessionDigest,
        expiresAt
      }
    });
  });

  return {
    data: formatAuthResponse(user),
    rawSessionToken
  };
}

export async function getAuthenticatedUser(
  prisma: PrismaClient,
  userId: string
): Promise<AuthUserResponse> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true }
  });
  if (!user) {
    throw new UnauthorizedError("User not found.");
  }
  return formatAuthResponse(user);
}

export async function revokeSessionById(
  prisma: PrismaClient,
  sessionId: string
): Promise<void> {
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

export async function revokeAllUserSessions(
  prisma: PrismaClient,
  userId: string
): Promise<void> {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
}
