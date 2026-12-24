import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2023', chunkSizeWarningLimit: 2500, license: { fileName: 'licenses.md' } },
  // the balance tests play hundreds of whole games: on a busy computer that takes longer than the usual five seconds
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
});
