import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'lucide-react'],
          'vendor-three': ['three', '@react-three/fiber', '@react-three/drei'],
          'vendor-physics': ['@react-three/rapier', '@dimforge/rapier3d-compat'],
          'vendor-fx': ['@react-three/postprocessing', 'postprocessing'],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
