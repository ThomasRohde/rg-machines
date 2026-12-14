import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { reviewPreview } from './scripts/review-preview.ts'

export default defineConfig({
  base: './',
  plugins: [react(), reviewPreview()],
  worker: { format: 'es' },
  test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'tests/**/*.test.mjs'] },
  build: { target: 'es2022', license: { fileName: 'THIRD-PARTY-NOTICES.md' } },
})
