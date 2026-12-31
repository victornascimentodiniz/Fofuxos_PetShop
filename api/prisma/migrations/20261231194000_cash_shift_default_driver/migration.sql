-- Cadastro do turno no instante da abertura e entregador padrão do turno.
-- Campos opcionais no banco: nenhum caixa histórico é reclassificado ou apagado.
BEGIN;

CREATE TYPE "CashShift" AS ENUM ('MORNING', 'AFTERNOON');

ALTER TABLE "cash_sessions"
  ADD COLUMN "shift" "CashShift",
  ADD COLUMN "default_driver_name" VARCHAR(120);

CREATE INDEX "cash_sessions_shift_opened_at_idx" ON "cash_sessions"("shift", "opened_at");

COMMIT;
