import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2023', chunkSizeWarningLimit: 2500, license: { fileName: 'licenses.md' } },
  test: { include: ['tests/**/*.test.ts'] },
});
