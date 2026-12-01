-- Aditivo sem remoção de dados existentes.
CREATE TABLE "bath_service_rates" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "service_key" VARCHAR(30) NOT NULL,
  "size" VARCHAR(12) NOT NULL,
  "product_id" UUID NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bath_service_rates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bath_service_rates_service_key_size_key" UNIQUE ("service_key","size"),
  CONSTRAINT "bath_service_rates_service_key_check" CHECK ("service_key" IN ('bath','grooming','nails','perfume','ears','hydration')),
  CONSTRAINT "bath_service_rates_size_check" CHECK ("size" IN ('SMALL','MEDIUM','LARGE','GIANT')),
  CONSTRAINT "bath_service_rates_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "bath_service_rates_product_id_idx" ON "bath_service_rates"("product_id");
CREATE TABLE "bath_visit_lines" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "visit_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "name" VARCHAR(150) NOT NULL,
  "service_key" VARCHAR(30) NOT NULL,
  "unit_price" DECIMAL(14,2) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bath_visit_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bath_visit_lines_visit_id_service_key_key" UNIQUE ("visit_id","service_key"),
  CONSTRAINT "bath_visit_lines_price_check" CHECK ("unit_price" > 0),
  CONSTRAINT "bath_visit_lines_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "bath_visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "bath_visit_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "bath_visit_lines_product_id_idx" ON "bath_visit_lines"("product_id");
ALTER TABLE "bath_visits" ADD COLUMN "sale_id" UUID;
CREATE UNIQUE INDEX "bath_visits_sale_id_key" ON "bath_visits"("sale_id");
ALTER TABLE "bath_visits" ADD CONSTRAINT "bath_visits_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
