/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { existsSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// The repo version (bumped on every commit). Docker builds see only this folder, so the deploy passes it as APP_VERSION.
const versionFile = new URL('../../version.txt', import.meta.url)
process.env.VITE_APP_VERSION ??= process.env.APP_VERSION || (existsSync(versionFile) ? readFileSync(versionFile, 'utf8').trim() : 'dev')

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // The app calls /api/*; in dev it goes to the backend on :3001 with the prefix kept (the API serves under /api).
    proxy: { '/api': 'http://localhost:3001', '/f': 'http://localhost:3001' },
  },
  test: { environment: 'jsdom', setupFiles: ['./src/test-setup.ts'] },
})
