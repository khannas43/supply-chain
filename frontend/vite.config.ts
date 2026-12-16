import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { credibleSamples } from './vite.credibl.mjs'

export default defineConfig({
  plugins: [react(), credibleSamples()],
  server: {
    port: 5180,
    strictPort: true,
    // the API from `docker compose up`, so the dev server can use it later
    proxy: { '/api': 'http://127.0.0.1:8100' },
  },
})
