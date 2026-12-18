// auth.js - Shared authentication guard, fetch interceptor, header account bar, and toast notifications
(function () {
    const TOKEN_KEY = 'chitieu_jwt_token';
    let currentUserProfile = null;
    let authReadyPromise = null;

    function getToken() {
        try {
            return localStorage.getItem(TOKEN_KEY) || '';
        } catch {
            return '';
        }
    }

    function setToken(token) {
        try {
            if (token) {
                localStorage.setItem(TOKEN_KEY, token);
            } else {
                localStorage.removeItem(TOKEN_KEY);
            }
        } catch { }
    }

    function clearSession() {
        currentUserProfile = null;
        setToken('');
    }

    function escapeHtml(text) {
        if (text === null || text === undefined) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function isApiRequest(url) {
        if (!url) return false;
        const u = String(url);
        const base = (window.APP_CONFIG && window.APP_CONFIG.API_BASE_URL) || '';
        return u.startsWith('/api/') || (base && u.startsWith(`${base}/api/`));
    }

    function isPublicAuthEndpoint(url) {
        const u = String(url).toLowerCase();
        return u.includes('/api/auth/login') || u.includes('/api/auth/forgot-password/');
    }

    // Wrap global fetch once to attach Bearer token and handle 401/403 security redirects
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async function (input, init = {}) {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const options = { ...init };

        if (isApiRequest(url) && !isPublicAuthEndpoint(url)) {
            const token = getToken();
            const headers = new Headers(options.headers || (typeof input !== 'string' && input.headers) || {});
            if (token && !headers.has('Authorization')) {
                headers.set('Authorization', `Bearer ${token}`);
            }
            options.headers = headers;
        }

        const response = await nativeFetch(input, options);

        if (isApiRequest(url) && !isPublicAuthEndpoint(url)) {
            if (response.status === 401) {
                clearSession();
                if (!window.location.pathname.toLowerCase().endsWith('/login.html')) {
                    window.location.replace('./login.html');
                }
            } else if (response.status === 403) {
                try {
                    const cloned = response.clone();
                    const data = await cloned.json();
                    if (data && data.code === 'MUST_CHANGE_PASSWORD') {
                        if (!window.location.pathname.toLowerCase().endsWith('/change-password.html')) {
                            window.location.replace('./change-password.html');
                        }
                    } else if (data && data.code === 'ACCOUNT_LOCKED') {
                        clearSession();
                        if (!window.location.pathname.toLowerCase().endsWith('/login.html')) {
                            window.location.replace('./login.html?locked=1');
                        }
                    }
                } catch { }
            }
        }

        return response;
    };

    function showToast(message, type = 'success') {
        let container = document.getElementById('appToastContainer');
        if (!container) {
            container = document.createElement('div');
            container.id = 'appToastContainer';
            container.className = 'toast-container';
            document.body.appendChild(container);
        }

        const iconMap = {
            success: 'fa-circle-check',
            error: 'fa-circle-xmark',
            warning: 'fa-triangle-exclamation',
            info: 'fa-circle-info'
        };

        const toast = document.createElement('div');
        toast.className = `app-toast app-toast-${type}`;
        toast.innerHTML = `
            <i class="fa-solid ${iconMap[type] || iconMap.info}"></i>
            <span>${escapeHtml(message)}</span>
        `;
        container.appendChild(toast);

        requestAnimationFrame(() => toast.classList.add('is-visible'));

        setTimeout(() => {
            toast.classList.remove('is-visible');
            setTimeout(() => toast.remove(), 260);
        }, 3600);
    }

    function renderHeaderUserBar(user) {
        const headerInner = document.querySelector('.app-header .header-inner');
        if (!headerInner || !user) return;

        // Adjust Users nav tab label for regular User vs Admin
        const usersTab = headerInner.querySelector('a[href="./users.html"]');
        if (usersTab) {
            usersTab.innerHTML = user.role === 'Admin'
                ? '<i class="fa-solid fa-users-gear"></i> Người Dùng'
                : '<i class="fa-solid fa-user-circle"></i> Tài Khoản';
        }

        const existingBar = document.getElementById('headerUserBar');
        if (existingBar) existingBar.remove();

        const isAdmin = user.role === 'Admin';
        const bar = document.createElement('div');
        bar.id = 'headerUserBar';
        bar.className = 'header-user-bar';
        bar.innerHTML = `
            <div class="header-user-pill" title="${escapeHtml(user.name)} (@${escapeHtml(user.username)})">
                <span class="header-user-avatar">${escapeHtml((user.name || user.username || '?').charAt(0).toUpperCase())}</span>
                <div class="header-user-meta">
                    <span class="header-user-name">${escapeHtml(user.name)}</span>
                    <span class="header-user-sub">@${escapeHtml(user.username)} · <strong class="${isAdmin ? 'role-text-admin' : 'role-text-user'}">${escapeHtml(user.role)}</strong></span>
                </div>
            </div>
            <div class="header-user-actions">
                <button type="button" class="btn-header-icon btn-scroll-top" onclick="window.Auth.scrollToTop()" title="Về đầu trang" aria-label="Về đầu trang">
                    <i class="fa-solid fa-arrow-up"></i>
                </button>
                <a href="./change-password.html" class="btn-header-icon" title="Đổi mật khẩu">
                    <i class="fa-solid fa-key"></i>
                </a>
                <button type="button" class="btn-header-icon btn-header-logout" onclick="window.Auth.logout()" title="Đăng xuất">
                    <i class="fa-solid fa-right-from-bracket"></i>
                </button>
            </div>
        `;

        headerInner.appendChild(bar);
        ensureBackToTopFab();
    }

    function scrollToTop() {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function ensureBackToTopFab() {
        if (document.getElementById('backToTopFab')) return;
        const fab = document.createElement('button');
        fab.id = 'backToTopFab';
        fab.type = 'button';
        fab.className = 'back-to-top-fab';
        fab.title = 'Về đầu trang';
        fab.setAttribute('aria-label', 'Về đầu trang');
        fab.innerHTML = '<i class="fa-solid fa-arrow-up"></i>';
        fab.addEventListener('click', scrollToTop);
        document.body.appendChild(fab);

        const updateScrollState = () => {
            const y = window.scrollY || document.documentElement.scrollTop || 0;
            fab.classList.toggle('is-visible', y > 120);
            const header = document.querySelector('.app-header');
            if (header) header.classList.toggle('is-scrolled', y > 12);
        };
        window.addEventListener('scroll', updateScrollState, { passive: true });
        updateScrollState();
    }

    async function verifySession({ allowMustChangePassword = false } = {}) {
        const token = getToken();
        if (!token) {
            window.location.replace('./login.html');
            throw new Error('Not authenticated');
        }

        const res = await nativeFetch(window.buildApiUrl('/api/auth/me'), {
            headers: {
                'Authorization': `Bearer ${token}`
            },
            cache: 'no-store'
        });

        if (res.status === 401) {
            clearSession();
            window.location.replace('./login.html');
            throw new Error('Session expired');
        }

        if (res.status === 403) {
            clearSession();
            window.location.replace('./login.html?locked=1');
            throw new Error('Account locked');
        }

        if (!res.ok) {
            throw new Error('Failed to verify session');
        }

        const profile = await res.json();
        currentUserProfile = profile;

        if (profile.mustChangePassword && !allowMustChangePassword) {
            window.location.replace('./change-password.html');
            throw new Error('Must change password');
        }

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => renderHeaderUserBar(profile));
        } else {
            renderHeaderUserBar(profile);
        }

        document.body && (document.body.style.opacity = '1');
        window.dispatchEvent(new CustomEvent('auth:ready', { detail: profile }));
        return profile;
    }

    function requireAuth(options = {}) {
        if (!authReadyPromise) {
            authReadyPromise = verifySession(options);
        }
        return authReadyPromise;
    }

    function logout() {
        clearSession();
        window.location.replace('./login.html');
    }

    window.Auth = {
        getToken,
        setToken,
        clearSession,
        requireAuth,
        getCurrentUser: () => currentUserProfile,
        isAdmin: () => Boolean(currentUserProfile && currentUserProfile.role === 'Admin'),
        logout,
        scrollToTop,
        showToast,
        escapeHtml
    };
})();
