-- Vários serviços no mesmo agendamento.
-- Ordem segura: cria a tabela nova, copia os agendamentos que já existem
-- (cada um vira um agendamento de 1 serviço) e só depois apaga as colunas antigas.

-- ─── Tempo de limpeza/preparo do serviço ────────────────
ALTER TABLE "services" ADD COLUMN "cleanup_minutes" INTEGER NOT NULL DEFAULT 0;

-- Parte da duração: de 0 até a duração do serviço
ALTER TABLE "services" ADD CONSTRAINT "services_cleanup_check"
  CHECK ("cleanup_minutes" >= 0 AND "cleanup_minutes" <= "duration_minutes");

-- ─── Serviços de cada agendamento ───────────────────────
CREATE TABLE "appointment_services" (
    "id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "service_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "price_cents" INTEGER NOT NULL,
    "subscription_id" TEXT,

    CONSTRAINT "appointment_services_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "appointment_services_subscription_id_service_id_idx" ON "appointment_services"("subscription_id", "service_id");
CREATE INDEX "appointment_services_service_id_idx" ON "appointment_services"("service_id");
CREATE UNIQUE INDEX "appointment_services_appointment_id_position_key" ON "appointment_services"("appointment_id", "position");
CREATE UNIQUE INDEX "appointment_services_appointment_id_service_id_key" ON "appointment_services"("appointment_id", "service_id");

ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Regras extras (escritas à mão)
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_position_check" CHECK ("position" BETWEEN 1 AND 4);
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_price_check" CHECK ("price_cents" >= 0);

-- ─── Copia os agendamentos que já existem ───────────────
INSERT INTO "appointment_services" ("id", "appointment_id", "service_id", "position", "price_cents", "subscription_id")
SELECT gen_random_uuid()::text, "id", "service_id", 1, "price_cents", "subscription_id"
FROM "appointments";

-- ─── Agora sim, tira as colunas antigas ─────────────────
ALTER TABLE "appointments" DROP CONSTRAINT "appointments_service_id_fkey";
ALTER TABLE "appointments" DROP CONSTRAINT "appointments_subscription_id_fkey";
DROP INDEX "appointments_subscription_id_starts_at_idx";
ALTER TABLE "appointments" DROP COLUMN "price_cents",
DROP COLUMN "service_id",
DROP COLUMN "subscription_id";
