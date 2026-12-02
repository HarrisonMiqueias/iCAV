import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Vite na porta 5173. O servidor Socket.io roda separado na 3001.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true, // permite abrir em outro dispositivo da rede local
  },
})
