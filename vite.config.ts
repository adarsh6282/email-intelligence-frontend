import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const localServer = {
  host: '127.0.0.1',
  cors: false,
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: localServer,
  preview: localServer,
})
