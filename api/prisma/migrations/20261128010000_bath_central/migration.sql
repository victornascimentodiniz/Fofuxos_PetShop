-- Central de Banho e Tosa. Dados antigos não são alterados.
CREATE TYPE "BathVisitStatus" AS ENUM ('WAITING','IN_PROGRESS','READY','DELIVERED','CANCELLED');
CREATE TABLE "bath_bays" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "number" INTEGER NOT NULL,
  "name" VARCHAR(80),
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bath_bays_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bath_bays_number_key" UNIQUE ("number"),
  CONSTRAINT "bath_bays_number_check" CHECK ("number" BETWEEN 1 AND 999)
);
CREATE TABLE "bath_visits" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "pet_id" UUID NOT NULL,
  "bay_id" UUID,
  "status" "BathVisitStatus" NOT NULL DEFAULT 'WAITING',
  "bath" BOOLEAN NOT NULL DEFAULT true,
  "grooming" BOOLEAN NOT NULL DEFAULT false,
  "nails" BOOLEAN NOT NULL DEFAULT false,
  "perfume" BOOLEAN NOT NULL DEFAULT false,
  "ears" BOOLEAN NOT NULL DEFAULT false,
  "hydration" BOOLEAN NOT NULL DEFAULT false,
  "notes" TEXT,
  "created_by_id" UUID NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "started_at" TIMESTAMP(3),
  "ready_at" TIMESTAMP(3),
  "delivered_at" TIMESTAMP(3),
  "cancelled_at" TIMESTAMP(3),
  CONSTRAINT "bath_visits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bath_visits_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "bath_visits_bay_id_fkey" FOREIGN KEY ("bay_id") REFERENCES "bath_bays"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "bath_visits_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "bath_visits_one_active_per_bay" ON "bath_visits"("bay_id") WHERE "bay_id" IS NOT NULL AND "status" IN ('WAITING','IN_PROGRESS','READY');
CREATE INDEX "bath_visits_status_created_at_idx" ON "bath_visits"("status","created_at");
CREATE INDEX "bath_visits_pet_id_created_at_idx" ON "bath_visits"("pet_id","created_at");
CREATE TABLE "bath_consumptions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "request_key" UUID NOT NULL,
  "visit_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "quantity_ml" DECIMAL(14,3) NOT NULL,
  "stock_quantity" DECIMAL(14,3) NOT NULL,
  "unit_cost" DECIMAL(14,4) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bath_consumptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bath_consumptions_request_key_key" UNIQUE ("request_key"),
  CONSTRAINT "bath_consumptions_quantity_check" CHECK ("quantity_ml" > 0 AND "stock_quantity" > 0),
  CONSTRAINT "bath_consumptions_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "bath_visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "bath_consumptions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "bath_consumptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "bath_consumptions_created_at_idx" ON "bath_consumptions"("created_at");
CREATE INDEX "bath_consumptions_visit_id_idx" ON "bath_consumptions"("visit_id");
