-- Preserva saldos e unidades históricas. Apenas amplia precisão monetária.
ALTER TABLE "products" ALTER COLUMN "cost_price" TYPE DECIMAL(20,10);
ALTER TABLE "stock_movements" ALTER COLUMN "unit_cost" TYPE DECIMAL(20,10);
ALTER TABLE "purchase_items" ALTER COLUMN "unit_cost" TYPE DECIMAL(20,10),
  ADD COLUMN "package_volume_ml" DECIMAL(14,3),
  ADD COLUMN "package_unit_cost" DECIMAL(14,4);
ALTER TABLE "purchase_receipt_items" ALTER COLUMN "unit_cost" TYPE DECIMAL(20,10);
ALTER TABLE "bath_consumptions" ALTER COLUMN "unit_cost" TYPE DECIMAL(20,10);
ALTER TABLE "supply_counts" ALTER COLUMN "unit_cost" TYPE DECIMAL(20,10);
