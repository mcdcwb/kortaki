import { env } from '../env.js'

/** The site address the user is on (one of WEB_URL), to come back to from Stripe's pages. */
export function siteAddress(origin: string | undefined): string {
  return origin && env.WEB_URL.includes(origin) ? origin : env.WEB_URL[0]
}
