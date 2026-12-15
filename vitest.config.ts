import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./apps/web/src', import.meta.url)),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      include: ['services/api/src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
      exclude: ['services/api/src/db/migrations/**', 'services/api/src/db/seeds/**', '**/*.d.ts'],
      reporter: ['text', 'html'],
      thresholds: { lines: 60 },
    },
  },
});
