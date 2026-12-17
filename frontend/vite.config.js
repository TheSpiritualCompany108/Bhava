import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5180,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
      // local stand-in for the production /meta-feed.xml rewrite (see vercel.json)
      "/meta-feed.xml": { target: "http://localhost:5000" },
    },
  },
})
