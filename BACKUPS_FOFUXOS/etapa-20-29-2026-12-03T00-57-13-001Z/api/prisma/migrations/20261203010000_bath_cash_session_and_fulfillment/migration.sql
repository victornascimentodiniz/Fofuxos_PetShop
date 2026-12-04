-- Etapa 20.29: vincular atendimentos ao caixa e registrar retirada/entrega.
-- Nullable para preservar atendimentos antigos; nao remove nem altera registros existentes.
CREATE TYPE "BathFulfillmentMode" AS ENUM ('PICKUP', 'DELIVERY');
ALTER TABLE "bath_visits"
    ADD COLUMN "cash_session_id" UUID,
    ADD COLUMN "fulfillment_mode" "BathFulfillmentMode" NOT NULL DEFAULT 'PICKUP';
ALTER TABLE "bath_visits"
    ADD CONSTRAINT "bath_visits_cash_session_id_fkey"
    FOREIGN KEY ("cash_session_id") REFERENCES "cash_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "bath_visits_cash_session_id_status_created_at_idx"
    ON "bath_visits"("cash_session_id", "status", "created_at");
