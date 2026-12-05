// config.js - Shared API base URL configuration for localhost and GitHub Pages
(function () {
    const isLocalHost = window.location.hostname === 'localhost'
        || window.location.hostname === '127.0.0.1';

    // Render backend URL
    const RENDER_API_URL = 'https://chitieuupdate.onrender.com';

    const apiBaseUrl = isLocalHost
        ? ''
        : RENDER_API_URL.replace(/\/+$/, '');

    window.APP_CONFIG = {
        API_BASE_URL: apiBaseUrl
    };

    window.buildApiUrl = function (path) {
        const normalized = path.startsWith('/') ? path : `/${path}`;
        return `${apiBaseUrl}${normalized}`;
    };

    window.resolveMediaUrl = function (path) {
        if (!path) return '';
        if (/^(https?:)?\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) {
            return path;
        }
        if (path.startsWith('/uploads/')) {
            return `.${path}`;
        }
        const normalized = path.startsWith('/') ? path : `/${path}`;
        return `${apiBaseUrl}${normalized}`;
    };
})();
