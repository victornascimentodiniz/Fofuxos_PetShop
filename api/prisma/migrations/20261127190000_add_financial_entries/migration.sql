-- Cadastro financeiro gerencial. Somente tabela nova; sem alterar dados existentes.
CREATE TYPE "FinancialEntryType" AS ENUM ('PAYABLE', 'RECEIVABLE');
CREATE TYPE "FinancialEntryStatus" AS ENUM ('OPEN', 'PAID', 'CANCELLED');
CREATE TABLE "financial_entries" (
    "id" UUID NOT NULL,
    "type" "FinancialEntryType" NOT NULL,
    "status" "FinancialEntryStatus" NOT NULL DEFAULT 'OPEN',
    "description" VARCHAR(200) NOT NULL,
    "category" VARCHAR(100),
    "amount" DECIMAL(16,2) NOT NULL,
    "due_date" DATE NOT NULL,
    "paid_at" TIMESTAMP(3),
    "payment_method" VARCHAR(50),
    "notes" TEXT,
    "purchase_id" UUID,
    "created_by_id" UUID NOT NULL,
    "settled_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "financial_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "financial_entries_amount_positive" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "financial_entries_purchase_id_key" ON "financial_entries"("purchase_id");
CREATE INDEX "financial_entries_type_status_due_date_idx" ON "financial_entries"("type", "status", "due_date");
CREATE INDEX "financial_entries_created_at_idx" ON "financial_entries"("created_at");
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "financial_entries" ADD CONSTRAINT "financial_entries_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
