/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // The app calls /api/*; in dev it goes to the backend on :3001 with the prefix kept (the API serves under /api).
    proxy: { '/api': 'http://localhost:3001' },
  },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] },
})
