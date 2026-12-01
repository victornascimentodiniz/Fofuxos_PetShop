-- Etapa 20.15: conserva tarifas anteriores como CANINAS e congela o preco atual.
ALTER TABLE "bath_service_rates" ADD COLUMN "species" VARCHAR(12) NOT NULL DEFAULT 'DOG';
ALTER TABLE "bath_service_rates" ADD COLUMN "unit_price" DECIMAL(14,2);
UPDATE "bath_service_rates" AS r
  SET "unit_price" = p."sale_price"
  FROM "products" AS p WHERE p."id" = r."product_id";
ALTER TABLE "bath_service_rates" ALTER COLUMN "unit_price" SET NOT NULL;
ALTER TABLE "bath_service_rates" ADD CONSTRAINT "bath_service_rates_unit_price_check" CHECK ("unit_price" > 0);
ALTER TABLE "bath_service_rates" ADD CONSTRAINT "bath_service_rates_species_check" CHECK ("species" IN ('DOG','CAT'));
ALTER TABLE "bath_service_rates" DROP CONSTRAINT "bath_service_rates_service_key_size_key";
CREATE UNIQUE INDEX "bath_service_rates_service_key_species_size_key"
  ON "bath_service_rates"("service_key", "species", "size");
