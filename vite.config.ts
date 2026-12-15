import { defineConfig } from 'vite';

/** Same rewrite as vercel.json, for `vite` and `vite preview`: /c/<slug> serves the card page. */
const shortLinks = {
  name: 'short-links',
  configureServer(server: { middlewares: { use: (fn: (req: { url?: string }, res: unknown, next: () => void) => void) => void } }) {
    server.middlewares.use((req, _res, next) => { if (/^\/c\/[^/?]+/.test(req.url ?? '')) req.url = '/card/index.html'; next(); });
  },
  configurePreviewServer(server: { middlewares: { use: (fn: (req: { url?: string }, res: unknown, next: () => void) => void) => void } }) {
    server.middlewares.use((req, _res, next) => { if (/^\/c\/[^/?]+/.test(req.url ?? '')) req.url = '/card/index.html'; next(); });
  },
};

export default defineConfig({
  plugins: [shortLinks],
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
