import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['services/api/src/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
      reporter: ['text', 'html'],
      thresholds: { lines: 60 },
    },
  },
});
