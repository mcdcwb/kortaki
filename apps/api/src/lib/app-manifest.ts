// Installable app (PWA) with the face of one business: when a client installs
// the app from kortaki.com/<slug>, the icon on the phone has the business's
// name and logo, and opens straight on its page.
//
// The web app serves this manifest from its own address (/manifests/<slug>,
// a rewrite to the API on Vercel), so relative icon paths like
// "/pwa-192x192.png" are the web app's own files.

import { DEMO_LOGO_192_URL, DEMO_LOGO_URL } from '../demo/demo-accounts.js'

type ManifestIcon = { src: string; sizes: string; type: string; purpose: string }

/** Kortakí's "K" icons, used when the business has no logo (files of the web app). */
const DEFAULT_ICONS: ManifestIcon[] = [
  { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  { src: '/maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
]

const CLOUDINARY_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/

/**
 * The logo cut to a square PNG of `size` pixels, made by Cloudinary from the
 * address itself. null when the image is not on Cloudinary (it can't be resized).
 */
export function squareLogoUrl(logoUrl: string, size: number): string | null {
  const match = CLOUDINARY_UPLOAD.exec(logoUrl)
  if (!match) return null
  return `${match[1]}c_fill,g_center,w_${size},h_${size},f_png/${match[2]}`
}

/** Icons of the business's app: its logo when on Cloudinary, otherwise the "K". */
export function manifestIcons(logoUrl: string | null): ManifestIcon[] {
  // The demo's logo is a file of the web app, already in both sizes
  if (logoUrl === DEMO_LOGO_URL) {
    return [
      { src: DEMO_LOGO_192_URL, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: DEMO_LOGO_URL, sizes: '512x512', type: 'image/png', purpose: 'any' },
    ]
  }
  const small = logoUrl && squareLogoUrl(logoUrl, 192)
  const large = logoUrl && squareLogoUrl(logoUrl, 512)
  if (!small || !large) return DEFAULT_ICONS
  return [
    { src: small, sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: large, sizes: '512x512', type: 'image/png', purpose: 'any' },
  ]
}

export function establishmentManifest(establishment: { name: string; slug: string; logoUrl: string | null }) {
  const home = `/${establishment.slug}`
  return {
    // A different id for each business: the phone treats each one as its own
    // app, so it can install more than one (and the general Kortakí app, id "/").
    id: home,
    name: establishment.name,
    short_name: establishment.name, // under the icon: the phone itself shortens long names
    description: `Agende seu horário em ${establishment.name}.`,
    lang: 'pt-BR',
    start_url: home, // opens on the business's page
    // The whole site: login, sign-up, Início, Agendamentos and Perfil open
    // inside the app, without the address bar Android shows out of scope.
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    // Splash screen while opening (Android). One color only (the manifest can't follow the
    // light/dark choice): the dark background, the same as the app's own opening screen
    // (SplashScreen.tsx), so one leads into the other without a jump.
    background_color: '#18181b',
    theme_color: '#18181b', // phone's top bar until the page sets its own
    icons: manifestIcons(establishment.logoUrl),
  }
}
