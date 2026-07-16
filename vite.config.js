import { defineConfig } from 'vite';

// Dev: `npm run dev` boots the ws relay (server/relay.mjs) on :8080 via concurrently,
// and Vite on :5173. The client connects to the relay directly (ws://localhost:8080 in dev,
// or wss://<host> / ?server=... in prod). Build output is a static bundle in dist/.
export default defineConfig({
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
    sourcemap: false,
  },
});
