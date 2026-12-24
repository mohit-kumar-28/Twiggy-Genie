-- AlterTable
ALTER TABLE "order_confirmations" ADD COLUMN     "additional_challenge_expires_at" TIMESTAMP(3),
ADD COLUMN     "additional_challenge_hash" TEXT,
ADD COLUMN     "constraints_snapshot" JSONB,
ADD COLUMN     "estimated_delivery_minutes" INTEGER,
ADD COLUMN     "invalidated_at" TIMESTAMP(3),
ADD COLUMN     "invalidation_reason" TEXT,
ADD COLUMN     "pricing_snapshot" JSONB,
ADD COLUMN     "restaurant_id" TEXT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "discount_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "packaging_fee_paise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "restaurant_snapshot" JSONB,
ADD COLUMN     "tax_paise" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "order_confirmations_additional_challenge_hash_key" ON "order_confirmations"("additional_challenge_hash");

-- CHECK constraints for Order monetary fields
ALTER TABLE "orders" ADD CONSTRAINT "orders_packaging_fee_nonneg_chk" CHECK ("packaging_fee_paise" >= 0);
ALTER TABLE "orders" ADD CONSTRAINT "orders_tax_nonneg_chk" CHECK ("tax_paise" >= 0);
ALTER TABLE "orders" ADD CONSTRAINT "orders_discount_nonneg_chk" CHECK ("discount_paise" >= 0);
