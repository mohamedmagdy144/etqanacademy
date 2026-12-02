import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // This repository is published as a GitHub Pages project site.
  base: '/etqanacademy/',
  plugins: [react()],
  test: { include: ['tests/**/*.test.ts'] },
});
