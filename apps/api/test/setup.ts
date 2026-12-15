import { afterAll, beforeEach } from 'vitest'
import { prisma } from '../src/lib/prisma.js'

// Every test starts with an empty database.
beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE "users", "establishments", "services", "professionals", "business_hours", "appointments", "favorites", "push_subscriptions", "establishment_contacts", "reviews", "plans", "plan_items", "subscriptions", "plan_payments", "_ProfessionalToService" CASCADE',
  )
})

afterAll(async () => {
  await prisma.$disconnect()
})
