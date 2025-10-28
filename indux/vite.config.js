// vite.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // 🔥 Important: sab API calls '/api' se karo — yeh proxy remote ko hit karega.
      '/api': {
        target: 'https://full-ai-inventory.onrender.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
        // secure: false, // (https self-signed ho to enable karte, Render pe normal https hai — not needed)
      },
    },
  },
})
