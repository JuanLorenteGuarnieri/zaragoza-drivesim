import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolveBase } from './scripts/resolve-base.mjs';

// Despliegue en https://USUARIO.github.io/REPO/ (base = /REPO/) o dominio propio (VITE_BASE=/).
export default defineConfig({
  base: resolveBase(),
  plugins: [react()],
  worker: { format: 'es' },
  build: { target: 'es2022', sourcemap: true },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    passWithNoTests: true,
  },
});
