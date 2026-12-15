import { Globe, MapPin, Navigation, Phone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BottomSheet, SheetOption } from '../components/BottomSheet'
import { BrandIcon } from '../components/BrandIcon'
import {
  callLink,
  isAndroid,
  mapLinks,
  PHONE_TYPE_LABEL,
  socialLinks,
  whatsappLink,
  type Contact,
  type SocialLinks,
} from '../lib/contacts'
import { fullAddress } from '../lib/address'
import { formatZipCode } from '../lib/format'
import { formatPhone } from '../lib/phone'
import type { PublicPage } from './api'

type Establishment = PublicPage['establishment']

export const DEMO_CONTACT_NOTICE = 'Contato e endereço fictícios (demonstração)'

/** Address, phone numbers and social networks, under the business's name. */
export function ContactInfo({ establishment: e }: { establishment: Establishment }) {
  const [demoNotice, setDemoNotice] = useState(false)
  // Demo barbershop: calling, WhatsApp and map only show the notice
  const onDemoTap = e.demo ? () => setDemoNotice(true) : undefined

  useEffect(() => {
    if (!demoNotice) return
    const timer = setTimeout(() => setDemoNotice(false), 4000)
    return () => clearTimeout(timer)
  }, [demoNotice])

  const hasAddress = Boolean(fullAddress(e))
  const hasSocial = Boolean(e.instagram || e.facebook || e.tiktok || e.website)
  if (!hasAddress && !e.contacts.length && !hasSocial) return null

  return (
    <div className="mt-4 space-y-4 text-sm text-zinc-700">
      {hasAddress && <AddressButton establishment={e} onDemoTap={onDemoTap} />}
      {e.contacts.length > 0 && (
        <div className="space-y-2">
          {e.contacts.map((contact) => (
            <ContactButton key={contact.phone} contact={contact} onDemoTap={onDemoTap} />
          ))}
        </div>
      )}
      <p role="status" className={demoNotice ? 'rounded-xl bg-amber-50 px-3 py-2 text-amber-900' : 'sr-only'}>
        {demoNotice ? DEMO_CONTACT_NOTICE : ''}
      </p>
      {hasSocial && <SocialRow links={e} name={e.name} />}
    </div>
  )
}

// ─── Address ─────────────────────────────────────────────

/** "Rua X, 100 - Sala 2, Centro, Curitiba - PR, 80000-000": what the map apps search for. */
function searchableAddress(e: Establishment): string {
  return [fullAddress(e), e.zipCode && formatZipCode(e.zipCode)].filter(Boolean).join(', ')
}

/**
 * Android: opens straight with a location link, and the phone shows its own
 * list of map apps (Google Maps, Waze, Uber, 99...).
 * iPhone (and computer): a card with Google Maps, Waze and Apple Maps.
 */
function AddressButton({ establishment: e, onDemoTap }: { establishment: Establishment; onDemoTap?: () => void }) {
  const [open, setOpen] = useState(false)
  const line = fullAddress(e)
  const query = searchableAddress(e)

  function handleClick() {
    if (onDemoTap) return onDemoTap()
    if (isAndroid()) {
      window.location.href = mapLinks.android(query)
      return
    }
    setOpen(true)
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="-mx-2 flex w-[calc(100%+1rem)] gap-2 rounded-xl px-2 py-1 text-left hover:bg-zinc-100"
      >
        <MapPin className="mt-0.5 size-4 shrink-0 text-zinc-400" aria-hidden />
        <span className="min-w-0 flex-1">
          {/* "Rua X, 123 - Sala 2, Bairro, Cidade - UF", and the CEP on its own line */}
          <span className="block">{line}</span>
          {e.zipCode && <span className="block">CEP {formatZipCode(e.zipCode)}</span>}
          <span className="mt-0.5 block font-semibold text-zinc-900">Como chegar</span>
        </span>
      </button>

      <BottomSheet open={open} onClose={() => setOpen(false)} title="Como chegar" subtitle={query}>
        <div className="space-y-1">
          <SheetOption
            href={mapLinks.googleMaps(query)}
            external
            onClick={() => setOpen(false)}
            icon={<MapPin className="size-5 text-zinc-700" aria-hidden />}
            label="Google Maps"
          />
          <SheetOption
            href={mapLinks.waze(query)}
            external
            onClick={() => setOpen(false)}
            icon={<Navigation className="size-5 text-zinc-700" aria-hidden />}
            label="Waze"
          />
          <SheetOption
            href={mapLinks.appleMaps(query)}
            external
            onClick={() => setOpen(false)}
            icon={<MapPin className="size-5 text-zinc-700" aria-hidden />}
            label="Apple Maps"
          />
        </div>
      </BottomSheet>
    </>
  )
}

// ─── Phone numbers ───────────────────────────────────────

function ContactButton({ contact, onDemoTap }: { contact: Contact; onDemoTap?: () => void }) {
  const [open, setOpen] = useState(false)
  const number = formatPhone(contact.phone)

  return (
    <>
      <button
        type="button"
        onClick={() => (onDemoTap ? onDemoTap() : setOpen(true))}
        className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-xl px-2 py-1 text-left hover:bg-zinc-100"
      >
        {contact.whatsapp ? (
          <BrandIcon brand="whatsapp" className="size-4 shrink-0" colored />
        ) : (
          <Phone className="size-4 shrink-0 text-zinc-400" aria-hidden />
        )}
        <span className="font-medium text-zinc-900">{number}</span>
        <span className="text-zinc-500">
          {PHONE_TYPE_LABEL[contact.type]}
          {contact.whatsapp && ' · WhatsApp'}
        </span>
      </button>

      <BottomSheet open={open} onClose={() => setOpen(false)} title={number} subtitle={PHONE_TYPE_LABEL[contact.type]}>
        <div className="space-y-1">
          <SheetOption
            href={callLink(contact.phone)}
            onClick={() => setOpen(false)}
            icon={<Phone className="size-5 text-zinc-700" aria-hidden />}
            label="Ligar para o estabelecimento"
          />
          {contact.whatsapp && (
            <SheetOption
              href={whatsappLink(contact.phone)}
              external
              onClick={() => setOpen(false)}
              icon={<BrandIcon brand="whatsapp" className="size-5" colored />}
              label="Mensagem pelo WhatsApp"
            />
          )}
        </div>
      </BottomSheet>
    </>
  )
}

// ─── Social networks ─────────────────────────────────────

function SocialRow({ links, name }: { links: SocialLinks; name: string }) {
  const items = [
    links.instagram && { href: socialLinks.instagram(links.instagram), label: 'Instagram', icon: <BrandIcon brand="instagram" /> },
    links.facebook && { href: socialLinks.facebook(links.facebook), label: 'Facebook', icon: <BrandIcon brand="facebook" /> },
    links.tiktok && { href: socialLinks.tiktok(links.tiktok), label: 'TikTok', icon: <BrandIcon brand="tiktok" /> },
    links.website && { href: links.website, label: 'Site', icon: <Globe className="size-5" aria-hidden /> },
  ].filter((item) => !!item)

  return (
    <ul className="flex justify-center gap-2" aria-label={`Redes sociais de ${name}`}>
      {items.map((item) => (
        <li key={item.label}>
          <a
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${item.label} de ${name}`}
            title={item.label}
            className="flex size-10 items-center justify-center rounded-full bg-white text-zinc-700 ring-1 ring-zinc-200 hover:bg-zinc-100 hover:text-zinc-900"
          >
            {item.icon}
          </a>
        </li>
      ))}
    </ul>
  )
}
