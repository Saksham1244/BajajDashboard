import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://192.168.1.7:5000',
        changeOrigin: true,
        secure: false,
      }
    }
  }
})

  // target: 'http://127.0.0.1:5000'
