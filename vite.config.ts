import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import { VitePWA } from 'vite-plugin-pwa';
import { cpSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { version } from './package.json';
import { buildDate, buildVersion } from './scripts/lib/build-version.mjs';
import { readFragments } from './scripts/lib/fragment-files.mjs';
import { userItems } from './scripts/lib/whats-new.mjs';

/**
 * Serves Excalidraw's fonts from our own host instead of esm.sh (#645): copies them into
 * `public/excalidraw/fonts` (gitignored) when the config loads, before Vite lists `public/`; `ExcalidrawLazy` points
 * `window.EXCALIDRAW_ASSET_PATH` there.
 */
const excalidrawFonts = () => ({
  name: 'excalidraw-fonts',
  config() {
    const from = 'node_modules/@excalidraw/excalidraw/dist/prod/fonts';
    const to = 'public/excalidraw/fonts';
    if (existsSync(from) && !existsSync(to)) cpSync(from, to, { recursive: true });
  },
});

/**
 * Tesseract's language data, which TuneTrace loads to read a card: copied into `public/` (gitignored) as
 * the fonts above, because the library asks for files with these names (`src/games/tunetrace/cardPhoto.ts`).
 */
const tesseractLanguages = () => ({
  name: 'tesseract-languages',
  config() {
    const version = '4.0.0_best_int';
    for (const language of ['eng', 'deu', 'fra']) {
      const file = `${version}/${language}.traineddata`;
      const from = `node_modules/@tesseract.js-data/${language}/${file}.gz`;
      // Still compressed, but the Android build would unpack and rename a file that ends with .gz
      const to = `public/tesseract/${file}`;
      if (existsSync(from) && !existsSync(to)) cpSync(from, to);
    }
  },
});

/**
 * `/.well-known/security.txt` (RFC 9116), where finders look for the private contact; the policy is `SECURITY.md`.
 * Written by the build because `Expires` is mandatory and less than a year ahead: every deploy renews it.
 */
const securityTxt = () => ({
  name: 'security-txt',
  apply: 'build' as const,
  generateBundle(this: {
    emitFile(file: { type: 'asset'; fileName: string; source: string }): void;
  }) {
    const expires = new Date(Date.now() + 360 * 24 * 60 * 60 * 1000);
    this.emitFile({
      type: 'asset',
      fileName: '.well-known/security.txt',
      source: [
        'Contact: https://github.com/suitably/LocalGameGalaxy/security/advisories/new',
        'Contact: mailto:support@nexumia.de',
        `Expires: ${expires.toISOString()}`,
        'Preferred-Languages: en, de',
        'Canonical: https://games.nexumia.de/.well-known/security.txt',
        'Policy: https://github.com/suitably/LocalGameGalaxy/blob/main/SECURITY.md',
        '',
      ].join('\n'),
    });
  },
});

/**
 * `virtual:unreleased-changes`: the user lines of the changelog fragments no release has collected yet,
 * so that What's New keeps up with the live site between two releases (#2503). A release build has none.
 */
const unreleasedChanges = () => {
  const id = 'virtual:unreleased-changes';
  return {
    name: 'unreleased-changes',
    resolveId: (source: string) => (source === id ? `\0${id}` : undefined),
    load: (resolved: string) =>
      resolved === `\0${id}`
        ? `export default ${JSON.stringify(userItems(readFragments(import.meta.dirname)))};`
        : undefined,
  };
};

/**
 * Names the build in `index.html`, where `src/lib/appVersion.ts` reads it. Never in the code: every
 * deploy would rename the entry chunk and all that import it (#2593, `npm run check:stable-build`).
 */
const buildInfo = () => ({
  name: 'build-info',
  transformIndexHtml() {
    // main deploys between releases, so a build in GitHub Actions also names its commit
    const info = {
      'app-version': buildVersion(import.meta.dirname, version, process.env.GITHUB_SHA),
      'app-build-date': buildDate(import.meta.dirname),
    };
    return Object.entries(info).map(([name, content]) => ({
      tag: 'meta',
      attrs: { name, content },
      injectTo: 'head' as const,
    }));
  },
});

/**
 * Parts of Excalidraw that hardly anybody needs: its texts in languages `ExcalidrawLazy` never asks for, and the
 * font subsetting (with its shared chunk EIO257PC), which only an export of a drawing with text uses. They go to
 * `assets/on-demand/`, which the service worker keeps on first use and does not precache (#2597). Only what its
 * importer can do without belongs there: `chunkReload.ts` does not reload the page for it. After an update
 * of Excalidraw `npm run check:precache-size` tells when one of them has a new name.
 */
const ON_DEMAND_MODULE =
  /\/@excalidraw\/excalidraw\/dist\/prod\/(subset-(worker|shared)\.chunk|chunk-EIO257PC|locales\/(?!en-|de-DE-|percentages-)[\w-]+)\.js$/;

/**
 * Chunks that change without a change of the app: the texts of What's New, by every changelog fragment
 * and release. Their names have no hash, or the entry chunk, which names them, would change as well
 * (#2593). Not in `assets/`: the service worker takes files there for hashed and would keep the old one.
 */
const chunkFileNames = ({
  facadeModuleId,
  moduleIds,
}: {
  facadeModuleId?: string | null;
  moduleIds: string[];
}) => {
  if (facadeModuleId?.endsWith('virtual:unreleased-changes')) return 'whats-new/unreleased.js';
  if (facadeModuleId?.endsWith('/src/lib/whatsNew/releases.json')) return 'whats-new/releases.js';
  if (moduleIds.length > 0 && moduleIds.every((id) => ON_DEMAND_MODULE.test(id))) {
    return 'assets/on-demand/[name]-[hash].js';
  }
  return 'assets/[name]-[hash].js';
};

// https://vite.dev/config/
export default defineConfig({
  server: {
    proxy: {
      '/api/steam': {
        target: 'https://api.steampowered.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/steam/, ''),
      },
    },
  },
  plugins: [
    excalidrawFonts(),
    tesseractLanguages(),
    securityTxt(),
    buildInfo(),
    unreleasedChanges(),
    react(),
    nodePolyfills({
      // Enable polyfills for specific globals and modules
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
    }),
    VitePWA({
      // A new build waits until the app loads it (`src/lib/appUpdate.ts`), never in a running game
      registerType: 'prompt',
      injectRegister: 'auto',
      includeAssets: ['nexumia-icon.svg', 'pwa/*.png'],
      manifest: {
        name: 'Nexumia',
        short_name: 'Nexumia',
        description: 'Local multiplayer party game collection.',
        theme_color: '#17141C',
        background_color: '#17141C',
        display: 'standalone',
        display_override: ['standalone', 'window-controls-overlay', 'minimal-ui'],
        start_url: '/',
        scope: '/',
        id: '/',
        orientation: 'any',
        categories: ['games', 'entertainment'],
        icons: [
          {
            src: '/pwa/android-chrome-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa/android-chrome-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa/maskable_icon.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/pwa/icon_full.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff,woff2,wasm}'],
        // Cached on first use, not precached: Excalidraw's fonts (13 MB, mostly CJK), its parts in
        // `ON_DEMAND_MODULE` and Tesseract, which TuneTrace loads to read a card (its language data is not
        // in `globPatterns`). Each is an exception to ADR-0016, which names them.
        globIgnores: [
          '**/assets/on-demand/**',
          '**/excalidraw/fonts/**',
          '**/assets/tesseract-core-*.js',
          '**/assets/worker.min-*.js',
        ],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin &&
              /\/(assets\/(tesseract-core-|worker\.min-)|tesseract\/)/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'text-recognition',
              expiration: { maxEntries: 10 },
            },
          },
          {
            urlPattern: ({ url }) => url.pathname.includes('/excalidraw/fonts/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'excalidraw-fonts',
              expiration: { maxEntries: 300 },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && url.pathname.includes('/assets/on-demand/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'on-demand-code',
              expiration: { maxEntries: 20 },
            },
          },
        ],
        // The first visit already runs from the cache, not only the next one
        clientsClaim: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//],
        importScripts: ['/sw-push.js'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5 MB
      },
      devOptions: {
        enabled: true,
      },
    }),
    {
      name: 'sourcemap-fallback',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && req.url.split('?')[0].endsWith('.map')) {
            // Return a valid empty sourcemap JSON to prevent browser devtools 404 warnings
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(JSON.stringify({ version: 3, file: '', sources: [], mappings: '' }));
          } else {
            next();
          }
        });
      },
    },
  ],
  resolve: {
    alias: {
      '@excalidraw/mermaid-to-excalidraw': fileURLToPath(
        new URL('./src/modules/drawing/noMermaid.ts', import.meta.url),
      ),
    },
    dedupe: ['react', 'react-dom', '@emotion/react', '@emotion/styled', 'react-router-dom'],
  },
  build: {
    rolldownOptions: {
      output: {
        chunkFileNames,
        // Vite 8 bundles with Rolldown: chunk groups replace the object form of `manualChunks` (#616)
        codeSplitting: {
          groups: [
            // React and the router
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
            },
            // Material-UI and Emotion
            {
              name: 'mui-vendor',
              test: /node_modules[\\/](@mui[\\/](material|icons-material|lab)|@emotion[\\/](react|styled))[\\/]/,
            },
            // Network libraries (Melodiq)
            {
              name: 'lib-network',
              test: /node_modules[\\/](bittorrent-tracker|@thaunknown[\\/]simple-peer)[\\/]/,
            },
            // Draws QR codes. The scanner (html5-qrcode) stays out: it loads when somebody scans (#2594)
            {
              name: 'lib-qrcode',
              test: /node_modules[\\/](qrcode|qrcode\.react)[\\/]/,
            },
            // Storage
            {
              name: 'lib-storage',
              test: /node_modules[\\/](dexie|dexie-react-hooks|lz-string)[\\/]/,
            },
          ],
        },
      },
    },
    // Increase chunk size warning limit (we're aware of large chunks)
    chunkSizeWarningLimit: 600,
    // Enable CSS code splitting
    cssCodeSplit: true,
    // minifier: Vite 8's default (Oxc)
  },
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    // No connection to a real server, no texts over HTTP (#2610).
    setupFiles: ['src/lib/testing/setup.ts'],
    // Bundled for tests so that `fakeRtc.ts` can replace the `webrtc-polyfill` they import.
    server: { deps: { inline: [/@thaunknown[\\/]simple-peer/, /bittorrent-tracker/] } },
    // Used by `npm run test:coverage`; `scripts/check-coverage.mjs` ratchets logic/, src/lib and src/modules (#850, #2611).
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.{test,spec}.{ts,tsx}',
        'src/**/*.d.ts',
        'src/games/wordle/data/**',
        'src/games/wordle/logic/allowedGuesses.ts',
        'src/games/imposter/logic/wordPairs_*.ts',
      ],
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: 'coverage',
    },
  },
});
