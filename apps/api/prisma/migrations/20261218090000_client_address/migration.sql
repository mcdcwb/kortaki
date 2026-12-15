-- Endereço do cliente (seção "Endereço" do Perfil).
-- Só adiciona colunas opcionais (nulas): nenhum dado existente é apagado ou alterado.
ALTER TABLE "users" ADD COLUMN "address_zip_code" TEXT;
ALTER TABLE "users" ADD COLUMN "address_street" TEXT;
ALTER TABLE "users" ADD COLUMN "address_number" TEXT;
ALTER TABLE "users" ADD COLUMN "address_complement" TEXT;
ALTER TABLE "users" ADD COLUMN "address_neighborhood" TEXT;
ALTER TABLE "users" ADD COLUMN "address_city" TEXT;
ALTER TABLE "users" ADD COLUMN "address_state" TEXT;
