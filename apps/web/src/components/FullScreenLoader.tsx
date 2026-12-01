export function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status">
      <div className="size-8 animate-spin rounded-full border-4 border-zinc-200 border-t-zinc-900" />
      <span className="sr-only">Carregando...</span>
    </div>
  )
}
