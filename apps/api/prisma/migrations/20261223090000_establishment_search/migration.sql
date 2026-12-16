-- Busca de estabelecimentos: tipo, posição no mapa e marca de demonstração.
CREATE TYPE "EstablishmentType" AS ENUM ('BARBERSHOP', 'BEAUTY_SALON', 'NAIL_SALON');

ALTER TABLE "establishments"
  ADD COLUMN "type" "EstablishmentType",
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "geocoded_address" TEXT,
  ADD COLUMN "is_demo" BOOLEAN NOT NULL DEFAULT false;

-- Latitude e longitude andam juntas, e dentro dos limites
ALTER TABLE "establishments" ADD CONSTRAINT "establishments_coordinates_check" CHECK (
  ("latitude" IS NULL AND "longitude" IS NULL)
  OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)
);

-- Busca sem ligar para acentos ("salao" acha "Salão")
CREATE EXTENSION IF NOT EXISTS unaccent;

-- guess-type:start
-- Estabelecimentos que já existem: o tipo só é preenchido quando o nome deixa claro.
-- Os outros ficam vazios e o dono escolhe em Ajustes. Nada é apagado.
UPDATE "establishments" SET "type" = 'NAIL_SALON'
  WHERE "type" IS NULL AND lower(unaccent("name")) ~ '(manicure|pedicure|esmalteria|unhas?\M|nail)';
UPDATE "establishments" SET "type" = 'BARBERSHOP'
  WHERE "type" IS NULL AND lower(unaccent("name")) ~ '(barbearia|barber)';
UPDATE "establishments" SET "type" = 'BEAUTY_SALON'
  WHERE "type" IS NULL AND lower(unaccent("name")) ~ '(salao|beleza|cabeleireir)';
-- guess-type:end

-- A demonstração que já existe
UPDATE "establishments" e SET "is_demo" = true
  FROM "users" u
  WHERE u."id" = e."owner_id" AND u."email" LIKE '%@kortaki.demo';
