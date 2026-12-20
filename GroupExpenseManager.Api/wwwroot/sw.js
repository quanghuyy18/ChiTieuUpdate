// Service Worker for ChiTieu Nhom PWA
// Only caches static application shell; NEVER caches /api/ or /uploads/ financial data.

const CACHE_VERSION = 'chitieu-shell-v14';
const STATIC_SHELL_URLS = [
    './',
    './index.html',
    './login.html',
    './change-password.html',
    './settlements.html',
    './groups.html',
    './users.html',
    './history.html',
    './manifest.webmanifest',
    './css/style.css?v=23',
    './js/config.js?v=3',
    './js/auth.js?v=2',
    './js/login.js?v=1',
    './js/change-password.js?v=1',
    './js/app.js?v=19',
    './js/settlements.js?v=10',
    './js/groups.js?v=9',
    './js/users.js?v=7',
    './js/history.js?v=3',
    './js/pwa.js?v=2',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-512-maskable.png',
    './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then((cache) => cache.addAll(STATIC_SHELL_URLS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys
                    .filter((key) => key.startsWith('chitieu-shell-') && key !== CACHE_VERSION)
                    .map((oldKey) => caches.delete(oldKey))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;

    if (request.method !== 'GET') {
        return;
    }

    const url = new URL(request.url);

    // Only handle same-origin static shell requests (external Render API / Cloudinary bypass cache)
    if (url.origin !== self.location.origin) {
        return;
    }

    // Never cache local API responses or uploaded receipt images
    if (url.pathname.includes('/api/') || url.pathname.includes('/uploads/')) {
        return;
    }

    // Icons and manifest can use Cache-First for instant standalone launch
    if (url.pathname.includes('/icons/') || url.pathname.endsWith('/manifest.webmanifest')) {
        event.respondWith(
            caches.match(request).then((cached) => {
                if (cached) return cached;
                return fetch(request).then((response) => {
                    if (response && response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
                    }
                    return response;
                });
            })
        );
        return;
    }

    // HTML, CSS, JS: Network-First bypassing HTTP disk cache so UI updates immediately
    event.respondWith(
        fetch(request, { cache: 'no-store' })
            .then((response) => {
                if (response && response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
                }
                return response;
            })
            .catch(async () => {
                const cached = await caches.match(request, { ignoreSearch: false })
                    || await caches.match(request, { ignoreSearch: true });
                if (cached) return cached;

                if (request.mode === 'navigate') {
                    const fallbackPage = await caches.match('./');
                    if (fallbackPage) return fallbackPage;
                    return new Response(
                        '<!DOCTYPE html><html lang="vi"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ChiTiêu Nhóm - Ngoại tuyến</title><body style="font-family:system-ui,sans-serif;background:#f6f1ff;color:#1e1b2e;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;"><div><h2 style="color:#6d28d9;margin-bottom:8px;">Không có kết nối mạng</h2><p style="color:#6b6384;">Vui lòng kiểm tra Wi-Fi hoặc 4G rồi thử tải lại ứng dụng ChiTiêu Nhóm.</p></div></body></html>',
                        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
                    );
                }

                return new Response('', { status: 503, statusText: 'Offline' });
            })
    );
});
