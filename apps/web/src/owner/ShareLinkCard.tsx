import { Check, Copy, Share2 } from 'lucide-react'
import { useState } from 'react'

/** The business's booking link, with buttons to copy and share. */
export function ShareLinkCard({ slug, name }: { slug: string; name: string }) {
  const [copied, setCopied] = useState(false)
  const link = `${window.location.origin}/${slug}`
  const canShare = typeof navigator.share === 'function'

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard blocked: the link is on screen to copy by hand
    }
  }

  async function share() {
    try {
      await navigator.share({ title: name, text: `Agende seu horário em ${name}`, url: link })
    } catch {
      // User closed the share window: nothing to do
    }
  }

  const buttonClass =
    'flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-line-strong bg-card text-sm font-semibold text-ink hover:bg-soft'

  return (
    <section className="rounded-2xl bg-card p-5 ring-1 ring-line">
      <h2 className="font-semibold text-ink">Seu link de agendamento</h2>
      <p className="mt-1 text-sm text-ink-muted">Compartilhe com seus clientes para eles agendarem.</p>
      <p className="mt-4 rounded-xl bg-muted px-4 py-3 text-sm break-all text-ink">{link}</p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={copy} className={buttonClass}>
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? 'Copiado!' : 'Copiar'}
        </button>
        {canShare && (
          <button type="button" onClick={share} className={buttonClass}>
            <Share2 className="size-4" aria-hidden />
            Compartilhar
          </button>
        )}
      </div>
    </section>
  )
}
