import { Heart } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { authLink } from '../auth/redirect'
import { useFavorites, useToggleFavorite, type FavoriteEstablishment } from './queries'

/** Added to the address after login, so the page favorites on its own. */
export const FAVORITE_AFTER_LOGIN = 'favoritar'

type FavoriteButtonProps = {
  establishment: FavoriteEstablishment
  /** "light": white circle, to sit over the cover photo */
  variant?: 'plain' | 'light'
  className?: string
}

/**
 * Heart that marks a business as favorite. Only clients favorite: a visitor
 * goes to the login screen and comes back; an owner doesn't see the heart.
 */
export function FavoriteButton({ establishment, variant = 'plain', className = '' }: FavoriteButtonProps) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { data } = useFavorites()
  const toggle = useToggleFavorite()

  if (user && user.role !== 'CLIENT') return null

  const favorite = data?.establishments.some((e) => e.slug === establishment.slug) ?? false

  function handleClick() {
    if (!user) {
      const back = `/${establishment.slug}?${FAVORITE_AFTER_LOGIN}=1`
      navigate(authLink('/entrar', back))
      return
    }
    toggle.mutate({ establishment, favorite: !favorite })
  }

  const look =
    variant === 'light'
      ? 'size-10 bg-white/90 shadow-sm hover:bg-white'
      : 'size-10 hover:bg-zinc-100'

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-pressed={favorite}
      aria-label={favorite ? `Remover ${establishment.name} dos favoritos` : `Favoritar ${establishment.name}`}
      className={`flex shrink-0 items-center justify-center rounded-full transition ${look} ${className}`}
    >
      <Heart
        className={`size-5 transition ${favorite ? 'fill-red-500 text-red-500' : 'text-zinc-600'}`}
        strokeWidth={2}
        aria-hidden
      />
    </button>
  )
}
