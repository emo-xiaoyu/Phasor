import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('@xyflow/react')) return 'vendor-xyflow';
          if (id.includes('@xterm/')) return 'vendor-xterm';
          if (id.includes('gsap')) return 'vendor-gsap';
          if (id.includes('lucide-react')) return 'vendor-icons';
          if (
            id.includes('/motion/') ||
            id.includes('\\motion\\') ||
            id.includes('framer-motion')
          ) {
            return 'vendor-motion';
          }
          if (id.includes('/zod/') || id.includes('\\zod\\')) {
            return 'vendor-zod';
          }
          if (
            id.includes('react-dom') ||
            id.includes('/react/') ||
            id.includes('\\react\\') ||
            id.includes('scheduler')
          ) {
            return 'vendor-react';
          }
          return undefined;
        }
      }
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:4318',
      '/ws': {
        target: 'ws://127.0.0.1:4318',
        ws: true
      }
    }
  }
});
