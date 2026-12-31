import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { readFile, writeFile } from 'node:fs/promises';
import { loadEnv } from 'vite';

const env = loadEnv(process.env.NODE_ENV === 'production' ? 'production' : 'development', process.cwd(), '');
const apiProxyTarget = env.VITE_API_PROXY_TARGET || 'http://localhost:5100';

// Astro writes root-relative asset URLs (/assets/...). The dashboard is a
// single index.html, so rewriting them to ./assets/... is enough to make the
// build portable; scripts load their chunks relative to themselves already.
function relativeAssets() {
  return {
    name: 'acore-dash:relative-assets',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const file = new URL('index.html', dir);
        const html = await readFile(file, 'utf8');
        await writeFile(file, html.replaceAll('"/assets/', '"./assets/'));
      }
    }
  };
}

export default defineConfig({
  output: 'static',
  // One static page; the app routes with #/page hashes. Asset URLs are made
  // relative after the build (see relativeAssets) so dist/ also works from a
  // sub-path such as a GitHub Pages project site or an unpacked release zip.
  build: {
    assets: 'assets',
    inlineStylesheets: 'never'
  },
  integrations: [react(), relativeAssets()],
  devToolbar: { enabled: false },
  server: { host: true, port: 5173 },
  vite: {
    // Astro gives the page only PUBLIC_ variables. This one is the default API address.
    envPrefix: ['PUBLIC_', 'VITE_API_BASE'],
    server: {
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, '')
        }
      }
    }
  }
});
