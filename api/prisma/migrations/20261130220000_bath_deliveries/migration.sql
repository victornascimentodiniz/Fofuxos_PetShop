-- Entregas, cobrança e ocupação de baias independentes.
CREATE TYPE "BathDeliveryStatus" AS ENUM ('PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED');
CREATE TABLE "bath_delivery_orders" (
 "id" UUID NOT NULL, "visit_id" UUID NOT NULL, "status" "BathDeliveryStatus" NOT NULL DEFAULT 'PREPARING',
 "driver_name" VARCHAR(120) NOT NULL, "address" VARCHAR(300) NOT NULL, "notes" TEXT,
 "created_by_id" UUID NOT NULL, "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "dispatched_at" TIMESTAMP(3), "delivered_at" TIMESTAMP(3),
 "delivered_by_name" VARCHAR(120), "delivery_notes" VARCHAR(500), "sale_id" UUID,
 CONSTRAINT "bath_delivery_orders_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "bath_delivery_items" (
 "id" UUID NOT NULL, "order_id" UUID NOT NULL, "product_id" UUID NOT NULL,
 "name" VARCHAR(150) NOT NULL, "quantity" DECIMAL(14,3) NOT NULL,
 "unit_price" DECIMAL(14,2) NOT NULL,
 CONSTRAINT "bath_delivery_items_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "bath_delivery_orders_visit_id_key" ON "bath_delivery_orders"("visit_id");
CREATE UNIQUE INDEX "bath_delivery_orders_sale_id_key" ON "bath_delivery_orders"("sale_id");
CREATE INDEX "bath_delivery_orders_status_created_at_idx" ON "bath_delivery_orders"("status","created_at");
CREATE UNIQUE INDEX "bath_delivery_items_order_id_product_id_key" ON "bath_delivery_items"("order_id","product_id");
ALTER TABLE "bath_delivery_orders" ADD CONSTRAINT "bath_delivery_orders_visit_id_fkey" FOREIGN KEY ("visit_id") REFERENCES "bath_visits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bath_delivery_orders" ADD CONSTRAINT "bath_delivery_orders_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bath_delivery_items" ADD CONSTRAINT "bath_delivery_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "bath_delivery_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "bath_delivery_items" ADD CONSTRAINT "bath_delivery_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
