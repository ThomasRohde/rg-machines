import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { reviewPreview } from './scripts/review-preview.ts'

export default defineConfig({
  base: './',
  plugins: [react(), reviewPreview()],
  worker: { format: 'es' },
  // Each physics suite runs several complete fixed-step worlds. Limit
  // concurrent simulations so each test stays within its time budget.
  test: { include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'tests/**/*.test.mjs'], maxWorkers: 4 },
  build: { target: 'es2022', license: { fileName: 'THIRD-PARTY-NOTICES.md' } },
})
