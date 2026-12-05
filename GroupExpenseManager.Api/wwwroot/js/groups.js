// groups.js

const apiUrl = window.buildApiUrl('/api/groups');
const vndFormatter = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

let currentGroups = [];
let allUsers = [];
let currentDetailGroupId = null;
let currentDetailGroup = null;
let currentDetailTxType = 'all';
let searchDebounceTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await window.Auth.requireAuth();
        if (!window.Auth.isAdmin()) {
            const createBtn = document.querySelector('button[onclick="openModal()"]');
            if (createBtn) createBtn.style.display = 'none';
        }
        loadUsers();
        loadGroups();

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            closeModal();
            closeDetailModal();
        });
    } catch { }
});

function handleGroupSearchInput() {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
        loadGroups();
    }, 180);
}

function loadUsers() {
    return fetch(window.buildApiUrl('/api/users/directory'), { cache: 'no-store' })
        .then(response => (response.ok ? response.json() : []))
        .then(data => {
            allUsers = Array.isArray(data) ? data : [];
            renderGroupMembersChecklist([]);
        })
        .catch(error => {
            console.error('Error fetching users:', error);
            allUsers = [];
        });
}

function renderGroupMembersChecklist(selectedIds = []) {
    const container = document.getElementById('groupMembersChecklist');
    if (!container) return;

    if (allUsers.length === 0) {
        container.innerHTML = '<span style="color: var(--text-muted); font-size: 0.86rem;">Chưa có thành viên nào trong hệ thống.</span>';
        return;
    }

    const selectedSet = new Set((selectedIds || []).map(id => String(id).toLowerCase()));
    container.innerHTML = allUsers.map(u => {
        const checked = selectedSet.has(String(u.id).toLowerCase()) ? 'checked' : '';
        return `
            <label class="checkbox-item">
                <input type="checkbox" name="groupMemberIds" value="${escapeHtml(u.id)}" ${checked}>
                <span>${escapeHtml(u.name)}</span>
            </label>
        `;
    }).join('');
}

function toggleAllGroupMembers(checked) {
    document.querySelectorAll('input[name="groupMemberIds"]').forEach(cb => {
        cb.checked = checked;
    });
}

function loadGroups() {
    const search = document.getElementById('searchInput')?.value || '';
    const status = document.getElementById('statusFilter')?.value || 'active';
    const container = document.getElementById('groupCardsContainer');
    const statusBadge = document.getElementById('groupStatusBadge');

    if (statusBadge) {
        const labels = {
            active: 'Đang hoạt động',
            all: 'Tất cả trạng thái',
            inactive: 'Ngừng hoạt động'
        };
        statusBadge.textContent = labels[status] || labels.active;
    }

    if (container) {
        container.innerHTML = `<div class="settlement-empty-state">Đang tải dữ liệu...</div>`;
    }

    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    params.set('status', status);

    fetch(`${apiUrl}/overview?${params.toString()}`, { cache: 'no-store' })
        .then(response => {
            if (!response.ok) {
                const err = new Error(`HTTP ${response.status}`);
                err.status = response.status;
                throw err;
            }
            return response.json();
        })
        .then(data => {
            currentGroups = Array.isArray(data.groups) ? data.groups : [];
            updateGroupStats(data.summary);
            renderGroupCards(currentGroups);
        })
        .catch(error => {
            console.error('Error fetching groups:', error);
            currentGroups = [];
            updateGroupStats(null);
            if (container) {
                const msg = error && error.status === 404
                    ? 'Không tìm thấy API /api/groups/overview (HTTP 404). Vui lòng dừng và chạy lại (Restart) server để nạp code Backend mới!'
                    : 'Lỗi tải dữ liệu quỹ nhóm!';
                container.innerHTML = `<div class="settlement-empty-state is-error">${msg}</div>`;
            }
        });
}

function updateGroupStats(summary) {
    const countEl = document.getElementById('statGroupCount');
    const balanceEl = document.getElementById('statTotalBalance');
    const collectedEl = document.getElementById('statTotalCollected');
    const spentEl = document.getElementById('statTotalSpent');
    const badgeEl = document.getElementById('groupCountBadge');

    const totalGroups = summary ? Number(summary.totalGroups) || 0 : 0;
    const totalBalance = summary ? Number(summary.totalBalance) || 0 : 0;
    const totalCollected = summary ? Number(summary.totalCollected) || 0 : 0;
    const totalSpent = summary ? Number(summary.totalSpent) || 0 : 0;

    if (countEl) countEl.textContent = `${totalGroups} quỹ`;
    if (badgeEl) badgeEl.textContent = `${totalGroups} quỹ`;
    if (balanceEl) balanceEl.textContent = formatMoney(totalBalance);
    if (collectedEl) collectedEl.textContent = formatMoney(totalCollected);
    if (spentEl) spentEl.textContent = formatMoney(totalSpent);
}

function renderGroupCards(groups) {
    const container = document.getElementById('groupCardsContainer');
    if (!container) return;

    if (!groups || groups.length === 0) {
        container.innerHTML = `
            <div class="settlement-empty-state">
                <i class="fa-solid fa-layer-group"></i>
                <div>Không tìm thấy quỹ nhóm nào phù hợp.</div>
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="fund-cards-grid">
            ${groups.map(group => {
                const members = Array.isArray(group.members) ? group.members : [];
                const memberCount = Number(group.memberCount) || members.length;
                const statusClass = group.isActive ? 'status-receives' : 'status-owes';
                const balanceClass = group.balance < 0 ? 'metric-value-owes' : 'metric-value-receives';
                const maxAvatars = 4;
                const shownMembers = members.slice(0, maxAvatars);
                const extraCount = members.length - shownMembers.length;

                const shownNames = members.slice(0, 3).map(m => escapeHtml(m.name)).join(', ');
                const remainingNamesCount = members.length > 3 ? ` (+${members.length - 3})` : '';

                const avatarsHtml = shownMembers.length > 0
                    ? `
                        <div class="fund-avatar-stack">
                            ${shownMembers.map(m => `<span class="fund-mini-avatar" title="${escapeHtml(m.name)}">${escapeHtml(getInitials(m.name))}</span>`).join('')}
                            ${extraCount > 0 ? `<span class="fund-mini-avatar is-more">+${extraCount}</span>` : ''}
                        </div>
                        <span class="fund-members-text">${shownNames}${remainingNamesCount} · ${memberCount} người</span>
                    `
                    : `<span class="fund-members-text">Chưa có người tham gia</span>`;

                const actionButtons = group.isActive
                    ? `
                        <button type="button" class="btn btn-primary btn-sm" onclick="openDetailModal('${escapeHtml(group.id)}')">
                            <i class="fa-solid fa-eye"></i> <span>Xem chi tiết</span>
                        </button>
                        <button type="button" class="btn btn-warning btn-sm" onclick="openEditModal('${escapeHtml(group.id)}')">
                            <i class="fa-solid fa-pen"></i> <span>Sửa</span>
                        </button>
                        <button type="button" class="btn btn-danger btn-sm" onclick="deleteGroup('${escapeHtml(group.id)}')">
                            <i class="fa-solid fa-trash"></i> <span>Xóa</span>
                        </button>
                    `
                    : `
                        <button type="button" class="btn btn-primary btn-sm" onclick="openDetailModal('${escapeHtml(group.id)}')">
                            <i class="fa-solid fa-eye"></i> <span>Xem chi tiết</span>
                        </button>
                    `;

                return `
                    <article class="fund-card">
                        <div class="fund-card-top">
                            <div class="fund-title-block">
                                <div class="fund-code-row">
                                    <h3 class="fund-card-name" style="margin: 0;">${escapeHtml(group.name)}</h3>
                                    <span class="member-status-badge ${statusClass}">${escapeHtml(group.statusLabel)}</span>
                                </div>
                                ${group.description ? `<p class="fund-card-desc">${escapeHtml(group.description)}</p>` : ''}
                            </div>
                        </div>

                        <div class="fund-members-row">
                            ${avatarsHtml}
                        </div>

                        <div class="fund-metrics-strip">
                            <div class="fund-metric-item">
                                <span class="fund-metric-label">Số dư</span>
                                <span class="fund-metric-value ${balanceClass}">${formatMoney(group.balance)}</span>
                            </div>
                            <div class="fund-metric-item">
                                <span class="fund-metric-label">Tổng thu</span>
                                <span class="fund-metric-value">${formatMoney(group.totalCollected)}</span>
                            </div>
                            <div class="fund-metric-item">
                                <span class="fund-metric-label">Tổng chi</span>
                                <span class="fund-metric-value">${formatMoney(group.totalSpent)}</span>
                            </div>
                        </div>

                        <div class="fund-card-actions">
                            ${actionButtons}
                        </div>
                    </article>
                `;
            }).join('')}
        </div>
    `;
}

function openModal() {
    document.getElementById('modalTitle').innerText = 'Thêm Quỹ Mới';
    document.getElementById('groupId').value = '';
    document.getElementById('groupName').value = '';
    document.getElementById('groupDescription').value = '';
    document.getElementById('groupAmount').value = '';
    renderGroupMembersChecklist([]);
    document.getElementById('groupModal').style.display = 'flex';
}

function openEditModal(groupId) {
    const group = currentGroups.find(g => g.id === groupId);
    if (!group) return;

    document.getElementById('modalTitle').innerText = 'Chỉnh Sửa Quỹ';
    document.getElementById('groupId').value = group.id;
    document.getElementById('groupName').value = group.name || '';
    document.getElementById('groupDescription').value = group.description || '';
    document.getElementById('groupAmount').value = group.amount ?? 0;

    const memberIds = Array.isArray(group.members) ? group.members.map(m => m.id) : [];
    renderGroupMembersChecklist(memberIds);
    document.getElementById('groupModal').style.display = 'flex';
}

function closeModal() {
    document.getElementById('groupModal').style.display = 'none';
}

function saveGroup() {
    const id = document.getElementById('groupId').value;
    const name = document.getElementById('groupName').value.trim();
    const description = document.getElementById('groupDescription').value.trim();
    const rawAmount = document.getElementById('groupAmount').value.trim();
    const amount = rawAmount === '' ? 0 : parseFloat(rawAmount);
    const memberIds = Array.from(document.querySelectorAll('input[name="groupMemberIds"]:checked'))
        .map(cb => cb.value);

    if (!name || isNaN(amount) || amount < 0) {
        alert('Vui lòng nhập tên quỹ và số tiền trong quỹ hợp lệ!');
        return;
    }

    const dto = {
        name,
        description,
        amount,
        contributorId: null,
        memberIds
    };

    const method = id ? 'PUT' : 'POST';
    const url = id ? `${apiUrl}/${encodeURIComponent(id)}` : apiUrl;
    const saveBtn = document.getElementById('saveGroupBtn');
    if (saveBtn) saveBtn.disabled = true;

    fetch(url, {
        method,
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(dto)
    })
        .then(async response => {
            if (response.ok) {
                closeModal();
                const searchInput = document.getElementById('searchInput');
                const statusFilter = document.getElementById('statusFilter');
                if (!id && searchInput) searchInput.value = '';
                if (!id && statusFilter && statusFilter.value === 'inactive') statusFilter.value = 'active';
                showGroupNotice(id ? 'Cập nhật quỹ nhóm thành công.' : 'Tạo quỹ nhóm mới thành công.', 'success');
                loadGroups();
            } else {
                let msg = `Lưu thất bại (HTTP ${response.status})`;
                try {
                    const text = await response.text();
                    if (text) msg += `: ${text.slice(0, 160)}`;
                } catch (_) { }
                alert(msg);
            }
        })
        .catch(error => {
            console.error('Error saving group:', error);
            alert('Không thể kết nối máy chủ!');
        })
        .finally(() => {
            if (saveBtn) saveBtn.disabled = false;
        });
}

function deleteGroup(id) {
    if (!confirm('Bạn có chắc chắn muốn ngừng hoạt động / xóa quỹ này?')) return;

    fetch(`${apiUrl}/${encodeURIComponent(id)}`, {
        method: 'DELETE'
    })
        .then(response => {
            if (response.ok) {
                showGroupNotice('Đã chuyển quỹ sang trạng thái ngừng hoạt động.', 'success');
                loadGroups();
            } else {
                alert('Xóa thất bại!');
            }
        })
        .catch(error => console.error('Error deleting group:', error));
}

function openDetailModal(groupId) {
    currentDetailGroupId = groupId;
    currentDetailTxType = 'all';
    updateTxFilterPills();
    toggleAddMemberPanel(false);

    const modal = document.getElementById('groupDetailModal');
    if (modal) modal.style.display = 'flex';
    fetchGroupDetail();
}

function closeDetailModal() {
    const modal = document.getElementById('groupDetailModal');
    if (modal) modal.style.display = 'none';
    currentDetailGroupId = null;
    currentDetailGroup = null;
}

function changeDetailTxFilter(type) {
    currentDetailTxType = type;
    updateTxFilterPills();
    fetchGroupDetail();
}

function updateTxFilterPills() {
    document.querySelectorAll('.tx-filter-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tx === currentDetailTxType);
    });
}

function fetchGroupDetail() {
    if (!currentDetailGroupId) return;

    const membersEl = document.getElementById('detailMembersList');
    const txEl = document.getElementById('detailTransactionsList');
    if (membersEl && !currentDetailGroup) {
        membersEl.innerHTML = `<div class="detail-empty-row">Đang tải thông tin quỹ...</div>`;
    }
    if (txEl) {
        txEl.innerHTML = `<div class="detail-empty-row">Đang tải giao dịch...</div>`;
    }

    fetch(`${apiUrl}/${encodeURIComponent(currentDetailGroupId)}?transactionType=${encodeURIComponent(currentDetailTxType)}`, { cache: 'no-store' })
        .then(response => {
            if (!response.ok) throw new Error('Failed to load group detail');
            return response.json();
        })
        .then(detail => {
            currentDetailGroup = detail;
            renderGroupDetail(detail);
        })
        .catch(error => {
            console.error('Error loading group detail:', error);
            if (txEl) {
                txEl.innerHTML = `<div class="detail-empty-row">Không thể tải chi tiết quỹ.</div>`;
            }
        });
}

function renderGroupDetail(detail) {
    const codeEl = document.getElementById('detailGroupCode');
    const statusEl = document.getElementById('detailGroupStatus');
    const nameEl = document.getElementById('detailGroupName');
    const descEl = document.getElementById('detailGroupDescription');
    const balanceEl = document.getElementById('detailBalance');
    const collectedEl = document.getElementById('detailTotalCollected');
    const spentEl = document.getElementById('detailTotalSpent');
    const memberCountEl = document.getElementById('detailMemberCount');
    const addMemberBtn = document.getElementById('toggleAddMemberBtn');
    const membersEl = document.getElementById('detailMembersList');
    const memberNoteEl = document.getElementById('detailMemberNote');
    const txEl = document.getElementById('detailTransactionsList');

    if (codeEl) codeEl.textContent = detail.code || '—';
    if (statusEl) {
        statusEl.className = `member-status-badge ${detail.isActive ? 'status-receives' : 'status-owes'}`;
        statusEl.textContent = detail.statusLabel || '';
    }
    if (nameEl) nameEl.textContent = detail.name || '';
    if (descEl) {
        descEl.textContent = detail.description || '';
        descEl.style.display = detail.description ? 'block' : 'none';
    }

    if (balanceEl) {
        balanceEl.textContent = formatMoney(detail.balance);
        balanceEl.className = `detail-metric-value ${detail.balance < 0 ? 'metric-value-owes' : 'metric-value-receives'}`;
    }
    if (collectedEl) collectedEl.textContent = formatMoney(detail.totalCollected);
    if (spentEl) spentEl.textContent = formatMoney(detail.totalSpent);
    if (memberCountEl) memberCountEl.textContent = `${detail.memberCount || 0} người`;

    if (addMemberBtn) {
        addMemberBtn.style.display = detail.isActive ? 'inline-flex' : 'none';
    }

    const members = Array.isArray(detail.members) ? detail.members : [];
    if (membersEl) {
        membersEl.innerHTML = members.length > 0
            ? members.map(m => {
                const subItems = [];
                if (m.contributedToFund > 0) subItems.push(`Đã góp quỹ: ${formatMoney(m.contributedToFund)}`);
                if (m.expensePaid > 0) subItems.push(`Chi trả hộ: ${formatMoney(m.expensePaid)}`);
                if (m.expenseShare > 0) subItems.push(`Phần chi được chia: ${formatMoney(m.expenseShare)}`);
                const roleText = subItems.length > 0 ? subItems.join(' · ') : 'Chưa phát sinh đóng góp / chi tiêu';

                return `
                    <div class="detail-item-row">
                        <div class="detail-person">
                            <span class="detail-person-avatar avatar-brand">${escapeHtml(getInitials(m.name))}</span>
                            <div>
                                <div class="detail-person-name">
                                    ${escapeHtml(m.name)}
                                    ${m.isContributor ? '<span class="member-status-badge status-balanced" style="margin-left: 6px; padding: 2px 8px; font-size: 0.7rem;">Đóng góp chính</span>' : ''}
                                </div>
                                <div class="detail-person-role">${escapeHtml(roleText)}</div>
                            </div>
                        </div>
                        ${detail.isActive ? `
                            <button type="button" class="btn btn-danger btn-sm" onclick="removeMemberFromGroup('${escapeHtml(m.userId)}')" title="Xóa khỏi quỹ này">
                                <i class="fa-solid fa-user-minus"></i>
                            </button>
                        ` : ''}
                    </div>
                `;
            }).join('')
            : `<div class="detail-empty-row">Chưa có thành viên nào được gán vào quỹ này.</div>`;
    }

    if (memberNoteEl) {
        memberNoteEl.textContent = 'Ghi chú dữ liệu: Tiền đã góp quỹ ghi nhận theo người đóng góp chính của quỹ; số liệu chi tiêu tổng hợp từ các khoản chi thực tế thuộc nhóm. Hệ thống chưa có định mức phải đóng riêng từng người.';
    }

    const transactions = Array.isArray(detail.transactions) ? detail.transactions : [];
    if (txEl) {
        txEl.innerHTML = transactions.length > 0
            ? transactions.map(tx => {
                const isIncome = tx.type === 'INCOME';
                const sign = isIncome ? '+' : '-';
                const amountClass = isIncome ? 'is-receives' : 'is-owes';
                const typeLabel = isIncome ? 'Thu tiền' : (tx.isSettled ? 'Chi tiền · Đã tất toán' : 'Chi tiền');
                const dateText = formatDateTime(tx.date);
                const actorPart = tx.actorName ? ` · ${tx.actorName}` : '';

                return `
                    <div class="detail-item-row">
                        <div class="detail-person">
                            <span class="detail-person-avatar ${isIncome ? 'avatar-receives' : 'avatar-owes'}">
                                <i class="fa-solid ${isIncome ? 'fa-arrow-down' : 'fa-arrow-up'}"></i>
                            </span>
                            <div>
                                <div class="detail-person-name">${escapeHtml(tx.title)}</div>
                                <div class="detail-person-role">${escapeHtml(typeLabel + actorPart)} · ${escapeHtml(dateText)}</div>
                            </div>
                        </div>
                        <span class="detail-item-amount ${amountClass}">${sign}${formatMoney(tx.amount)}</span>
                    </div>
                `;
            }).join('')
            : `<div class="detail-empty-row">Không có giao dịch nào phù hợp với bộ lọc.</div>`;
    }
}

function toggleAddMemberPanel(forceState) {
    const panel = document.getElementById('addMemberPanel');
    const listEl = document.getElementById('availableMembersList');
    if (!panel || !listEl) return;

    const shouldShow = typeof forceState === 'boolean' ? forceState : panel.style.display === 'none';
    if (!shouldShow) {
        panel.style.display = 'none';
        return;
    }

    const existingIds = new Set(
        ((currentDetailGroup && currentDetailGroup.members) || []).map(m => String(m.userId).toLowerCase())
    );
    const available = allUsers.filter(u => !existingIds.has(String(u.id).toLowerCase()));

    listEl.innerHTML = available.length > 0
        ? available.map(u => `
            <label class="checkbox-item">
                <input type="checkbox" name="addDetailMemberIds" value="${escapeHtml(u.id)}">
                <span>${escapeHtml(u.name)}</span>
            </label>
        `).join('')
        : `<span style="color: var(--text-muted); font-size: 0.85rem;">Tất cả thành viên hiện có đều đã tham gia quỹ này.</span>`;

    panel.style.display = 'block';
}

function submitAddMembers() {
    if (!currentDetailGroupId) return;
    const selectedIds = Array.from(document.querySelectorAll('input[name="addDetailMemberIds"]:checked'))
        .map(cb => cb.value);

    if (selectedIds.length === 0) {
        alert('Vui lòng chọn ít nhất 1 thành viên để thêm vào quỹ.');
        return;
    }

    fetch(`${apiUrl}/${encodeURIComponent(currentDetailGroupId)}/members`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ memberIds: selectedIds })
    })
        .then(response => {
            if (!response.ok) throw new Error('Failed to add members');
            toggleAddMemberPanel(false);
            fetchGroupDetail();
            loadGroups();
        })
        .catch(error => {
            console.error('Error adding members:', error);
            alert('Không thể thêm thành viên vào quỹ.');
        });
}

function removeMemberFromGroup(userId) {
    if (!currentDetailGroupId || !userId) return;
    if (!confirm('Xóa thành viên này khỏi quỹ?')) return;

    fetch(`${apiUrl}/${encodeURIComponent(currentDetailGroupId)}/members/${encodeURIComponent(userId)}`, {
        method: 'DELETE'
    })
        .then(response => {
            if (!response.ok) throw new Error('Failed to remove member');
            fetchGroupDetail();
            loadGroups();
        })
        .catch(error => {
            console.error('Error removing member:', error);
            alert('Không thể xóa thành viên khỏi quỹ.');
        });
}

function showGroupNotice(message, type = 'success') {
    const noticeEl = document.getElementById('groupNotice');
    if (!noticeEl) return;
    const iconClass = type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check';
    noticeEl.className = `settlement-notice ${type === 'error' ? 'is-error' : 'is-success'}`;
    noticeEl.innerHTML = `<i class="fa-solid ${iconClass}"></i><span>${escapeHtml(message)}</span>`;
    noticeEl.style.display = 'flex';
    clearTimeout(noticeEl._hideTimer);
    noticeEl._hideTimer = setTimeout(() => {
        noticeEl.style.display = 'none';
    }, 4500);
}

function getInitials(name) {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function formatDateTime(dateStr) {
    if (!dateStr) return '—';
    const dt = new Date(dateStr);
    if (Number.isNaN(dt.getTime())) return '—';
    return dt.toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function formatMoney(amount) {
    return vndFormatter.format(amount || 0);
}

function escapeHtml(text) {
    if (text == null) return '';
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
