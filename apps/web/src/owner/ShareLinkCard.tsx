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
    'flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white text-sm font-semibold text-zinc-900 hover:bg-zinc-50'

  return (
    <section className="rounded-2xl bg-white p-5 ring-1 ring-zinc-200">
      <h2 className="font-semibold text-zinc-900">Seu link de agendamento</h2>
      <p className="mt-1 text-sm text-zinc-600">Compartilhe com seus clientes para eles agendarem.</p>
      <p className="mt-4 rounded-xl bg-zinc-100 px-4 py-3 text-sm break-all text-zinc-800">{link}</p>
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
