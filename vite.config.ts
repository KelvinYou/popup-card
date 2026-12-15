import { defineConfig } from 'vite';

export default defineConfig({
  // absolute paths: /c/<slug> is a rewrite of /card/, so relative URLs would break there
  base: '/',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        landing: new URL('./index.html', import.meta.url).pathname,
        create: new URL('./create/index.html', import.meta.url).pathname,
        card: new URL('./card/index.html', import.meta.url).pathname,
      },
    },
  },
  worker: { format: 'es' },
});
