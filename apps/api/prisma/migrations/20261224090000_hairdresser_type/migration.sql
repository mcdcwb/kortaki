-- Tipo novo: Cabeleireiro(a), para quem corta cabelo mas não faz barba.
-- Fica logo depois de Barbearia (é a ordem das listas no app). Nada muda nos estabelecimentos que já existem.
ALTER TYPE "EstablishmentType" ADD VALUE IF NOT EXISTS 'HAIRDRESSER' BEFORE 'BEAUTY_SALON';
