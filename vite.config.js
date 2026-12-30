import { defineConfig } from 'vite';
import laravel from 'laravel-vite-plugin';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import { sep } from 'node:path';

export default defineConfig({
    plugins: [
        laravel({
            input: ['resources/css/app.css', 'resources/js/app.js'],
            refresh: true,
        }),
        vue({
            template: {
                transformAssetUrls: {
                    base: null,
                    includeAbsolute: false,
                },
            },
        }),
        tailwindcss(),
        VitePWA({
            registerType: 'autoUpdate',
            injectRegister: null,
            // The app lives at / but the build output sits under /build/, and a
            // worker may only control pages inside its own directory. Rather
            // than asking the server for a wider scope through a header — which
            // any cache or proxy in between can drop — the finished worker is
            // copied to the document root, where '/' is simply where it lives.
            scope: '/',
            filename: 'app-sw.js',
            includeAssets: ['favicon.ico', 'icons/*.png'],
            manifest: {
                name: 'Repertorios App',
                short_name: 'Repertorios App',
                description: 'Worship band repertoire platform',
                lang: 'es',
                theme_color: '#4F46E5',
                background_color: '#ffffff',
                display: 'standalone',
                orientation: 'portrait',
                scope: '/',
                start_url: '/dashboard',
                icons: [
                    {
                        src: '/icons/icon-192x192.png?v=2',
                        sizes: '192x192',
                        type: 'image/png',
                    },
                    {
                        src: '/icons/icon-512x512.png?v=2',
                        sizes: '512x512',
                        type: 'image/png',
                    },
                    {
                        src: '/icons/maskable-192x192.png?v=2',
                        sizes: '192x192',
                        type: 'image/png',
                        purpose: 'maskable',
                    },
                    {
                        src: '/icons/maskable-512x512.png?v=2',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'maskable',
                    },
                ],
            },
            workbox: {
                // Push handling lives in public/push-sw.js so the generated
                // worker keeps its precaching and auto-update untouched.
                // offline-sw.js holds what a page answers with when it is
                // neither reachable nor cached.
                importScripts: ['/push-sw.js', '/offline-sw.js'],
                // The worker is served from the root, so nothing inside it can
                // be relative to /build/ any more: the runtime goes inline
                // instead of a sibling chunk, and precache URLs get the prefix
                // they would otherwise have inherited from their location.
                inlineWorkboxRuntime: true,
                // Every precached URL must be absolute, because the worker no
                // longer sits next to the files it caches. This runs last, so
                // it also catches manifest.webmanifest, which the plugin adds
                // after modifyURLPrefix has already been applied.
                manifestTransforms: [
                    (entries) => ({
                        manifest: entries.map((entry) => (
                            entry.url.startsWith('/')
                                ? entry
                                : { ...entry, url: `/build/${entry.url}` }
                        )),
                        warnings: [],
                    }),
                ],
                clientsClaim: true,
                skipWaiting: true,
                cleanupOutdatedCaches: true,
                navigateFallback: null,
                globPatterns: ['**/*.{js,css,ico,png,svg}'],
                // The PDF writer is half a megabyte and belongs to one button
                // in the platform panel. Precaching it would make every phone
                // in every band carry it to open a setlist.
                globIgnores: ['**/jspdf-*.js'],
                runtimeCaching: [
                    {
                        /*
                         * Pages, for a room with wifi and no internet.
                         *
                         * That is not the same as being offline: navigator.onLine
                         * stays true and requests hang until TCP gives up, which
                         * can be half a minute. Three seconds and we serve what we
                         * have — on a working connection nobody notices, and in the
                         * church nobody waits.
                         *
                         * The document and the Inertia payload for one URL need
                         * separate keys. `Vary: X-Inertia` is not enough: Chrome
                         * keeps one entry per URL, so whichever was saved last
                         * replaced the other.
                         */
                        urlPattern: ({ url, request, sameOrigin }) =>
                            sameOrigin
                            && request.method === 'GET'
                            && !url.pathname.startsWith('/build/')
                            && !url.pathname.startsWith('/storage/')
                            // The health check decides whether there IS a
                            // network. Cached, it would always say yes.
                            && url.pathname !== '/up'
                            // The platform panel reads every band on the
                            // service. Cached, an administrator's phone would
                            // keep copies of all of it, and a page meant to
                            // show today's numbers would show last week's.
                            && !url.pathname.startsWith('/admin'),
                        handler: 'NetworkFirst',
                        options: {
                            cacheName: 'pages-cache',
                            networkTimeoutSeconds: 3,
                            expiration: {
                                // Two per screen: document and payload.
                                maxEntries: 160,
                                maxAgeSeconds: 60 * 60 * 24 * 30,
                            },
                            // Only a real answer is worth keeping: a redirect or
                            // an error page would be served back as though it
                            // were the screen someone asked for.
                            cacheableResponse: { statuses: [200] },
                            // Defined in public/offline-sw.js. These functions
                            // are copied into the worker as text, so they can
                            // only reach what is global there.
                            plugins: [
                                {
                                    cacheKeyWillBeUsed: (params) => self.pageCacheKey(params),
                                    cachedResponseWillBeUsed: (params) => self.offlinePage(params),
                                },
                            ],
                        },
                    },
                    {
                        urlPattern: /^https:\/\/fonts\.bunny\.net\/.*/i,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'bunny-fonts-cache',
                            expiration: {
                                maxEntries: 10,
                                maxAgeSeconds: 60 * 60 * 24 * 365,
                            },
                            cacheableResponse: { statuses: [0, 200] },
                        },
                    },
                ],
            },
            devOptions: {
                enabled: false,
            },
        }),
    ],
    build: {
        rollupOptions: {
            output: {
                /*
                 * Everything the PDF writer drags in, under one prefix.
                 *
                 * jsPDF lazily pulls html2canvas, canvg and dompurify for
                 * doc.html(), which nothing here calls. Left to themselves
                 * they land in chunks named after their entry file and get
                 * precached — four hundred kilobytes on every phone for a
                 * feature none of them can reach. Naming them keeps them out
                 * of the worker's net without merging them into jsPDF, where
                 * they would be downloaded by whoever does press the button.
                 */
                manualChunks(id) {
                    const path = id.split(sep).join('/');

                    // The few lines every lazy import goes through. Rollup
                    // had placed them inside the jsPDF chunk, so every screen
                    // needed that file to start — and it is not precached,
                    // which left the whole app blank with no signal.
                    if (path.includes('vite/preload-helper') || path.includes('commonjsHelpers')) {
                        return 'runtime';
                    }

                    for (const dep of ['jspdf', 'html2canvas', 'canvg', 'dompurify']) {
                        if (path.includes(`node_modules/${dep}/`)) {
                            return dep === 'jspdf' ? 'jspdf' : `jspdf-${dep}`;
                        }
                    }
                },
            },
        },
    },
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./resources/js', import.meta.url)),
        },
    },
});
