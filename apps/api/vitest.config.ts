import { defineConfig } from 'vitest/config'
import { testEnv } from './test/test-env.js'

export default defineConfig({
  test: {
    env: testEnv,
    globalSetup: ['./test/global-setup.ts'],
    setupFiles: ['./test/setup.ts'],
    // All test files share one database, so they run one at a time
    fileParallelism: false,
  },
})
