import { defineConfig } from 'vitest/config'

// End to end against the running stack (make up) and a local Cloud with version 2 accounts on (127.0.0.1:8095).
export default defineConfig({ test: { include: ['e2e/**/*.e2e.ts'], fileParallelism: false, testTimeout: 120_000, hookTimeout: 120_000 } })
