-- Amplia exclusivamente a restrição de tipos da tabela de tarifas.
-- Os seis identificadores anteriores permanecem válidos.
-- Chaves personalizadas são derivadas do UUID integral do produto,
-- em base64url sem padding, com 29 caracteres (dentro de VARCHAR(30)).
ALTER TABLE "bath_service_rates"
  DROP CONSTRAINT IF EXISTS "bath_service_rates_service_key_check",
  ADD CONSTRAINT "bath_service_rates_service_key_check"
    CHECK (
      "service_key" IN ('bath', 'grooming', 'nails', 'perfume', 'ears', 'hydration')
      OR "service_key" = ('custom_' || translate(encode(uuid_send("product_id"), 'base64'), '+/=', '-_'))
    );
