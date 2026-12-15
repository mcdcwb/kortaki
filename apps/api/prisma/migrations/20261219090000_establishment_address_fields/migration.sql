-- Endereço do estabelecimento em campos separados (rua, número, complemento, bairro),
-- iguais aos do endereço do cliente. Nenhum endereço se perde:
--   1. a coluna antiga "address" só muda de nome (address_legacy) e guarda o texto original;
--   2. o texto é copiado para os campos novos: separado quando o formato é claro
--      ("Rua Luiz Delfino, 123" ou "Rua Luiz Delfino, 123 - Sala 2"), senão inteiro na rua
--      (número vazio: o dono vê o aviso "Complete o endereço do seu estabelecimento").

ALTER TABLE "establishments" RENAME COLUMN "address" TO "address_legacy";
ALTER TABLE "establishments" ADD COLUMN "street" TEXT;
ALTER TABLE "establishments" ADD COLUMN "number" TEXT;
ALTER TABLE "establishments" ADD COLUMN "complement" TEXT;
ALTER TABLE "establishments" ADD COLUMN "neighborhood" TEXT;

-- split-legacy-address:start (o teste da migração roda este mesmo trecho)
UPDATE "establishments" AS e
SET
  "street"     = CASE WHEN p.m IS NULL THEN p.legacy ELSE btrim(p.m[1]) END,
  "number"     = CASE WHEN p.m IS NULL THEN NULL ELSE p.m[2] END,
  "complement" = CASE WHEN p.m IS NULL THEN NULL ELSE NULLIF(btrim(p.m[3]), '') END
FROM (
  SELECT
    "id",
    btrim("address_legacy") AS legacy,
    -- "<rua>, <número>" e, opcionalmente, " - <complemento>". Número: 123, 123A ou s/n.
    -- A rua não pode ter vírgula: "Rua A, 10, Centro" não é um formato claro e fica inteiro.
    regexp_match(
      btrim("address_legacy"),
      '^([^,]*[^,[:space:]])[[:space:]]*,[[:space:]]*([0-9]+[A-Za-z]?|[sS]/?[nN])[[:space:]]*(?:-[[:space:]]*(.+))?$'
    ) AS m
  FROM "establishments"
  WHERE "address_legacy" IS NOT NULL AND btrim("address_legacy") <> ''
) AS p
WHERE p."id" = e."id" AND e."street" IS NULL;
-- split-legacy-address:end
