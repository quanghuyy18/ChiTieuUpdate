// users.js - RBAC User Management, Self-Profile, Password Reset Support & Activity Log

const usersApiUrl = window.buildApiUrl('/api/users');
let currentAuthUser = null;
let currentUsersList = [];
let userPage = 1;
const userPageSize = 10;
let userTotalPages = 1;

let logPage = 1;
const logPageSize = 15;
let logTotalPages = 1;

let pendingDeleteUserId = null;
let filterTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
    try {
        currentAuthUser = await window.Auth.requireAuth();
        if (currentAuthUser.role === 'Admin') {
            document.getElementById('adminUsersSection').style.display = 'block';
            document.getElementById('userSelfProfileSection').style.display = 'none';
            loadUsers();
            loadResetRequests();
        } else {
            document.getElementById('adminUsersSection').style.display = 'none';
            document.getElementById('userSelfProfileSection').style.display = 'block';
            populateSelfProfile(currentAuthUser);
        }
    } catch { }
});

function populateSelfProfile(user) {
    document.getElementById('selfUsername').value = user.username || '';
    document.getElementById('selfRole').value = user.role || 'User';
    document.getElementById('selfName').value = user.name || '';
    document.getElementById('selfPhone').value = user.phoneNumber || '';
}

async function saveOwnProfile() {
    const name = document.getElementById('selfName').value.trim();
    const phoneNumber = document.getElementById('selfPhone').value.trim();
    if (!name) {
        window.Auth.showToast('Họ tên không được để trống.', 'warning');
        return;
    }

    try {
        const res = await fetch(window.buildApiUrl('/api/auth/profile'), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, phoneNumber })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            window.Auth.showToast(data.message || 'Cập nhật thất bại.', 'error');
            return;
        }
        populateSelfProfile(data);
        window.Auth.showToast('Đã cập nhật thông tin cá nhân.', 'success');
    } catch {
        window.Auth.showToast('Lỗi kết nối máy chủ.', 'error');
    }
}

function switchAdminTab(tabId, btnEl) {
    ['usersTab', 'resetRequestsTab', 'logsTab'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = id === tabId ? 'block' : 'none';
    });
    document.querySelectorAll('.admin-subtab').forEach(btn => btn.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');

    if (tabId === 'resetRequestsTab') loadResetRequests();
    if (tabId === 'logsTab') loadActivityLogs(1);
}

function handleUserFilterChange(resetPage = false) {
    if (resetPage) userPage = 1;
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => loadUsers(), 180);
}

function changeUserPage(delta) {
    const next = userPage + delta;
    if (next < 1 || next > userTotalPages) return;
    userPage = next;
    loadUsers();
}

async function loadUsers() {
    const tableBody = document.getElementById('userTableBody');
    const search = document.getElementById('userSearchInput')?.value.trim() || '';
    const role = document.getElementById('userRoleFilter')?.value || 'all';
    const status = document.getElementById('userStatusFilter')?.value || 'all';
    const mustChange = document.getElementById('userMustChangeFilter')?.value || 'all';

    const params = new URLSearchParams({
        search,
        role,
        status,
        mustChange,
        page: String(userPage),
        pageSize: String(userPageSize)
    });

    tableBody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 28px;">Đang tải dữ liệu...</td></tr>`;

    try {
        const res = await fetch(`${usersApiUrl}?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        currentUsersList = data.items || [];
        updateUserStats(data.summary || {}, data.totalCount || 0);
        renderUsers(currentUsersList, data.totalCount || 0);
    } catch (error) {
        console.error('Error loading users:', error);
        tableBody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--danger); padding: 28px;">Không thể tải danh sách người dùng.</td></tr>`;
    }
}

function updateUserStats(summary, filteredCount) {
    document.getElementById('statUserTotal').textContent = summary.total ?? 0;
    document.getElementById('statUserAdmins').textContent = summary.admins ?? 0;
    document.getElementById('statUserActive').textContent = summary.active ?? 0;
    document.getElementById('statUserLockedMustChange').textContent = `${summary.locked ?? 0} / ${summary.mustChange ?? 0}`;
    document.getElementById('userCountBadge').textContent = `${filteredCount} kết quả`;
}

function renderUsers(users, totalCount) {
    const tableBody = document.getElementById('userTableBody');
    const esc = window.Auth.escapeHtml;

    userTotalPages = Math.max(1, Math.ceil(totalCount / userPageSize));
    document.getElementById('userPaginationInfo').textContent = `Trang ${userPage} / ${userTotalPages} (${totalCount} tài khoản)`;
    document.getElementById('userPrevPageBtn').disabled = userPage <= 1;
    document.getElementById('userNextPageBtn').disabled = userPage >= userTotalPages;

    if (!users || users.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-muted); padding: 32px;">Không có tài khoản phù hợp.</td></tr>`;
        return;
    }

    tableBody.innerHTML = users.map(u => {
        const isLocked = u.accountStatus === 'Locked';
        const isAdmin = u.role === 'Admin';
        const isSelf = currentAuthUser && String(u.id).toLowerCase() === String(currentAuthUser.id).toLowerCase();
        const createdText = formatDateTime(u.createdAt);

        const roleBadge = isAdmin
            ? `<span class="rbac-badge rbac-badge-admin"><i class="fa-solid fa-crown"></i> Admin</span>`
            : `<span class="rbac-badge rbac-badge-user">User</span>`;

        const statusBadge = isLocked
            ? `<span class="rbac-badge rbac-badge-locked"><i class="fa-solid fa-lock"></i> Locked</span>`
            : `<span class="rbac-badge rbac-badge-active"><i class="fa-solid fa-check"></i> Active</span>`;

        const mustChangeBadge = u.mustChangePassword
            ? `<span class="rbac-badge rbac-badge-warn">Bắt buộc đổi</span>`
            : `<span class="rbac-badge rbac-badge-ok">Đã đổi</span>`;

        return `
            <tr class="${isLocked ? 'user-row-locked' : ''}">
                <td data-label="Họ tên"><strong>${esc(u.name)}</strong>${isSelf ? ' <span class="self-tag">(Bạn)</span>' : ''}</td>
                <td data-label="Username"><code>@${esc(u.username)}</code></td>
                <td data-label="Điện thoại">${esc(u.phoneNumber || '—')}</td>
                <td data-label="Role">${roleBadge}</td>
                <td data-label="Trạng thái">${statusBadge}</td>
                <td data-label="Đổi mật khẩu">${mustChangeBadge}</td>
                <td data-label="Ngày tạo">${createdText}</td>
                <td data-label="Thao tác">
                    <div class="table-actions">
                        <button type="button" class="btn btn-warning btn-sm" title="Sửa thông tin & phân quyền" onclick="openEditUserModal('${u.id}')">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        <button type="button" class="btn btn-secondary btn-sm" title="${isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}" onclick="toggleUserLock('${u.id}', '${isLocked ? 'Active' : 'Locked'}')" ${isSelf ? 'disabled' : ''}>
                            <i class="fa-solid ${isLocked ? 'fa-lock-open' : 'fa-lock'}"></i>
                        </button>
                        <button type="button" class="btn btn-primary btn-sm" title="Hỗ trợ reset mật khẩu / Cấp OTP" onclick="openAdminResetModal('${u.id}')">
                            <i class="fa-solid fa-key"></i>
                        </button>
                        <button type="button" class="btn btn-danger btn-sm" title="Xóa tài khoản" onclick="openDeleteUserModal('${u.id}')" ${isSelf ? 'disabled' : ''}>
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function openCreateUserModal() {
    document.getElementById('modalTitle').textContent = 'Thêm Người Dùng Mới';
    document.getElementById('userId').value = '';
    document.getElementById('userName').value = '';
    document.getElementById('userUsername').value = '';
    document.getElementById('userPhone').value = '';
    document.getElementById('userRole').value = 'User';
    document.getElementById('userInitialPassword').value = '';
    document.getElementById('initialPasswordGroup').style.display = 'block';
    document.getElementById('userModal').style.display = 'flex';
}

function openEditUserModal(id) {
    const u = currentUsersList.find(x => String(x.id) === String(id));
    if (!u) return;
    document.getElementById('modalTitle').textContent = `Cập Nhật Tài Khoản (@${u.username})`;
    document.getElementById('userId').value = u.id;
    document.getElementById('userName').value = u.name || '';
    document.getElementById('userUsername').value = u.username || '';
    document.getElementById('userPhone').value = u.phoneNumber || '';
    document.getElementById('userRole').value = u.role || 'User';
    document.getElementById('initialPasswordGroup').style.display = 'none';
    document.getElementById('userModal').style.display = 'flex';
}

function closeModal() {
    document.getElementById('userModal').style.display = 'none';
}

async function saveUser() {
    const id = document.getElementById('userId').value;
    const name = document.getElementById('userName').value.trim();
    const username = document.getElementById('userUsername').value.trim();
    const phoneNumber = document.getElementById('userPhone').value.trim();
    const role = document.getElementById('userRole').value;
    const initialPassword = document.getElementById('userInitialPassword').value;

    if (!name) {
        window.Auth.showToast('Vui lòng nhập họ tên.', 'warning');
        return;
    }

    const dto = id
        ? { name, username: username || null, phoneNumber: phoneNumber || null, role }
        : { name, username: username || null, phoneNumber: phoneNumber || null, role, initialPassword: initialPassword || null };

    try {
        const res = await fetch(id ? `${usersApiUrl}/${id}` : usersApiUrl, {
            method: id ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(dto)
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            window.Auth.showToast(err.message || 'Lưu tài khoản thất bại.', 'error');
            return;
        }
        closeModal();
        window.Auth.showToast(id ? 'Đã cập nhật tài khoản.' : 'Đã tạo tài khoản mới.', 'success');
        loadUsers();
    } catch {
        window.Auth.showToast('Lỗi kết nối máy chủ.', 'error');
    }
}

async function toggleUserLock(id, nextStatus) {
    try {
        const res = await fetch(`${usersApiUrl}/${id}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: nextStatus })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            window.Auth.showToast(data.message || 'Không thể đổi trạng thái tài khoản.', 'error');
            return;
        }
        window.Auth.showToast(nextStatus === 'Locked' ? 'Đã khóa tài khoản.' : 'Đã mở khóa tài khoản.', 'success');
        loadUsers();
    } catch {
        window.Auth.showToast('Lỗi kết nối máy chủ.', 'error');
    }
}

function openDeleteUserModal(id) {
    const u = currentUsersList.find(x => String(x.id) === String(id));
    if (!u) return;
    pendingDeleteUserId = u.id;
    document.getElementById('deleteUserMessage').textContent = `Bạn có chắc chắn muốn xóa tài khoản "${u.name}" (@${u.username})? Hành động này sẽ khóa quyền truy cập của tài khoản.`;
    document.getElementById('confirmDeleteUserModal').style.display = 'flex';
}

function closeDeleteUserModal() {
    pendingDeleteUserId = null;
    document.getElementById('confirmDeleteUserModal').style.display = 'none';
}

async function confirmDeleteUser() {
    if (!pendingDeleteUserId) return;
    try {
        const res = await fetch(`${usersApiUrl}/${pendingDeleteUserId}`, { method: 'DELETE' });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            window.Auth.showToast(err.message || 'Không thể xóa tài khoản.', 'error');
            return;
        }
        closeDeleteUserModal();
        window.Auth.showToast('Đã xóa tài khoản.', 'success');
        loadUsers();
    } catch {
        window.Auth.showToast('Lỗi kết nối máy chủ.', 'error');
    }
}

function openAdminResetModal(id) {
    const u = currentUsersList.find(x => String(x.id) === String(id));
    if (!u) return;
    document.getElementById('resetTargetUserId').value = u.id;
    document.getElementById('resetTargetLabel').textContent = `Tài khoản: ${u.name} (@${u.username})`;
    document.getElementById('resetModeSelect').value = 'temp_password';
    document.getElementById('resetTempPassword').value = '';
    document.getElementById('generatedOtpBox').style.display = 'none';
    toggleResetModeFields();
    document.getElementById('adminResetModal').style.display = 'flex';
}

function closeAdminResetModal() {
    document.getElementById('adminResetModal').style.display = 'none';
}

function toggleResetModeFields() {
    const mode = document.getElementById('resetModeSelect').value;
    document.getElementById('tempPasswordGroup').style.display = mode === 'temp_password' ? 'block' : 'none';
}

async function submitAdminReset() {
    const id = document.getElementById('resetTargetUserId').value;
    const mode = document.getElementById('resetModeSelect').value;
    const temporaryPassword = document.getElementById('resetTempPassword').value.trim();

    try {
        const res = await fetch(`${usersApiUrl}/${id}/admin-reset-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode, temporaryPassword: temporaryPassword || null })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            window.Auth.showToast(data.message || 'Không thể reset mật khẩu.', 'error');
            return;
        }

        if (data.generatedOtp) {
            document.getElementById('generatedOtpValue').textContent = data.generatedOtp;
            document.getElementById('generatedOtpBox').style.display = 'flex';
            window.Auth.showToast('Đã tạo mã OTP hỗ trợ thành công.', 'success');
        } else {
            closeAdminResetModal();
            window.Auth.showToast(data.message || 'Đã reset mật khẩu tạm.', 'success');
        }
        loadUsers();
        loadResetRequests();
    } catch {
        window.Auth.showToast('Lỗi kết nối máy chủ.', 'error');
    }
}

async function loadResetRequests() {
    const body = document.getElementById('resetRequestsBody');
    const badge = document.getElementById('pendingResetBadge');
    const esc = window.Auth.escapeHtml;

    try {
        const res = await fetch(window.buildApiUrl('/api/auth/password-reset-requests'), { cache: 'no-store' });
        if (!res.ok) return;
        const items = await res.json();
        const pendingCount = items.filter(r => r.status === 'Pending').length;
        if (badge) {
            badge.textContent = pendingCount;
            badge.style.display = pendingCount > 0 ? 'inline-flex' : 'none';
        }

        if (!items.length) {
            body.innerHTML = `<tr><td colspan="6" style="text-align: center; padding: 28px; color: var(--text-muted);">Chưa có yêu cầu khôi phục mật khẩu nào.</td></tr>`;
            return;
        }

        body.innerHTML = items.map(r => `
            <tr>
                <td><code>@${esc(r.requestedUsername)}</code></td>
                <td>${esc(r.requestedName)}</td>
                <td>${esc(r.requestedPhone)}</td>
                <td><span class="rbac-badge ${r.status === 'Pending' ? 'rbac-badge-warn' : 'rbac-badge-ok'}">${esc(r.status)}</span></td>
                <td>${formatDateTime(r.createdAt)}</td>
                <td>
                    ${r.userId && r.status === 'Pending'
                        ? `<button type="button" class="btn btn-primary btn-sm" onclick="openAdminResetForRequest('${r.userId}')"><i class="fa-solid fa-key"></i> Hỗ trợ Reset / Cấp OTP</button>`
                        : `<span style="color: var(--text-muted); font-size: 0.82rem;">${esc(r.adminNote || 'Đã xử lý')}</span>`}
                </td>
            </tr>
        `).join('');
    } catch { }
}

function openAdminResetForRequest(userId) {
    document.getElementById('resetTargetUserId').value = userId;
    document.getElementById('resetTargetLabel').textContent = 'Xử lý yêu cầu quên mật khẩu cho thành viên';
    document.getElementById('resetModeSelect').value = 'issue_otp';
    document.getElementById('generatedOtpBox').style.display = 'none';
    toggleResetModeFields();
    document.getElementById('adminResetModal').style.display = 'flex';
}

function changeLogPage(delta) {
    const next = logPage + delta;
    if (next < 1 || next > logTotalPages) return;
    loadActivityLogs(next);
}

async function loadActivityLogs(page = 1) {
    logPage = page;
    const search = document.getElementById('logSearchInput')?.value.trim() || '';
    const body = document.getElementById('activityLogsBody');
    const esc = window.Auth.escapeHtml;

    const params = new URLSearchParams({ search, page: String(logPage), pageSize: String(logPageSize) });
    try {
        const res = await fetch(window.buildApiUrl(`/api/auth/activity-logs?${params.toString()}`), { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const items = data.items || [];
        logTotalPages = Math.max(1, Math.ceil((data.totalCount || 0) / logPageSize));
        document.getElementById('logPaginationInfo').textContent = `Trang ${logPage} / ${logTotalPages} (${data.totalCount || 0} bản ghi)`;
        document.getElementById('logPrevBtn').disabled = logPage <= 1;
        document.getElementById('logNextBtn').disabled = logPage >= logTotalPages;

        if (!items.length) {
            body.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 28px; color: var(--text-muted);">Chưa có nhật ký hoạt động nào.</td></tr>`;
            return;
        }

        body.innerHTML = items.map(l => `
            <tr>
                <td>${formatDateTime(l.createdAt)}</td>
                <td><code>@${esc(l.actorUsername)}</code></td>
                <td><span class="rbac-badge rbac-badge-user">${esc(l.action)}</span></td>
                <td>${esc(l.targetType)}</td>
                <td>${esc(l.detail)}</td>
            </tr>
        `).join('');
    } catch { }
}
