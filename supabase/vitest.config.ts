import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['tests/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    coverage: {
      provider: 'v8',
      // Business logic of the Edge Functions. The per-function index.ts files and deps.ts only wire
      // real services (Deno.serve, Supabase client, env) and are covered by type checking + the live smoke test.
      include: ['functions/_shared/**/*.ts'],
      exclude: ['functions/_shared/deps.ts'],
      reporter: ['text-summary', 'html'],
      // CI fails below these floors (current: ~98 % statements, ~82 % branches).
      thresholds: { statements: 95, branches: 80, functions: 90, lines: 95 },
    },
  },
});
