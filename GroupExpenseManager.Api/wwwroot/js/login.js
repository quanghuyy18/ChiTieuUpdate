// login.js

document.addEventListener('DOMContentLoaded', async () => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('locked') === '1') {
        showLoginAlert('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Admin.', 'error');
    }

    // If user already has a valid token, redirect appropriately
    const token = window.Auth.getToken();
    if (token) {
        try {
            const res = await fetch(window.buildApiUrl('/api/auth/me'), {
                headers: { 'Authorization': `Bearer ${token}` },
                cache: 'no-store'
            });
            if (res.ok) {
                const profile = await res.json();
                window.location.replace(profile.mustChangePassword ? './change-password.html' : './');
                return;
            }
            window.Auth.clearSession();
        } catch {
            window.Auth.clearSession();
        }
    }
});

function togglePasswordVisibility(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    const icon = btn.querySelector('i');
    if (icon) {
        icon.className = isHidden ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
    }
}

function showLoginAlert(message, type = 'error') {
    const el = document.getElementById('loginAlert');
    if (!el) return;
    el.className = `auth-alert auth-alert-${type}`;
    el.textContent = message;
    el.style.display = 'block';
}

function hideLoginAlert() {
    const el = document.getElementById('loginAlert');
    if (el) el.style.display = 'none';
}

async function handleLoginSubmit(event) {
    event.preventDefault();
    hideLoginAlert();

    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value;
    const btn = document.getElementById('loginSubmitBtn');

    if (!username || !password) {
        showLoginAlert('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
        return;
    }

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang đăng nhập...';

    try {
        const res = await fetch(window.buildApiUrl('/api/auth/login'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            showLoginAlert(data.message || 'Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.');
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Đăng nhập';
            return;
        }

        window.Auth.setToken(data.token);

        if (data.user && data.user.mustChangePassword) {
            window.location.replace('./change-password.html');
        } else {
            window.location.replace('./');
        }
    } catch (error) {
        console.error('Login error:', error);
        showLoginAlert('Không thể kết nối tới máy chủ. Vui lòng thử lại.');
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Đăng nhập';
    }
}

function openForgotModal() {
    document.getElementById('forgotAlert').style.display = 'none';
    document.getElementById('forgotStep1').style.display = 'block';
    document.getElementById('forgotStep2').style.display = 'none';
    document.getElementById('fpUsername').value = document.getElementById('loginUsername').value.trim();
    document.getElementById('fpName').value = '';
    document.getElementById('fpPhone').value = '';
    document.getElementById('fpOtp').value = '';
    document.getElementById('fpNewPassword').value = '';
    document.getElementById('fpConfirmPassword').value = '';
    document.getElementById('forgotPasswordModal').style.display = 'flex';
}

function closeForgotModal() {
    document.getElementById('forgotPasswordModal').style.display = 'none';
}

function showForgotAlert(message, type = 'error') {
    const el = document.getElementById('forgotAlert');
    if (!el) return;
    el.className = `auth-alert auth-alert-${type}`;
    el.textContent = message;
    el.style.display = 'block';
}

function backToForgotStep1() {
    document.getElementById('forgotAlert').style.display = 'none';
    document.getElementById('forgotStep1').style.display = 'block';
    document.getElementById('forgotStep2').style.display = 'none';
}

async function submitForgotStep1() {
    document.getElementById('forgotAlert').style.display = 'none';
    const username = document.getElementById('fpUsername').value.trim();
    const name = document.getElementById('fpName').value.trim();
    const phoneNumber = document.getElementById('fpPhone').value.trim();
    const btn = document.getElementById('fpRequestBtn');

    if (!username || !name || !phoneNumber) {
        showForgotAlert('Vui lòng nhập đầy đủ username, họ tên và số điện thoại đã đăng ký.');
        return;
    }

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi...';

    try {
        const res = await fetch(window.buildApiUrl('/api/auth/forgot-password/request-otp'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, name, phoneNumber })
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            showForgotAlert(data.message || 'Không thể gửi yêu cầu khôi phục.');
        } else {
            document.getElementById('fpStep2Message').textContent = data.message;
            document.getElementById('forgotStep1').style.display = 'none';
            document.getElementById('forgotStep2').style.display = 'block';
        }
    } catch {
        showForgotAlert('Lỗi kết nối máy chủ.');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Gửi yêu cầu xác minh OTP';
    }
}

async function submitForgotStep2() {
    document.getElementById('forgotAlert').style.display = 'none';
    const username = document.getElementById('fpUsername').value.trim();
    const otp = document.getElementById('fpOtp').value.trim();
    const newPassword = document.getElementById('fpNewPassword').value;
    const confirmPassword = document.getElementById('fpConfirmPassword').value;
    const btn = document.getElementById('fpResetBtn');

    if (!otp || !newPassword || !confirmPassword) {
        showForgotAlert('Vui lòng nhập mã OTP và mật khẩu mới.');
        return;
    }

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xác minh...';

    try {
        const res = await fetch(window.buildApiUrl('/api/auth/forgot-password/reset-with-otp'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, otp, newPassword, confirmPassword })
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            showForgotAlert(data.message || 'Đặt lại mật khẩu thất bại.');
        } else {
            closeForgotModal();
            showLoginAlert(data.message || 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập.', 'success');
        }
    } catch {
        showForgotAlert('Lỗi kết nối máy chủ.');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-check"></i> Xác nhận đặt lại mật khẩu';
    }
}
