import type { Prisma } from "@prisma/client";
import { HIGH_VALUE_ORDER_THRESHOLD_PAISE_DEFAULT } from "@twiggy-genie/shared";

const DEFAULT_CONFIRMATION_TTL_SECONDS = 300;
const DEFAULT_HIGH_VALUE_CHALLENGE_TTL_SECONDS = 120;

export function getOrderConfirmationTtlSeconds(): number {
  const parsed = Number(
    process.env.ORDER_CONFIRMATION_TTL_SECONDS ?? DEFAULT_CONFIRMATION_TTL_SECONDS
  );
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_CONFIRMATION_TTL_SECONDS;
}

export function getHighValueChallengeTtlSeconds(): number {
  const parsed = Number(
    process.env.HIGH_VALUE_CONFIRMATION_TTL_SECONDS ?? DEFAULT_HIGH_VALUE_CHALLENGE_TTL_SECONDS
  );
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_HIGH_VALUE_CHALLENGE_TTL_SECONDS;
}

/**
 * Enforces the ₹2,000 (200,000 paise) high-value confirmation threshold.
 * Configuration cannot weaken (increase) the official ₹2,000 threshold.
 */
export function getHighValueThresholdPaise(): number {
  const parsed = Number(
    process.env.HIGH_VALUE_ORDER_THRESHOLD_PAISE ?? HIGH_VALUE_ORDER_THRESHOLD_PAISE_DEFAULT
  );
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return HIGH_VALUE_ORDER_THRESHOLD_PAISE_DEFAULT;
  }
  return Math.min(Math.trunc(parsed), HIGH_VALUE_ORDER_THRESHOLD_PAISE_DEFAULT);
}

/**
 * Marks all unconsumed, non-invalidated confirmations for a user as invalidated.
 */
export async function invalidatePendingConfirmations(
  tx: Prisma.TransactionClient,
  userId: string,
  reason: string,
  now: Date = new Date()
): Promise<void> {
  await tx.orderConfirmation.updateMany({
    where: {
      userId,
      consumedAt: null,
      invalidatedAt: null
    },
    data: {
      invalidatedAt: now,
      invalidationReason: reason
    }
  });
}
