import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

const apiTarget = process.env.VITE_REINS_API_URL || 'http://127.0.0.1:4960';

export default defineConfig({
  plugins: [react()],
  root: 'src/client',
  publicDir: '../../public',
  build: {
    outDir: '../../dist/client',
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@/types': resolve(__dirname, 'src/types'),
      // LikeC4's layout uses graphology, which extends Node's EventEmitter.
      'node:events': resolve(__dirname, 'node_modules/events/events.js'),
    },
    // @likec4/diagram pins its own React version; one copy must render everything.
    dedupe: ['react', 'react-dom'],
  },
  css: {
    postcss: './postcss.config.js',
  },
  server: {
    port: 5173,
    proxy: {
      '^(/r/[^/]+)?/api/': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
});
