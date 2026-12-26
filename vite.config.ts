import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base relativa: funciona en localhost, en usuario.github.io/repo/ y en un dominio propio
export default defineConfig({ base: './', worker: { format: 'es' }, plugins: [react()], build: { chunkSizeWarningLimit: 1500 } })
