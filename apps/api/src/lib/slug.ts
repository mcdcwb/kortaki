import { prisma } from './prisma.js'

// Paths used by the web app's screens. A business can't take one of these as
// its slug, otherwise kortaki.com/<slug> would hide one of the app's pages.
const RESERVED_SLUGS = new Set([
  'entrar',
  'sair',
  'cadastro',
  'cadastre-seu-negocio',
  'painel',
  'agendamentos',
  'agendar',
  'perfil',
  'inicio',
  'buscar',
  'ajuda',
  'suporte',
  'termos',
  'privacidade',
  'recuperar-senha',
  'api',
  'auth',
  'admin',
  'login',
  'app',
  'www',
  'assets',
  'static',
  'kortaki',
])

const MAX_LENGTH = 50

export function isReservedSlug(slug: string): boolean {
  return RESERVED_SLUGS.has(slug)
}

/** Rules for a slug typed by the owner: "barbearia-do-ze". */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const SLUG_MIN_LENGTH = 3
export const SLUG_MAX_LENGTH = MAX_LENGTH

/** "Barbearia do Zé!" -> "barbearia-do-ze" */
export function slugify(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove accents
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_LENGTH)
    .replace(/-+$/g, '')

  return slug || 'negocio'
}

/**
 * Returns a slug based on the name that is not reserved and not taken yet:
 * "barbearia-do-ze", then "barbearia-do-ze-2", "barbearia-do-ze-3"...
 */
export async function generateUniqueSlug(name: string): Promise<string> {
  const base = slugify(name)

  const taken = await prisma.establishment.findMany({
    where: { slug: { startsWith: base } },
    select: { slug: true },
  })
  const takenSlugs = new Set(taken.map((e) => e.slug))

  const isFree = (slug: string) => !RESERVED_SLUGS.has(slug) && !takenSlugs.has(slug)

  if (isFree(base)) return base

  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`
    if (isFree(candidate)) return candidate
  }
}
