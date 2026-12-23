import type { PrismaClient } from "@prisma/client";
import { rupeesToPaise, type EvalTokenRequest } from "@twiggy-genie/shared";
import { hashToken } from "../../security/tokenHash.js";
import { generateOpaqueToken } from "../../utils/tokenGenerator.js";

const DEFAULT_EVAL_TOKEN_TTL_SECONDS = 60 * 60 * 24; // 24 hours

function getEvalTokenTtlSeconds(): number {
  const parsed = Number(process.env.EVAL_TOKEN_TTL ?? DEFAULT_EVAL_TOKEN_TTL_SECONDS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_EVAL_TOKEN_TTL_SECONDS;
}

/**
 * Creates a fresh, isolated evaluation user, profile, and EVAL bearer token.
 * Every call creates a new independent user and returns the raw token once.
 */
export async function issueEvalToken(
  prisma: PrismaClient,
  input: EvalTokenRequest
): Promise<{ token: string }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + getEvalTokenTtlSeconds() * 1000);
  const budgetPaise = input.budget != null ? rupeesToPaise(input.budget) : null;

  await prisma.$transaction(async (tx) => {
    await tx.user.create({
      data: {
        name: "Evaluation User",
        isEvalUser: true,
        profile: {
          create: {
            diet: input.diet,
            allergens: input.allergens,
            city: input.city,
            defaultBudgetPaise: budgetPaise
          }
        },
        apiTokens: {
          create: {
            type: "EVAL",
            name: "Eval Session",
            tokenHash,
            expiresAt
          }
        }
      }
    });
  });

  return { token: rawToken };
}
