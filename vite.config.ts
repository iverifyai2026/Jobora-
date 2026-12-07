import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The preview hostname changes per chat/VM, so allow it through an env var
// rather than hard-coding a hostname into the repo.
const allowedHosts = (process.env.VITE_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean)

export default defineConfig({
  plugins: [react()],
  build: {
    // MapLibre is large but changes rarely, so keep it in its own cacheable chunk.
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('maplibre-gl') ? 'maplibre' : undefined),
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts,
    // The read API (npm run api) owns the database; the map only sees /api.
    proxy: {
      '/api': {
        target: process.env.JOBORA_API_TARGET ?? 'http://127.0.0.1:8787',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
