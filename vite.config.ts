import { defineConfig, type Plugin } from 'vite';

/** Dev/preview twin of the vercel.json rewrite: /c/<slug> serves the card page. */
const shortLinks = (): Plugin => {
  const mw = (req: { url?: string }, _res: unknown, next: () => void) => {
    if (req.url && /^\/c\/[A-Za-z0-9]{10}\/?(\?|$)/.test(req.url)) req.url = '/card/index.html' + (req.url.split('?')[1] ? '?' + req.url.split('?')[1] : '');
    next();
  };
  return { name: 'short-links', configureServer: s => void s.middlewares.use(mw), configurePreviewServer: s => void s.middlewares.use(mw) };
};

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
  plugins: [shortLinks()],
  worker: { format: 'es' },
});
