-- AlterTable
ALTER TABLE "carts" ADD COLUMN     "address_id" TEXT,
ADD COLUMN     "request_allergens" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "request_budget_inclusive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "request_budget_paise" INTEGER,
ADD COLUMN     "request_diet" "Diet",
ADD COLUMN     "request_max_eta_minutes" INTEGER;

-- Foreign key to addresses (SET NULL on address deletion)
ALTER TABLE "carts" ADD CONSTRAINT "carts_address_id_fkey" FOREIGN KEY ("address_id") REFERENCES "addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECK constraints for persisted cart restrictions
ALTER TABLE "carts" ADD CONSTRAINT "carts_request_budget_nonneg_chk" CHECK ("request_budget_paise" IS NULL OR "request_budget_paise" >= 0);
ALTER TABLE "carts" ADD CONSTRAINT "carts_request_eta_pos_chk" CHECK ("request_max_eta_minutes" IS NULL OR "request_max_eta_minutes" > 0);
