import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const STORE_VERSION_FALLBACK = '7.0.187'

/** `public/version.json` is the live version. `store` stays at the last uploaded binary. */
function versionJsonPlugin() {
  return {
    name: 'cinemastro-version-json',
    buildStart() {
      const root = process.cwd()
      const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
      const dest = path.join(root, 'public', 'version.json')
      let store = STORE_VERSION_FALLBACK
      try {
        const prev = JSON.parse(readFileSync(dest, 'utf8'))
        if (typeof prev.store === 'string' && prev.store.trim()) store = prev.store.trim()
      } catch {
        /* first write */
      }
      writeFileSync(dest, `${JSON.stringify({ version: pkg.version, store }, null, 2)}\n`)
    },
  }
}

/** Serve `index.html` for `/privacy`, `/terms`, `/about` so dev matches production SPA routing. */
function spaLegalRoutesPlugin() {
  const paths = new Set(['/privacy', '/terms', '/about']);
  return {
    name: 'spa-legal-routes',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const raw = req.url?.split(/[?#]/)[0] ?? '';
        if (paths.has(raw)) {
          const qs = req.url?.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
          req.url = '/' + qs;
        }
        next();
      });
    },
  };
}

const capacitorBuild = process.env.VITE_CAPACITOR_BUILD === 'true'

export default defineConfig({
  /** Capacitor bundled WebView needs relative paths; Vercel/web SPA needs `/` so `/join/:token` loads `/assets/*`. */
  base: capacitorBuild ? './' : '/',
  plugins: [react(), spaLegalRoutesPlugin(), versionJsonPlugin()],
  server: {
    proxy: {
      '/tmdb-images': {
        target: 'https://image.tmdb.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/tmdb-images/, ''),
      },
    },
  },
})