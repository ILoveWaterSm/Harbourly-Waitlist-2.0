import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { 'server-only': new URL('./src/test/empty.ts', import.meta.url).pathname } },
  test: { include: ['src/**/*.test.ts'], env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:54329/harbourly_test' } },
});
