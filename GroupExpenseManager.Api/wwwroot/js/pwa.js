// pwa.js - Service Worker registration for standalone PWA support
(function () {
    if (!('serviceWorker' in navigator)) return;

    window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js', { scope: './' })
            .catch(function (err) {
                console.warn('Service Worker registration skipped:', err);
            });
    });
})();
