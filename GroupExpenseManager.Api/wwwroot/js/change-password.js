// change-password.js

let currentProfile = null;

document.addEventListener('DOMContentLoaded', async () => {
    try {
        currentProfile = await window.Auth.requireAuth({ allowMustChangePassword: true });

        document.getElementById('cpSubtitle').textContent = `Tài khoản: ${currentProfile.name} (@${currentProfile.username})`;
        if (currentProfile.mustChangePassword) {
            document.getElementById('cpForceBanner').style.display = 'block';
            document.getElementById('cpBackBtn').style.display = 'none';
        } else {
            document.getElementById('cpForceBanner').style.display = 'none';
            document.getElementById('cpBackBtn').style.display = 'inline-flex';
        }
    } catch { }
});

function toggleCpVisibility(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    const icon = btn.querySelector('i');
    if (icon) {
        icon.className = isHidden ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
    }
}

function setRuleState(elId, valid) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.classList.toggle('is-valid', valid);
    const icon = el.querySelector('i');
    if (icon) {
        icon.className = valid ? 'fa-solid fa-circle-check' : 'fa-regular fa-circle';
    }
}

function updatePasswordRules() {
    const pw = document.getElementById('cpNewPassword').value;
    const confirm = document.getElementById('cpConfirmPassword').value;

    const okLen = pw.length >= 8;
    const okAlphaNum = /[A-Za-z]/.test(pw) && /\d/.test(pw);
    const okNotDefault = pw.length > 0 && pw !== '123456';
    const okMatch = pw.length > 0 && pw === confirm;

    setRuleState('ruleLength', okLen);
    setRuleState('ruleAlphaNum', okAlphaNum);
    setRuleState('ruleNotDefault', okNotDefault);
    setRuleState('ruleMatch', okMatch);

    return okLen && okAlphaNum && okNotDefault && okMatch;
}

function showCpAlert(message, type = 'error') {
    const el = document.getElementById('cpAlert');
    if (!el) return;
    el.className = `auth-alert auth-alert-${type}`;
    el.textContent = message;
    el.style.display = 'block';
}

async function handleChangePasswordSubmit(event) {
    event.preventDefault();
    document.getElementById('cpAlert').style.display = 'none';

    const currentPassword = document.getElementById('cpCurrentPassword').value;
    const newPassword = document.getElementById('cpNewPassword').value;
    const confirmPassword = document.getElementById('cpConfirmPassword').value;
    const btn = document.getElementById('cpSubmitBtn');

    if (!updatePasswordRules()) {
        showCpAlert('Mật khẩu mới chưa đáp ứng đủ các điều kiện bảo mật.');
        return;
    }

    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu...';

    try {
        const res = await fetch(window.buildApiUrl('/api/auth/change-password'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentPassword, newPassword, confirmPassword })
        });
        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            showCpAlert(data.message || 'Đổi mật khẩu thất bại.');
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Lưu mật khẩu mới';
            return;
        }

        showCpAlert('Đổi mật khẩu thành công! Đang chuyển về trang chủ...', 'success');
        setTimeout(() => {
            window.location.replace('./');
        }, 900);
    } catch {
        showCpAlert('Lỗi kết nối máy chủ.');
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Lưu mật khẩu mới';
    }
}
