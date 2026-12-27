import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const apiTarget = process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3000';
const wsTarget = process.env.VITE_WS_PROXY_TARGET || apiTarget.replace(/^http/, 'ws');

function apiProxyErrorHandler(_error, _req, res) {
  if (typeof res?.writeHead === 'function' && typeof res?.end === 'function') {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
    }
    res.end(JSON.stringify({ error: 'Upstream service unavailable' }));
  }
}

function wsProxyErrorHandler(_error, _req, socket) {
  if (typeof socket?.destroy === 'function') socket.destroy();
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: false,
        configure(proxy) {
          proxy.on('error', apiProxyErrorHandler);
        },
      },
      '/ws': {
        target: wsTarget,
        ws: true,
        changeOrigin: false,
        configure(proxy) {
          proxy.on('error', wsProxyErrorHandler);
        },
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
  },
});
