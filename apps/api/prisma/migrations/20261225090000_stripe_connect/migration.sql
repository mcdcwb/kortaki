-- Stripe Connect: cada estabelecimento recebe os planos na própria conta do Stripe.

-- Conta conectada do estabelecimento (vazia = "Não conectado")
CREATE TYPE "PaymentAccountStatus" AS ENUM ('PENDING', 'ACTIVE');
ALTER TABLE "establishments" ADD COLUMN "stripe_account_id" TEXT;
ALTER TABLE "establishments" ADD COLUMN "stripe_account_status" "PaymentAccountStatus";
CREATE UNIQUE INDEX "establishments_stripe_account_id_key" ON "establishments"("stripe_account_id");

-- Produto e preço de cada plano no Stripe (criados no primeiro checkout)
ALTER TABLE "plans" ADD COLUMN "stripe_product_id" TEXT;
ALTER TABLE "plans" ADD COLUMN "stripe_price_id" TEXT;
ALTER TABLE "plans" ADD COLUMN "stripe_price_cents" INTEGER;

-- Valor que cada assinante paga. As que já existem ficam com o preço atual do plano
-- (até aqui o preço de um plano com assinantes não podia mudar, então é o valor certo)
ALTER TABLE "subscriptions" ADD COLUMN "price_cents" INTEGER;
UPDATE "subscriptions" s SET "price_cents" = p."price_cents" FROM "plans" p WHERE p."id" = s."plan_id";
ALTER TABLE "subscriptions" ALTER COLUMN "price_cents" SET NOT NULL;
