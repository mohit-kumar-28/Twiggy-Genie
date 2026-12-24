-- AlterTable
ALTER TABLE "order_status_history" ADD COLUMN     "event_sequence" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "previous_status" "OrderStatus",
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'CHECKOUT';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "accepted_at" TIMESTAMP(3),
ADD COLUMN     "cancellation_reason" TEXT,
ADD COLUMN     "cancelled_by" TEXT,
ADD COLUMN     "estimated_delivery_at" TIMESTAMP(3),
ADD COLUMN     "next_transition_at" TIMESTAMP(3),
ADD COLUMN     "out_for_delivery_at" TIMESTAMP(3),
ADD COLUMN     "preparing_at" TIMESTAMP(3),
ADD COLUMN     "simulated_delivery_at" TIMESTAMP(3),
ADD COLUMN     "simulator_started_at" TIMESTAMP(3),
ADD COLUMN     "status_version" INTEGER NOT NULL DEFAULT 1;

-- Safe initialization for existing Phase 6 PLACED orders
UPDATE "orders"
SET
  "estimated_delivery_at" = "placed_at" + ("estimated_delivery_minutes" * INTERVAL '1 minute'),
  "simulated_delivery_at" = "placed_at" + INTERVAL '150 seconds',
  "simulator_started_at" = "placed_at",
  "next_transition_at" = "placed_at" + INTERVAL '15 seconds'
WHERE "status" = 'PLACED' AND "next_transition_at" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "order_status_history_order_id_event_sequence_key" ON "order_status_history"("order_id", "event_sequence");

-- CreateIndex
CREATE INDEX "orders_status_next_transition_at_idx" ON "orders"("status", "next_transition_at");
