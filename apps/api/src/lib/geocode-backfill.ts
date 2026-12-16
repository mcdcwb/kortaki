import type { PrismaClient } from '../generated/prisma/client.js'
import { establishmentAddressSelect } from './address.js'
import { locationFor } from './establishment-location.js'

export type BackfillResult = { found: string[]; notFound: string[]; failed: string[]; skipped: number }

/**
 * Fills in the position of the businesses that don't have one yet (only latitude, longitude
 * and the address used; nothing else is touched or deleted). Skips the demo (fixed positions)
 * and addresses already looked up without success, unless they changed since then.
 * One at a time: the lookup itself keeps Nominatim at 1 request per second.
 */
export async function backfillCoordinates(prisma: PrismaClient): Promise<BackfillResult> {
  const pending = await prisma.establishment.findMany({
    where: { latitude: null, isDemo: false },
    select: { id: true, slug: true, geocodedAddress: true, ...establishmentAddressSelect },
    orderBy: { createdAt: 'asc' },
  })

  const result: BackfillResult = { found: [], notFound: [], failed: [], skipped: 0 }
  for (const { id, slug, geocodedAddress, ...address } of pending) {
    const { data, geocoding } = await locationFor(address, geocodedAddress)
    if (!data) {
      result.skipped++ // no street/city, or already looked up (not found) with this same address
      continue
    }
    await prisma.establishment.update({ where: { id }, data })
    if (geocoding === 'found') result.found.push(slug)
    else if (geocoding === 'not_found') result.notFound.push(slug)
    else result.failed.push(slug)
  }
  return result
}
