-- Phase 12: Preference Memory, Favorites & Collaborative Group Ordering

CREATE TYPE "GroupOrderStatus" AS ENUM ('OPEN', 'LOCKED', 'ORDERED', 'CANCELLED', 'EXPIRED');
CREATE TYPE "GroupMemberRole" AS ENUM ('HOST', 'MEMBER');
CREATE TYPE "GroupMemberStatus" AS ENUM ('ACTIVE', 'LEFT', 'REMOVED');

ALTER TABLE "orders"
  ADD COLUMN "is_group_order" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "order_items"
  ADD COLUMN "group_member_id" TEXT,
  ADD COLUMN "group_member_name" TEXT;

ALTER TABLE "order_confirmations"
  ALTER COLUMN "cart_id" DROP NOT NULL,
  ADD COLUMN "group_order_id" TEXT;

CREATE TABLE "user_preference_settings" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "memory_enabled" BOOLEAN NOT NULL DEFAULT true,
  "personalization_enabled" BOOLEAN NOT NULL DEFAULT true,
  "preferred_language" TEXT NOT NULL DEFAULT 'auto',
  "voice_replies_enabled" BOOLEAN NOT NULL DEFAULT false,
  "voice_preferred_name" TEXT,
  "voice_speech_rate" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  "contextual_suggestions_enabled" BOOLEAN NOT NULL DEFAULT true,
  "weather_suggestions_enabled" BOOLEAN NOT NULL DEFAULT true,
  "memory_reset_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "user_preference_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_preference_settings_user_id_key" ON "user_preference_settings"("user_id");
ALTER TABLE "user_preference_settings"
  ADD CONSTRAINT "user_preference_settings_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "favorite_dishes" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "dish_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "favorite_dishes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "favorite_dishes_user_id_dish_id_key" ON "favorite_dishes"("user_id", "dish_id");
CREATE INDEX "favorite_dishes_user_id_idx" ON "favorite_dishes"("user_id");
ALTER TABLE "favorite_dishes"
  ADD CONSTRAINT "favorite_dishes_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "favorite_dishes"
  ADD CONSTRAINT "favorite_dishes_dish_id_fkey"
  FOREIGN KEY ("dish_id") REFERENCES "dishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "favorite_restaurants" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "restaurant_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "favorite_restaurants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "favorite_restaurants_user_id_restaurant_id_key" ON "favorite_restaurants"("user_id", "restaurant_id");
CREATE INDEX "favorite_restaurants_user_id_idx" ON "favorite_restaurants"("user_id");
ALTER TABLE "favorite_restaurants"
  ADD CONSTRAINT "favorite_restaurants_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "favorite_restaurants"
  ADD CONSTRAINT "favorite_restaurants_restaurant_id_fkey"
  FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "group_orders" (
  "id" TEXT NOT NULL,
  "host_user_id" TEXT NOT NULL,
  "restaurant_id" TEXT NOT NULL,
  "delivery_address_id" TEXT,
  "name" TEXT NOT NULL,
  "status" "GroupOrderStatus" NOT NULL DEFAULT 'OPEN',
  "version" INTEGER NOT NULL DEFAULT 1,
  "group_budget_paise" INTEGER,
  "budget_inclusive" BOOLEAN NOT NULL DEFAULT true,
  "max_participants" INTEGER NOT NULL DEFAULT 10,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "locked_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "final_order_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "group_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "group_orders_budget_nonneg" CHECK ("group_budget_paise" IS NULL OR "group_budget_paise" >= 0),
  CONSTRAINT "group_orders_max_participants_valid" CHECK ("max_participants" >= 2 AND "max_participants" <= 25)
);

CREATE UNIQUE INDEX "group_orders_final_order_id_key" ON "group_orders"("final_order_id");
CREATE INDEX "group_orders_host_user_id_idx" ON "group_orders"("host_user_id");
CREATE INDEX "group_orders_status_idx" ON "group_orders"("status");
CREATE INDEX "group_orders_expires_at_idx" ON "group_orders"("expires_at");

ALTER TABLE "group_orders"
  ADD CONSTRAINT "group_orders_host_user_id_fkey"
  FOREIGN KEY ("host_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "group_orders"
  ADD CONSTRAINT "group_orders_restaurant_id_fkey"
  FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "group_orders"
  ADD CONSTRAINT "group_orders_delivery_address_id_fkey"
  FOREIGN KEY ("delivery_address_id") REFERENCES "addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "group_orders"
  ADD CONSTRAINT "group_orders_final_order_id_fkey"
  FOREIGN KEY ("final_order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "order_confirmations"
  ADD CONSTRAINT "order_confirmations_group_order_id_fkey"
  FOREIGN KEY ("group_order_id") REFERENCES "group_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "group_members" (
  "id" TEXT NOT NULL,
  "group_order_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "role" "GroupMemberRole" NOT NULL DEFAULT 'MEMBER',
  "status" "GroupMemberStatus" NOT NULL DEFAULT 'ACTIVE',
  "personal_budget_paise" INTEGER,
  "ready_at" TIMESTAMP(3),
  "joined_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "left_at" TIMESTAMP(3),
  CONSTRAINT "group_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "group_members_budget_nonneg" CHECK ("personal_budget_paise" IS NULL OR "personal_budget_paise" >= 0)
);

CREATE UNIQUE INDEX "group_members_group_order_id_user_id_key" ON "group_members"("group_order_id", "user_id");
CREATE INDEX "group_members_user_id_idx" ON "group_members"("user_id");
ALTER TABLE "group_members"
  ADD CONSTRAINT "group_members_group_order_id_fkey"
  FOREIGN KEY ("group_order_id") REFERENCES "group_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_members"
  ADD CONSTRAINT "group_members_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "group_invites" (
  "id" TEXT NOT NULL,
  "group_order_id" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "maximum_uses" INTEGER,
  "used_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "group_invites_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "group_invites_token_hash_key" ON "group_invites"("token_hash");
CREATE INDEX "group_invites_group_order_id_idx" ON "group_invites"("group_order_id");
CREATE INDEX "group_invites_expires_at_idx" ON "group_invites"("expires_at");
ALTER TABLE "group_invites"
  ADD CONSTRAINT "group_invites_group_order_id_fkey"
  FOREIGN KEY ("group_order_id") REFERENCES "group_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "group_cart_items" (
  "id" TEXT NOT NULL,
  "group_order_id" TEXT NOT NULL,
  "member_id" TEXT NOT NULL,
  "dish_id" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "group_cart_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "group_cart_items_qty_positive" CHECK ("quantity" > 0 AND "quantity" <= 20)
);

CREATE UNIQUE INDEX "group_cart_items_group_order_id_member_id_dish_id_key" ON "group_cart_items"("group_order_id", "member_id", "dish_id");
CREATE INDEX "group_cart_items_group_order_id_idx" ON "group_cart_items"("group_order_id");
ALTER TABLE "group_cart_items"
  ADD CONSTRAINT "group_cart_items_group_order_id_fkey"
  FOREIGN KEY ("group_order_id") REFERENCES "group_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_cart_items"
  ADD CONSTRAINT "group_cart_items_member_id_fkey"
  FOREIGN KEY ("member_id") REFERENCES "group_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_cart_items"
  ADD CONSTRAINT "group_cart_items_dish_id_fkey"
  FOREIGN KEY ("dish_id") REFERENCES "dishes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "group_activities" (
  "id" TEXT NOT NULL,
  "group_order_id" TEXT NOT NULL,
  "member_id" TEXT,
  "event_type" TEXT NOT NULL,
  "event_sequence" INTEGER NOT NULL,
  "safe_metadata" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "group_activities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "group_activities_group_order_id_event_sequence_key" ON "group_activities"("group_order_id", "event_sequence");
CREATE INDEX "group_activities_group_order_id_idx" ON "group_activities"("group_order_id");
ALTER TABLE "group_activities"
  ADD CONSTRAINT "group_activities_group_order_id_fkey"
  FOREIGN KEY ("group_order_id") REFERENCES "group_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "group_activities"
  ADD CONSTRAINT "group_activities_member_id_fkey"
  FOREIGN KEY ("member_id") REFERENCES "group_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;
