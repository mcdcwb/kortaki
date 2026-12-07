import { ApiError } from '../lib/api'
import { Button } from './Button'

export function LoadingBlock() {
  return (
    <div className="flex justify-center py-16" role="status">
      <div className="size-8 animate-spin rounded-full border-4 border-zinc-200 border-t-zinc-900" />
      <span className="sr-only">Carregando...</span>
    </div>
  )
}

/** Error while loading a page, with a "try again" button. */
export function ErrorBlock({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const message = error instanceof ApiError ? error.message : 'Erro inesperado.'

  return (
    <div className="rounded-2xl bg-white p-6 text-center ring-1 ring-zinc-200">
      <p className="text-zinc-700">{message}</p>
      <Button variant="secondary" onClick={onRetry} className="mt-4">
        Tentar de novo
      </Button>
    </div>
  )
}
