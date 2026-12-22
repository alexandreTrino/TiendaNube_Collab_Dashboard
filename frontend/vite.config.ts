import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Modo "demo": compila una versión autónoma con datos de demostración (sin backend).
export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? './' : '/',
  plugins: [react(), tailwindcss()],
  define: { __DEMO__: JSON.stringify(mode === 'demo') },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3000' },
    fs: { allow: ['..'] },
  },
  build: { chunkSizeWarningLimit: 1200 },
}));
