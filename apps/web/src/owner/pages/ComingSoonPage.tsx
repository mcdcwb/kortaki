import { PageHeader } from '../../components/PageHeader'

/** Placeholder for the screens of the next part (Serviços, Equipe). */
export function ComingSoonPage({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <p className="rounded-2xl bg-white p-6 text-center text-zinc-600 ring-1 ring-zinc-200">
        Esta tela chega na próxima parte.
      </p>
    </>
  )
}
