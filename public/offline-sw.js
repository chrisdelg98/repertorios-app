/* eslint-env serviceworker */
/**
 * How pages are kept, and what answers when there is no network and no copy.
 *
 * Imported by the generated worker (see `workbox.importScripts` in
 * vite.config.js), which calls these from its page cache. Without the fallback
 * the browser shows its own error screen, and an installed app has no address
 * bar to get out of that with.
 */

/**
 * Documents keep their own URL; Inertia payloads get a marked one.
 *
 * Chrome stores one entry per URL whatever `Vary` says, so under a shared key
 * the payload replaced the document and a cold launch found nothing.
 */
self.pageCacheKey = async ({ request }) => {
    if (!request.headers.has('X-Inertia')) return request;

    const url = new URL(request.url);
    url.searchParams.set('__payload', '1');

    return url.href;
};

/** Long enough for a slow connection, short enough to beat a hanging one. */
const OFFLINE_PROBE_MS = 3000;

async function serverAnswers() {
    if (self.navigator.onLine === false) return false;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OFFLINE_PROBE_MS);

    try {
        const response = await fetch('/up', { cache: 'no-store', credentials: 'omit', signal: controller.signal });
        return response.ok;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Called with whatever the cache held for a request: when the network failed,
 * or when it has kept us waiting for three seconds.
 */
self.offlinePage = async ({ cacheName, request, cachedResponse }) => {
    const isDocument = request.mode === 'navigate';
    const cache = await caches.open(cacheName);
    const dashboard = isDocument
        ? await cache.match(new Request('/dashboard', { headers: { Accept: 'text/html' } }))
        : undefined;

    // The root only ever redirects a signed-in person to their dashboard, and
    // redirects are not cached. It wins over a cached copy of the root too:
    // that copy is the landing page, from before they signed in.
    if (dashboard && new URL(request.url).pathname === '/') return dashboard;

    if (cachedResponse) return cachedResponse;

    // Slow is not offline. While the server answers, keep waiting for it.
    if (await serverAnswers()) return undefined;

    // A tap inside the app: fail now instead of when TCP gives up. app.js
    // turns the failure into a full page load, which lands below.
    if (!isDocument) return Response.error();

    return new Response(offlineHtml(Boolean(dashboard)), {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
};

/**
 * The outline of a screen, self-contained: no stylesheet or script of the
 * build can be assumed to be on the device.
 *
 * The tabs are left out when there is no dashboard saved, which is somebody
 * who is not signed in.
 */
function offlineHtml(withTabs) {
    const tabs = withTabs
        ? `<nav>
            <a href="/dashboard" data-t="home"></a>
            <a href="/services" data-t="services"></a>
            <a href="/calendar" data-t="calendar"></a>
            <a href="/songs" data-t="songs"></a>
        </nav>`
        : '';

    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#4F46E5">
<title>Repertorios App</title>
<style>
*{box-sizing:border-box;margin:0}
body{font-family:'Instrument Sans',system-ui,sans-serif;background:#f8fafc;color:#0f172a;min-height:100vh}
header{height:56px;background:#fff;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;padding:0 16px}
main{max-width:768px;margin:0 auto;padding:16px 16px 96px;display:grid;gap:16px}
.note{background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:14px 16px;color:#78350f;font-size:14px;line-height:1.45}
.note strong{display:block;font-size:15px}
button{margin-top:10px;font:inherit;font-weight:600;color:#fff;background:#4f46e5;border:0;border-radius:8px;padding:10px 16px}
button:disabled{opacity:.6}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:16px;display:grid;gap:12px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.b{background:#e2e8f0;border-radius:8px;height:14px;animation:p 1.6s ease-in-out infinite}
@keyframes p{50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){.b{animation:none}}
nav{position:fixed;inset:auto 0 0;background:#fff;border-top:1px solid #e2e8f0;display:flex;padding-bottom:env(safe-area-inset-bottom)}
nav a{flex:1;text-align:center;padding:22px 4px;font-size:13px;font-weight:600;color:#475569;text-decoration:none}
nav a[aria-current]{color:#4f46e5}
</style>
</head>
<body>
<header aria-hidden="true"><div class="b" style="width:140px;height:18px"></div><div class="b" style="width:32px;height:32px;border-radius:50%"></div></header>
<main>
    <div class="note" role="status"><strong data-t="title"></strong><span data-t="body"></span><br><button type="button" data-t="retry"></button></div>
    <div aria-hidden="true" style="display:grid;gap:16px">
        <div class="b" style="width:55%;height:22px"></div>
        <div class="b" style="height:150px;border-radius:16px"></div>
        <div class="card"><div class="b" style="width:70%"></div><div class="b" style="width:45%"></div></div>
        <div class="card"><div class="b" style="width:60%"></div><div class="b" style="width:35%"></div></div>
        <div class="two"><div class="b" style="height:84px;border-radius:16px"></div><div class="b" style="height:84px;border-radius:16px"></div></div>
    </div>
</main>
${tabs}
<script>
(function () {
    var text = {
        es: { title: 'Sin conexión', body: 'Esta pantalla no está guardada en este dispositivo. Se cargará sola cuando vuelva el internet.', retry: 'Reintentar', home: 'Inicio', services: 'Servicios', calendar: 'Calendario', songs: 'Canciones' },
        en: { title: 'No connection', body: 'This screen is not saved on this device. It will load by itself when the internet is back.', retry: 'Try again', home: 'Home', services: 'Services', calendar: 'Calendar', songs: 'Songs' }
    };
    var saved = null;
    try { saved = localStorage.getItem('locale'); } catch (e) {}
    var lang = text[saved] ? saved : (/^es/i.test(navigator.language) ? 'es' : 'en');
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(function (el) { el.textContent = text[lang][el.dataset.t]; });
    document.querySelectorAll('nav a').forEach(function (a) {
        if (a.pathname === location.pathname) a.setAttribute('aria-current', 'page');
    });

    var button = document.querySelector('button');
    button.onclick = function () { button.disabled = true; location.reload(); };

    // Ask the server rather than trust the 'online' event, which fires for
    // wifi with no internet behind it.
    function check() {
        var c = new AbortController();
        var t = setTimeout(function () { c.abort(); }, 3000);
        fetch('/up', { cache: 'no-store', credentials: 'omit', signal: c.signal })
            .then(function (r) { if (r.ok) location.reload(); })
            .catch(function () {})
            .finally(function () { clearTimeout(t); });
    }
    setInterval(check, 10000);
    window.addEventListener('online', check);
})();
</script>
</body>
</html>`;
}
