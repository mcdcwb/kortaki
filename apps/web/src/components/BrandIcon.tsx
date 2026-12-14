import { siFacebook, siInstagram, siTiktok, siWhatsapp, type SimpleIcon } from 'simple-icons'

// Brand logos (Simple Icons, free license CC0)
export const brands = {
  instagram: siInstagram,
  facebook: siFacebook,
  tiktok: siTiktok,
  whatsapp: siWhatsapp,
} satisfies Record<string, SimpleIcon>

export function BrandIcon({
  brand,
  className = 'size-5',
  colored = false,
}: {
  brand: keyof typeof brands
  className?: string
  /** In the brand's color; otherwise it follows the text color */
  colored?: boolean
}) {
  const icon = brands[brand]
  return (
    <svg viewBox="0 0 24 24" className={className} fill={colored ? `#${icon.hex}` : 'currentColor'} aria-hidden>
      <path d={icon.path} />
    </svg>
  )
}
