import './bootstrap';
import '../css/app.css';

import { createApp, h } from 'vue';
import { createInertiaApp, router } from '@inertiajs/vue3';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { createPinia } from 'pinia';
import i18n from '@/i18n/index.js';

// Skip service worker on localhost to avoid stale chunk issues during development.
// Production builds (served from real domain) get full PWA functionality.
const isLocalhost = ['localhost', '127.0.0.1', ''].includes(window.location.hostname);

if (isLocalhost) {
    navigator.serviceWorker?.getRegistrations()
        .then(regs => regs.forEach(r => r.unregister()))
        .catch(() => {});
} else if ('serviceWorker' in navigator) {
    // Registered by hand rather than through virtual:pwa-register because the
    // worker is served from the root, not from the build directory. It claims
    // the whole site simply by living there. skipWaiting and clientsClaim are
    // set inside the worker, so a new version takes over on the next load.
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/app-sw.js', { scope: '/' })
            .then(registration => {
                console.info('[pwa] service worker registered, scope:', registration.scope);
            })
            .catch(error => {
                console.error('[pwa] service worker registration failed', error);
            });
    });
}

/*
 * A tap that finds no network becomes a full page load.
 *
 * Inertia drops a visit that fails and leaves the person on the same screen
 * with no sign of why. As a page load the worker gets to answer it: with the
 * saved document if there is one, or with the offline outline. Only for reads,
 * and only with a worker in charge, or the browser's error page would answer.
 */
let currentVisit = null;

router.on('start', (event) => { currentVisit = event.detail.visit; });
router.on('finish', () => { currentVisit = null; });
router.on('networkError', (event) => {
    const visit = currentVisit;

    if (!visit || visit.method !== 'get' || visit.async || visit.prefetch) return;
    if (!navigator.serviceWorker?.controller) return;

    event.preventDefault();
    window.location.assign(visit.url.href);
});

const appName = import.meta.env.VITE_APP_NAME || 'Repertorios';

createInertiaApp({
    title: (title) => (title ? `${title} — ${appName}` : appName),
    resolve: (name) =>
        resolvePageComponent(
            `./Pages/${name}.vue`,
            import.meta.glob('./Pages/**/*.vue'),
        ),
    setup({ el, App, props, plugin }) {
        createApp({ render: () => h(App, props) })
            .use(plugin)
            .use(createPinia())
            .use(i18n)
            .mount(el);
    },
    progress: {
        color: '#4F46E5',
    },
});
