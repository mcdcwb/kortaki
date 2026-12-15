-- Pagamentos de plano confirmados pelo Stripe (invoice.paid), para o Resumo do dono.
-- Só cria uma tabela nova: não mexe em nenhum dado que já existe.

-- CreateTable
CREATE TABLE "plan_payments" (
    "id" TEXT NOT NULL,
    "establishment_id" TEXT NOT NULL,
    "subscription_id" TEXT,
    "stripe_invoice_id" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "paid_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plan_payments_stripe_invoice_id_key" ON "plan_payments"("stripe_invoice_id");

-- CreateIndex
CREATE INDEX "plan_payments_establishment_id_paid_at_idx" ON "plan_payments"("establishment_id", "paid_at");

-- CreateIndex
CREATE INDEX "plan_payments_subscription_id_idx" ON "plan_payments"("subscription_id");

-- AddForeignKey
ALTER TABLE "plan_payments" ADD CONSTRAINT "plan_payments_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_payments" ADD CONSTRAINT "plan_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

