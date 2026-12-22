import { afterAll, beforeEach } from 'vitest'
import { setGeocodingApi } from '../src/lib/geocoding.js'
import { prisma } from '../src/lib/prisma.js'

// Every test starts with an empty database.
beforeEach(async () => {
  // Never asks the real map services: by default nothing is found (each test can set its own)
  setGeocodingApi({
    geocodeAddress: async () => ({ status: 'not_found' }),
    geocodeZipCode: async () => ({ status: 'not_found' }),
    geocodePlace: async () => ({ status: 'not_found' }),
  })
  await prisma.$executeRawUnsafe(
    'TRUNCATE "users", "establishments", "services", "professionals", "business_hours", "appointments", "favorites", "push_subscriptions", "establishment_contacts", "reviews", "plans", "plan_items", "subscriptions", "plan_payments", "_ProfessionalToService" CASCADE',
  )
})

afterAll(async () => {
  await prisma.$disconnect()
})
