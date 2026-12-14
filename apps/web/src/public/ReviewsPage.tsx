import { ChevronLeft, Star } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { Button } from '../components/Button'
import { ErrorBlock, LoadingBlock } from '../components/QueryState'
import { ReviewItem } from '../components/ReviewItem'
import { formatRating, reviewCountLabel, Stars } from '../components/Stars'
import { ApiError } from '../lib/api'
import { usePublicReviews } from './api'
import { NotFoundPage } from './EstablishmentPage'

/** Every review of a business: kortaki.com/<slug>/avaliacoes. Opens without login. */
export function ReviewsPage() {
  const { slug = '' } = useParams()
  const { data, isPending, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = usePublicReviews(slug)

  if (error instanceof ApiError && error.status === 404) return <NotFoundPage />

  const first = data?.pages[0]
  const reviews = data?.pages.flatMap((page) => page.reviews) ?? []

  return (
    <div className="min-h-dvh bg-zinc-50">
      <main className="mx-auto w-full max-w-lg px-5 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-10">
        <Link
          to={`/${slug}`}
          className="-ml-2 mb-2 inline-flex items-center gap-1 rounded-lg py-1 pr-2 text-sm font-medium text-zinc-600 hover:text-zinc-900"
        >
          <ChevronLeft className="size-5" aria-hidden />
          {first?.establishment.name ?? 'Voltar'}
        </Link>
        <h1 className="text-2xl font-semibold text-zinc-900">Avaliações</h1>

        {isPending ? (
          <LoadingBlock />
        ) : error ? (
          <div className="mt-6">
            <ErrorBlock error={error} onRetry={refetch} />
          </div>
        ) : (
          <>
            {first && first.rating.average !== null ? (
              <div className="mt-4 flex items-center gap-4 rounded-2xl bg-white px-5 py-4 ring-1 ring-zinc-200">
                <p className="text-4xl font-semibold text-zinc-900">{formatRating(first.rating.average)}</p>
                <div>
                  <Stars rating={first.rating.average} size="size-5" />
                  <p className="mt-0.5 text-sm text-zinc-500">{reviewCountLabel(first.rating.count)}</p>
                </div>
              </div>
            ) : (
              <div className="mt-6 flex flex-col items-center rounded-2xl bg-white px-6 py-8 text-center ring-1 ring-zinc-200">
                <Star className="size-10 text-zinc-300" aria-hidden />
                <p className="mt-3 text-sm text-zinc-500">Ainda não há avaliações.</p>
              </div>
            )}

            {reviews.length > 0 && (
              <div className="mt-4 divide-y divide-zinc-100 rounded-2xl bg-white px-5 ring-1 ring-zinc-200">
                {reviews.map((review) => (
                  <ReviewItem key={review.id} review={review} />
                ))}
              </div>
            )}

            {hasNextPage && (
              <Button variant="secondary" className="mt-4" loading={isFetchingNextPage} onClick={() => fetchNextPage()}>
                Carregar mais
              </Button>
            )}
          </>
        )}
      </main>
    </div>
  )
}
