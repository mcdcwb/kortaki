import { Link } from 'react-router'
import { DEMO_SLUG, FICTIONAL_MESSAGE } from '../lib/demo'

/** A fictional business of the search: says it's not real and where to book in the demo. */
export function FictionalNotice() {
  return (
    <div role="status" className="mt-4 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
      <p>{FICTIONAL_MESSAGE}.</p>
      <Link to={`/${DEMO_SLUG}`} className="mt-1.5 inline-block font-semibold underline underline-offset-2">
        Ir para a Barbearia Demonstrativa
      </Link>
    </div>
  )
}
