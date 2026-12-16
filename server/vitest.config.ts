import { defineConfig } from 'vitest/config';
// Tests use a throwaway in-memory MongoDB (tests/global-setup.ts) unless TEST_MONGO_URI points at a real one.
export default defineConfig({ test: { fileParallelism: false, testTimeout: 30000, hookTimeout: 120000, globalSetup: ['./tests/global-setup.ts'],
  env: { AUTH_RATE_LIMIT: '1000', JWT_SECRET: 'test-secret', ANTI_SNIPE_WINDOW_SEC: '120', BID_RATE_LIMIT: '100000' } } });
