import 'dotenv/config'
import { defineConfig } from 'prisma/config'

// Prisma's commands (migrate) use the direct address when there is one.
// On Neon, DATABASE_URL is the "pooled" address (for the app) and DIRECT_URL
// the direct one (migrations don't work through the pooler).
// Without any address (Vercel, GitHub install), "prisma generate" still works:
// it doesn't need the database.
const url = process.env.DIRECT_URL || process.env.DATABASE_URL

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // npx prisma db seed (same as npm run db:seed)
    seed: 'tsx src/scripts/seed.ts',
  },
  ...(url && { datasource: { url } }),
})
