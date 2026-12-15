-- Agendamento feito pelo dono na agenda, para quem marcou por telefone/WhatsApp ou
-- chegou na hora. Não muda nenhum dado que já existe: todas as contas atuais têm
-- email e senha, e todos os agendamentos atuais ficam com booked_by_owner = false.

-- Etiqueta "Agendado pelo estabelecimento"
ALTER TABLE "appointments" ADD COLUMN "booked_by_owner" BOOLEAN NOT NULL DEFAULT false;

-- Cliente sem login: só nome e celular, criado por um estabelecimento
ALTER TABLE "users" ADD COLUMN "created_by_establishment_id" TEXT,
ALTER COLUMN "email" DROP NOT NULL,
ALTER COLUMN "password_hash" DROP NOT NULL;

CREATE INDEX "users_created_by_establishment_id_idx" ON "users"("created_by_establishment_id");

ALTER TABLE "users" ADD CONSTRAINT "users_created_by_establishment_id_fkey" FOREIGN KEY ("created_by_establishment_id") REFERENCES "establishments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Toda conta normal continua com email e senha. Só o cliente sem login fica sem eles,
-- e ele é sempre cliente, com celular, sem CPF e sem cliente no Stripe.
ALTER TABLE "users" ADD CONSTRAINT "users_login_or_no_login_client" CHECK (
  ("created_by_establishment_id" IS NULL AND "email" IS NOT NULL AND "password_hash" IS NOT NULL)
  OR (
    "created_by_establishment_id" IS NOT NULL
    AND "email" IS NULL
    AND "password_hash" IS NULL
    AND "cpf" IS NULL
    AND "stripe_customer_id" IS NULL
    AND "role" = 'CLIENT'
    AND "phone" IS NOT NULL
  )
);

-- Um cliente sem login por celular em cada estabelecimento (o dono reaproveita pelo celular)
CREATE UNIQUE INDEX "users_no_login_client_phone_key" ON "users"("created_by_establishment_id", "phone")
  WHERE "created_by_establishment_id" IS NOT NULL;
