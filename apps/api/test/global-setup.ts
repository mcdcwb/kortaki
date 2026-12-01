import { execSync } from 'node:child_process'
import pg from 'pg'
import { TEST_DATABASE_URL } from './test-env.js'

/** Runs once before all tests: creates the test database and its tables. */
export default async function globalSetup() {
  const url = new URL(TEST_DATABASE_URL)
  const dbName = url.pathname.slice(1)

  const adminUrl = new URL(TEST_DATABASE_URL)
  adminUrl.pathname = '/postgres'
  adminUrl.search = ''

  const client = new pg.Client({ connectionString: adminUrl.toString() })
  await client.connect()
  const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName])
  if (exists.rowCount === 0) {
    await client.query(`CREATE DATABASE "${dbName}"`)
  }
  await client.end()

  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'ignore',
  })
}
