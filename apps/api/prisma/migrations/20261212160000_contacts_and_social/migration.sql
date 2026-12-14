-- CreateEnum
CREATE TYPE "PhoneType" AS ENUM ('LANDLINE', 'MOBILE');

-- CreateTable
CREATE TABLE "establishment_contacts" (
    "id" TEXT NOT NULL,
    "establishment_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "phone" TEXT NOT NULL,
    "type" "PhoneType" NOT NULL,
    "whatsapp" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "establishment_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "establishment_contacts_establishment_id_position_key" ON "establishment_contacts"("establishment_id", "position");

-- AddForeignKey
ALTER TABLE "establishment_contacts" ADD CONSTRAINT "establishment_contacts_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Escrito à mão: o telefone antigo vira o contato 1 ──
-- 11 dígitos (DDD + 9 + 8 números) = celular; o resto = fixo.
INSERT INTO "establishment_contacts" ("id", "establishment_id", "position", "phone", "type", "whatsapp")
SELECT gen_random_uuid()::text, "id", 1, "phone",
       CASE WHEN length("phone") = 11 THEN 'MOBILE'::"PhoneType" ELSE 'LANDLINE'::"PhoneType" END,
       false
FROM "establishments"
WHERE "phone" IS NOT NULL AND "phone" <> '';

-- AlterTable (só depois de copiar os telefones)
ALTER TABLE "establishments" DROP COLUMN "phone",
ADD COLUMN     "facebook" TEXT,
ADD COLUMN     "instagram" TEXT,
ADD COLUMN     "tiktok" TEXT,
ADD COLUMN     "website" TEXT;
