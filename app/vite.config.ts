/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/ljubljana-airport/GoOpti-brnik-nov24/',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/vite-env.d.ts', 'src/api/supabase/**'],
      reporter: ['text-summary', 'html'],
      // CI fails below these floors (current: ~92 % statements, ~82 % branches).
      thresholds: { statements: 90, branches: 80, functions: 60, lines: 90 },
    },
  },
});
