import { defineConfig } from 'vitest/config'

// Test files share one test database, so they run one after another.
export default defineConfig({ test: { fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 } })
