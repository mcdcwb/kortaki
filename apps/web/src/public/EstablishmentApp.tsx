import { useEffect } from 'react'
import { Outlet, useParams } from 'react-router'
import { rememberedEstablishment, rememberEstablishment, splashStore } from '../lib/splash'
import { usePublicPage, type PublicPage } from './api'

/**
 * Frame of /<slug> and /<slug>/agendar: while the client is on a business's
 * pages, "Instalar app" (Android) and "Adicionar à Tela de Início" (iPhone)
 * create an icon with the business's name and logo, which opens on its page.
 * The other screens keep the normal Kortakí app.
 */
export function EstablishmentApp() {
  const { slug = '' } = useParams()
  const { data } = usePublicPage(slug) // same request the page already makes
  useAppIdentity(data?.establishment)
  useSplashIdentity(slug, data?.establishment)
  return <Outlet />
}

/**
 * The opening screen shows this business's logo and name: the ones saved on the
 * phone right away, the fresh ones when they arrive (saved for the next time).
 */
function useSplashIdentity(slug: string, establishment: PublicPage['establishment'] | undefined) {
  useEffect(() => {
    splashStore.showEstablishment(rememberedEstablishment(slug))
  }, [slug])

  const name = establishment?.name
  const logoUrl = establishment?.logoUrl ?? null
  const realSlug = establishment?.slug
  useEffect(() => {
    if (!realSlug || !name) return
    const fresh = { slug: realSlug, name, logoUrl }
    rememberEstablishment(fresh)
    splashStore.showEstablishment(fresh)
  }, [realSlug, name, logoUrl])
}

/** Cloudinary cuts the logo to a square PNG through the address itself. null if not on Cloudinary. */
export function squareLogoUrl(logoUrl: string, size: number): string | null {
  const match = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/.exec(logoUrl)
  return match ? `${match[1]}c_fill,g_center,w_${size},h_${size},f_png/${match[2]}` : null
}

/** Finds the tag in <head>, or creates it (the manifest link only exists in the build). */
function headTag<K extends 'link' | 'meta'>(tag: K, selector: string, attrs: Record<string, string>) {
  let element = document.head.querySelector<HTMLElementTagNameMap[K]>(selector)
  const created = !element
  if (!element) {
    element = document.createElement(tag)
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value)
    document.head.appendChild(element)
  }
  return { element, created }
}

function useAppIdentity(establishment: PublicPage['establishment'] | undefined) {
  const slug = establishment?.slug
  const name = establishment?.name
  const logoUrl = establishment?.logoUrl ?? null

  useEffect(() => {
    if (!slug || !name) return

    const manifest = headTag('link', 'link[rel="manifest"]', { rel: 'manifest' })
    const appleTitle = headTag('meta', 'meta[name="apple-mobile-web-app-title"]', { name: 'apple-mobile-web-app-title' })
    const appleIcon = headTag('link', 'link[rel="apple-touch-icon"]', { rel: 'apple-touch-icon' })
    const before = {
      manifest: manifest.element.getAttribute('href'),
      appleTitle: appleTitle.element.getAttribute('content'),
      appleIcon: appleIcon.element.getAttribute('href'),
      title: document.title,
    }

    // Served by the web app itself (rewrite to the API), see vercel.json
    manifest.element.setAttribute('href', `/manifests/${encodeURIComponent(slug)}`)
    appleTitle.element.setAttribute('content', name)
    appleIcon.element.setAttribute('href', (logoUrl && squareLogoUrl(logoUrl, 180)) || '/apple-touch-icon.png')
    document.title = name

    // Leaving the business's pages: back to the Kortakí app
    return () => {
      const restore = (tag: { element: Element; created: boolean }, attr: string, value: string | null) => {
        if (tag.created) tag.element.remove()
        else if (value !== null) tag.element.setAttribute(attr, value)
      }
      restore(manifest, 'href', before.manifest)
      restore(appleTitle, 'content', before.appleTitle)
      restore(appleIcon, 'href', before.appleIcon)
      document.title = before.title
    }
  }, [slug, name, logoUrl])
}
