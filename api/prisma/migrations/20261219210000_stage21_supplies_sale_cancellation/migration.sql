-- ETAPA 21: alteração não destrutiva. Executar via prisma migrate deploy após backup.
CREATE TYPE "ProductUsageType" AS ENUM ('RETAIL','INTERNAL');
ALTER TABLE "products" ADD COLUMN "usage_type" "ProductUsageType" NOT NULL DEFAULT 'RETAIL';
ALTER TABLE "products" ADD COLUMN "package_volume_ml" DECIMAL(14,3);

ALTER TABLE "sales" ADD COLUMN "cancelled_at" TIMESTAMP(3);
ALTER TABLE "sales" ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "sales" ADD COLUMN "cancellation_approved_by_id" UUID;
ALTER TABLE "sales" ADD COLUMN "cancellation_reason" VARCHAR(500);
ALTER TABLE "sales" ADD COLUMN "refund_reference" VARCHAR(250);
ALTER TABLE "sales" ADD CONSTRAINT "sales_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sales" ADD CONSTRAINT "sales_cancellation_approved_by_id_fkey" FOREIGN KEY ("cancellation_approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "bath_consumptions" ADD COLUMN "source" VARCHAR(20) NOT NULL DEFAULT 'MANUAL';

CREATE TABLE "supply_consumption_rules" (
 "id" UUID NOT NULL,
 "product_id" UUID NOT NULL,
 "species" VARCHAR(12) NOT NULL,
 "size" VARCHAR(12) NOT NULL,
 "quantity_ml" DECIMAL(14,3) NOT NULL,
 "active" BOOLEAN NOT NULL DEFAULT true,
 "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updated_at" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "supply_consumption_rules_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "supply_consumption_rules_product_id_species_size_key" ON "supply_consumption_rules"("product_id","species","size");
CREATE INDEX "supply_consumption_rules_active_idx" ON "supply_consumption_rules"("active");
ALTER TABLE "supply_consumption_rules" ADD CONSTRAINT "supply_consumption_rules_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "supply_counts" (
 "id" UUID NOT NULL,
 "product_id" UUID NOT NULL,
 "user_id" UUID NOT NULL,
 "expected_ml" DECIMAL(14,3) NOT NULL,
 "counted_ml" DECIMAL(14,3) NOT NULL,
 "difference_ml" DECIMAL(14,3) NOT NULL,
 "unit_cost" DECIMAL(14,4) NOT NULL,
 "reason" VARCHAR(200) NOT NULL,
 "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "supply_counts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "supply_counts_product_id_created_at_idx" ON "supply_counts"("product_id","created_at");
ALTER TABLE "supply_counts" ADD CONSTRAINT "supply_counts_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supply_counts" ADD CONSTRAINT "supply_counts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "bath_visits" ADD COLUMN "size_at_service" VARCHAR(12);
