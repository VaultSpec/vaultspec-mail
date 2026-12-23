import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Local: Cloud and the Mail API behind the dev server, so the page talks to its own origin (no CORS)
const CLOUD = process.env.CLOUD_API_URL ?? 'http://127.0.0.1:8095'
const MAIL = process.env.MAIL_API_URL ?? 'http://127.0.0.1:8097'

export default defineConfig({
  plugins: [react()],
  // Two pages: the product page at / (static HTML) and the mail app at /app/
  build: { rollupOptions: { input: { home: 'index.html', app: 'app/index.html' } } },
  server: {
    port: 5190, strictPort: true,
    proxy: {
      '/cloud': { target: CLOUD, changeOrigin: true, rewrite: (p) => p.replace(/^\/cloud/, '') },
      '/mail-api': { target: MAIL, changeOrigin: true, rewrite: (p) => p.replace(/^\/mail-api/, '') },
    },
  },
})
