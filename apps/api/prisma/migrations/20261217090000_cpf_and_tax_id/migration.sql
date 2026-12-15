-- CPF do cliente e CPF/CNPJ do estabelecimento.
-- Só adiciona colunas opcionais (nulas): nenhum dado existente é apagado ou alterado.

-- CPF da conta (só números). Único, mas várias contas antigas podem ficar sem (NULL)
ALTER TABLE "users" ADD COLUMN "cpf" TEXT;
CREATE UNIQUE INDEX "users_cpf_key" ON "users"("cpf");

-- CPF ou CNPJ do estabelecimento, sem máscara
ALTER TABLE "establishments" ADD COLUMN "tax_id" TEXT;
