import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    // Même alias que tsconfig.json : '@/lib/auth' → src/lib/auth.ts
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Secrets factices : les tests ne lisent jamais le vrai .env.
    env: {
      JWT_SECRET: 'test-jwt-secret',
      REPORT_INTEGRITY_SECRET: 'test-integrity-secret',
      ADMIN_SECRET: 'test-admin-secret',
    },
  },
})
