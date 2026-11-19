import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const server = `http://localhost:${process.env.PORT ?? 3100}`;

/** In dev, /o/<token> is served by the overlay entry (in production the server does this). */
const overlayRoute: Plugin = {
  name: 'overlay-route',
  configureServer(s) {
    s.middlewares.use((req, _res, next) => {
      if (req.url?.startsWith('/o/')) req.url = '/overlay.html';
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), overlayRoute],
  server: {
    port: 5173,
    proxy: {
      '/api': server,
      '/avatar': server,
      '/socket.io': { target: server, ws: true },
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        overlay: resolve(import.meta.dirname, 'overlay.html'),
      },
    },
  },
});
