import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const license = readFileSync(new URL('./node_modules/ws/LICENSE', import.meta.url), 'utf8');

export default defineConfig({
  publicDir: false,
  ssr: { noExternal: ['ws'] },
  define: {
    'process.env.WS_NO_BUFFER_UTIL': 'true',
    'process.env.WS_NO_UTF_8_VALIDATE': 'true',
  },
  build: {
    ssr: 'server/relay.mjs',
    outDir: 'dist-server',
    rolldownOptions: {
      output: {
        format: 'cjs',
        entryFileNames: 'relay.cjs',
        banner: `/*! ws\n${license} */`,
      },
    },
  },
});
