-- Excluir sem quebrar o histórico: serviço, profissional ou plano que já foi usado
-- é marcado como excluído (some das listas), em vez de apagado.
ALTER TABLE "services" ADD COLUMN "deleted_at" TIMESTAMP(3);
ALTER TABLE "professionals" ADD COLUMN "deleted_at" TIMESTAMP(3);
ALTER TABLE "plans" ADD COLUMN "deleted_at" TIMESTAMP(3);
