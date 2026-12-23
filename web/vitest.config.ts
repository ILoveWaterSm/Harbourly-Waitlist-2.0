import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname, 'server-only': new URL('./src/test/empty.ts', import.meta.url).pathname } },
  // The files share one database, and the timed job touches all of it.
  test: { fileParallelism: false, include: ['src/**/*.test.ts'], env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:54329/harbourly_test' } },
});
