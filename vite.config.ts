import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function disableHmrClientWsPlugin(): Plugin {
  let hmrDisabled = false;
  return {
    name: 'disable-hmr-client-ws',
    apply: 'serve',
    enforce: 'post',
    configResolved(config) {
      hmrDisabled = config.server.hmr === false || config.server.ws === false;
    },
    transform(code, id) {
      if (!hmrDisabled) return null;
      const normalized = id.replace(/\\/g, '/');
      if (normalized.endsWith('/vite/dist/client/client.mjs')) {
        const patched = code.replace(
          /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
          '/* HMR disabled: use synchronous no-op transport so HMR send() never throws or opens a WebSocket */\nconst transport = normalizeModuleRunnerTransport({ connect() {}, disconnect() {}, send() {} });'
        );
        if (patched !== code) {
          return { code: patched, map: null };
        }
      }
      return null;
    },
  };
}

export default defineConfig(() => {
  const disableHmr = process.env.DISABLE_HMR === 'true';

  return {
    plugins: [
      react(),
      tailwindcss(),
      disableHmrClientWsPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
        manifest: {
          id: '/',
          name: 'Legends of Equestria',
          short_name: 'EquestriaTCG',
          description: 'Collectible Card Game RPG inspired by the My Little Pony Kayou TCG and Equestria.',
          theme_color: '#14112b',
          background_color: '#0f0d22',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/api\//, /^\/ws\//, /^\/assets\//, /^\/sw\.js$/, /^\/registerSW\.js$/],
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,json,woff2}'],
          globIgnores: ['**/assets/published-cards/**'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/raw\.githubusercontent\.com\/lurych\/mlp-tcgcards\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'github-card-artwork-v1',
                expiration: { maxEntries: 1200, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: !disableHmr,
      ...(disableHmr ? { ws: false as const } : {}),
      watch: disableHmr
        ? null
        : {
            ignored: ['**/.data/**', '**/*.tmp', '**/dist/**'],
          },
    },
  };
});
