// settlements.js

const vndFormatter = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

let currentSettlements = [];
let currentMembers = [];
let currentMemberFilter = 'all';
let currentGroupName = '';

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await window.Auth.requireAuth();
        const settleBtn = document.getElementById('openSettleBtn');
        if (settleBtn && !window.Auth.isAdmin()) {
            settleBtn.style.display = 'none';
        }
        loadGroupsForSelect();

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            closeMemberDetailModal();
            closeSettleConfirmModal();
        });
    } catch { }
});

function loadGroupsForSelect() {
    const select = document.getElementById('groupSelect');

    fetch(window.buildApiUrl('/api/groups'))
        .then(response => response.json())
        .then(data => {
            const groups = Array.isArray(data) ? data : [];
            select.innerHTML = '<option value="">Chọn Nhóm</option>' +
                groups.map(g => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join('');

            if (groups.length > 0) {
                select.value = groups[0].id;
                loadSettlements();
            } else {
                currentSettlements = [];
                currentMembers = [];
                updateSettlementStats([], []);
                renderMemberCards();
            }
        })
        .catch(error => {
            console.error('Error fetching groups:', error);
            const listContainer = document.getElementById('settlementList');
            if (listContainer) {
                listContainer.innerHTML = `<div class="settlement-empty-state is-error">Không thể tải danh sách nhóm.</div>`;
            }
        });
}

function loadSettlements() {
    const select = document.getElementById('groupSelect');
    const groupId = select ? select.value : '';
    const selectedOption = select && select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
    currentGroupName = groupId && selectedOption ? selectedOption.textContent.trim() : '';

    const listContainer = document.getElementById('settlementList');
    const subtitleEl = document.getElementById('settlementGroupSubtitle');

    if (!groupId) {
        currentSettlements = [];
        currentMembers = [];
        updateSettlementStats([], []);
        if (subtitleEl) subtitleEl.textContent = 'Chọn nhóm để xem tổng hợp công nợ thành viên';
        if (listContainer) {
            listContainer.innerHTML = `<div class="settlement-empty-state">Vui lòng chọn nhóm để xem quyết toán.</div>`;
        }
        return;
    }

    if (subtitleEl) {
        subtitleEl.textContent = `${currentGroupName} · Nhấn vào ảnh đại diện hoặc tên để xem chi tiết`;
    }

    if (listContainer) {
        listContainer.innerHTML = `<div class="settlement-empty-state">Đang tính toán công nợ...</div>`;
    }

    Promise.all([
        fetch(window.buildApiUrl(`/api/expenses/settlements?groupId=${encodeURIComponent(groupId)}`)).then(res => {
            if (!res.ok) throw new Error('Failed to load settlements');
            return res.json();
        }),
        fetch(window.buildApiUrl('/api/users/directory'))
            .then(res => (res.ok ? res.json() : []))
            .catch(() => [])
    ])
        .then(([settlementsData, usersData]) => {
            currentSettlements = Array.isArray(settlementsData) ? settlementsData : [];
            currentMembers = buildMemberSummaries(currentSettlements, Array.isArray(usersData) ? usersData : []);
            updateSettlementStats(currentSettlements, currentMembers);
            updateFilterCounts(currentMembers);
            renderMemberCards();
        })
        .catch(error => {
            console.error('Error fetching settlements:', error);
            currentSettlements = [];
            currentMembers = [];
            updateSettlementStats([], []);
            updateFilterCounts([]);
            if (listContainer) {
                listContainer.innerHTML = `<div class="settlement-empty-state is-error">Lỗi tính toán quyết toán!</div>`;
            }
        });
}

function buildMemberSummaries(settlements, users) {
    const memberMap = new Map();

    const ensureMember = (rawName, phoneNumber = null) => {
        const name = (rawName || '').trim();
        if (!name) return null;
        const key = name.toLowerCase();
        if (!memberMap.has(key)) {
            memberMap.set(key, {
                name,
                phoneNumber: phoneNumber || null,
                owes: [],
                receives: [],
                totalOwes: 0,
                totalReceives: 0
            });
        } else if (phoneNumber && !memberMap.get(key).phoneNumber) {
            memberMap.get(key).phoneNumber = phoneNumber;
        }
        return memberMap.get(key);
    };

    users.forEach(u => ensureMember(u.name, u.phoneNumber));

    settlements.forEach(s => {
        const amount = Number(s.amount) || 0;
        const fromMember = ensureMember(s.fromUserName);
        const toMember = ensureMember(s.toUserName);

        if (fromMember && toMember && amount > 0) {
            fromMember.owes.push({
                userName: toMember.name,
                amount
            });
            fromMember.totalOwes += amount;

            toMember.receives.push({
                userName: fromMember.name,
                amount
            });
            toMember.totalReceives += amount;
        }
    });

    const members = Array.from(memberMap.values());
    members.forEach(m => {
        m.owes.sort((a, b) => b.amount - a.amount);
        m.receives.sort((a, b) => b.amount - a.amount);
    });

    members.sort((a, b) => {
        const volumeA = a.totalOwes + a.totalReceives;
        const volumeB = b.totalOwes + b.totalReceives;
        const activeA = volumeA > 0 ? 1 : 0;
        const activeB = volumeB > 0 ? 1 : 0;
        if (activeA !== activeB) return activeB - activeA;
        if (volumeA !== volumeB) return volumeB - volumeA;
        return a.name.localeCompare(b.name, 'vi', { sensitivity: 'base' });
    });

    return members;
}

function updateSettlementStats(settlements, members) {
    const countEl = document.getElementById('statSettlementCount');
    const totalEl = document.getElementById('statSettlementTotal');
    const involvedEl = document.getElementById('statInvolvedMembers');

    const list = Array.isArray(settlements) ? settlements : [];
    const total = list.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
    const involvedCount = (Array.isArray(members) ? members : [])
        .filter(m => m.totalOwes > 0 || m.totalReceives > 0)
        .length;

    if (totalEl) totalEl.textContent = formatMoney(total);
    if (countEl) countEl.textContent = `${list.length} giao dịch`;
    if (involvedEl) involvedEl.textContent = `${involvedCount} thành viên`;
}

function updateFilterCounts(members) {
    const list = Array.isArray(members) ? members : [];
    const owesCount = list.filter(m => m.totalOwes > 0).length;
    const receivesCount = list.filter(m => m.totalReceives > 0).length;
    const balancedCount = list.filter(m => m.totalOwes === 0 && m.totalReceives === 0).length;

    const allEl = document.getElementById('filterCountAll');
    const owesEl = document.getElementById('filterCountOwes');
    const receivesEl = document.getElementById('filterCountReceives');
    const balancedEl = document.getElementById('filterCountBalanced');

    if (allEl) allEl.textContent = list.length;
    if (owesEl) owesEl.textContent = owesCount;
    if (receivesEl) receivesEl.textContent = receivesCount;
    if (balancedEl) balancedEl.textContent = balancedCount;
}

function setMemberFilter(filter) {
    currentMemberFilter = filter;
    document.querySelectorAll('.filter-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.filter === filter);
    });
    renderMemberCards();
}

function getFilteredMembers() {
    if (currentMemberFilter === 'owes') {
        return currentMembers.filter(m => m.totalOwes > 0);
    }
    if (currentMemberFilter === 'receives') {
        return currentMembers.filter(m => m.totalReceives > 0);
    }
    if (currentMemberFilter === 'balanced') {
        return currentMembers.filter(m => m.totalOwes === 0 && m.totalReceives === 0);
    }
    return currentMembers;
}

function getMemberStatus(member) {
    if (member.totalOwes > 0 && member.totalReceives > 0) {
        return {
            label: 'Cần trả & Nhận',
            badgeClass: 'status-mixed',
            avatarClass: 'avatar-brand',
            subtitle: `${member.owes.length} khoản trả · ${member.receives.length} khoản nhận`
        };
    }
    if (member.totalOwes > 0) {
        return {
            label: 'Cần trả',
            badgeClass: 'status-owes',
            avatarClass: 'avatar-owes',
            subtitle: `${member.owes.length} khoản cần thanh toán`
        };
    }
    if (member.totalReceives > 0) {
        return {
            label: 'Được nhận',
            badgeClass: 'status-receives',
            avatarClass: 'avatar-receives',
            subtitle: `${member.receives.length} khoản được nhận`
        };
    }
    return {
        label: 'Đã cân bằng',
        badgeClass: 'status-balanced',
        avatarClass: 'avatar-brand',
        subtitle: 'Không phát sinh công nợ'
    };
}

function renderMemberCards() {
    const listContainer = document.getElementById('settlementList');
    const badgeEl = document.getElementById('settlementCountBadge');
    if (!listContainer) return;

    const filtered = getFilteredMembers();
    if (badgeEl) badgeEl.textContent = `${filtered.length} thành viên`;

    if (currentMembers.length === 0) {
        listContainer.innerHTML = `
            <div class="settlement-empty-state is-success">
                <i class="fa-solid fa-circle-check"></i>
                <div>Chưa có thành viên nào trong danh sách.</div>
            </div>
        `;
        return;
    }

    if (filtered.length === 0) {
        const emptyMessages = {
            owes: 'Không có thành viên nào đang nợ tiền trong nhóm này.',
            receives: 'Không có thành viên nào đang được nhận tiền trong nhóm này.',
            balanced: 'Chưa có thành viên nào cân bằng hoàn toàn công nợ.',
            all: 'Không có dữ liệu công nợ.'
        };
        listContainer.innerHTML = `
            <div class="settlement-empty-state">
                <i class="fa-regular fa-face-smile"></i>
                <div>${emptyMessages[currentMemberFilter] || emptyMessages.all}</div>
            </div>
        `;
        return;
    }

    listContainer.innerHTML = `
        <div class="member-cards-grid">
            ${filtered.map(member => {
        const status = getMemberStatus(member);
        const initials = getInitials(member.name);
        const encodedName = encodeURIComponent(member.name);
        const owesClass = member.totalOwes > 0 ? 'metric-value-owes' : 'metric-value-zero';
        const receivesClass = member.totalReceives > 0 ? 'metric-value-receives' : 'metric-value-zero';

        return `
                    <article class="member-settlement-card">
                        <div class="member-card-top">
                            <div class="member-identity">
                                <button type="button" class="member-avatar ${status.avatarClass}"
                                    onclick="openMemberDetail('${encodedName}')"
                                    title="Xem chi tiết công nợ của ${escapeHtml(member.name)}"
                                    aria-label="Xem chi tiết công nợ của ${escapeHtml(member.name)}">
                                    ${escapeHtml(initials)}
                                </button>
                                <div class="member-identity-text">
                                    <button type="button" class="member-name-btn"
                                        onclick="openMemberDetail('${encodedName}')">
                                        ${escapeHtml(member.name)}
                                    </button>
                                    <div class="member-submeta">${escapeHtml(status.subtitle)}</div>
                                </div>
                            </div>
                            <span class="member-status-badge ${status.badgeClass}">${status.label}</span>
                        </div>

                        <div class="member-card-metrics">
                            <div class="member-metric">
                                <span class="member-metric-label">Đang nợ</span>
                                <span class="member-metric-value ${owesClass}">${formatMoney(member.totalOwes)}</span>
                            </div>
                            <div class="member-metric">
                                <span class="member-metric-label">Được nhận</span>
                                <span class="member-metric-value ${receivesClass}">${formatMoney(member.totalReceives)}</span>
                            </div>
                        </div>

                        <div class="member-card-hint">
                            <span>Nhấn vào ảnh đại diện hoặc tên để xem chi tiết</span>
                            <i class="fa-solid fa-chevron-right"></i>
                        </div>
                    </article>
                `;
    }).join('')}
        </div>
    `;
}

function openMemberDetail(encodedName) {
    const memberName = decodeURIComponent(encodedName || '');
    const member = currentMembers.find(m => m.name === memberName);
    const modal = document.getElementById('memberDetailModal');
    if (!member || !modal) return;

    const status = getMemberStatus(member);
    const avatarEl = document.getElementById('detailAvatar');
    const nameEl = document.getElementById('detailMemberName');
    const metaEl = document.getElementById('detailMemberMeta');
    const totalOwesEl = document.getElementById('detailTotalOwes');
    const totalReceivesEl = document.getElementById('detailTotalReceives');
    const owesListEl = document.getElementById('detailOwesList');
    const receivesListEl = document.getElementById('detailReceivesList');

    if (avatarEl) {
        avatarEl.className = `member-avatar member-avatar-lg ${status.avatarClass}`;
        avatarEl.textContent = getInitials(member.name);
    }
    if (nameEl) nameEl.textContent = member.name;
    if (metaEl) metaEl.textContent = currentGroupName ? `${currentGroupName} · ${status.subtitle}` : status.subtitle;
    if (totalOwesEl) totalOwesEl.textContent = `Tổng: ${formatMoney(member.totalOwes)}`;
    if (totalReceivesEl) totalReceivesEl.textContent = `Tổng: ${formatMoney(member.totalReceives)}`;

    if (owesListEl) {
        owesListEl.innerHTML = member.owes.length > 0
            ? member.owes.map(item => `
                <div class="detail-item-row">
                    <div class="detail-person">
                        <span class="detail-person-avatar avatar-receives">${escapeHtml(getInitials(item.userName))}</span>
                        <div>
                            <div class="detail-person-name">${escapeHtml(item.userName)}</div>
                            <div class="detail-person-role">${escapeHtml(member.name)} cần trả ${escapeHtml(item.userName)}</div>
                        </div>
                    </div>
                    <span class="detail-item-amount is-owes">${formatMoney(item.amount)}</span>
                </div>
            `).join('')
            : `<div class="detail-empty-row">Không có khoản nợ nào.</div>`;
    }

    if (receivesListEl) {
        receivesListEl.innerHTML = member.receives.length > 0
            ? member.receives.map(item => `
                <div class="detail-item-row">
                    <div class="detail-person">
                        <span class="detail-person-avatar avatar-owes">${escapeHtml(getInitials(item.userName))}</span>
                        <div>
                            <div class="detail-person-name">${escapeHtml(item.userName)}</div>
                            <div class="detail-person-role">${escapeHtml(item.userName)} cần trả ${escapeHtml(member.name)}</div>
                        </div>
                    </div>
                    <span class="detail-item-amount is-receives">${formatMoney(item.amount)}</span>
                </div>
            `).join('')
            : `<div class="detail-empty-row">Chưa có ai nợ thành viên này.</div>`;
    }

    modal.style.display = 'flex';
}

function closeMemberDetailModal() {
    const modal = document.getElementById('memberDetailModal');
    if (modal) modal.style.display = 'none';
}

function openSettleConfirmModal() {
    const groupId = document.getElementById('groupSelect').value;
    if (!groupId) {
        showNotice('Vui lòng chọn nhóm trước khi thanh toán & lưu trữ.', 'error');
        return;
    }

    const modal = document.getElementById('settleConfirmModal');
    if (!modal) return;

    const total = currentSettlements.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
    const groupNameEl = document.getElementById('confirmGroupName');
    const txCountEl = document.getElementById('confirmTxCount');
    const totalEl = document.getElementById('confirmTotalAmount');
    const listEl = document.getElementById('confirmTxList');

    if (groupNameEl) groupNameEl.textContent = currentGroupName || 'Nhóm đã chọn';
    if (txCountEl) txCountEl.textContent = `${currentSettlements.length} giao dịch`;
    if (totalEl) totalEl.textContent = formatMoney(total);

    if (listEl) {
        listEl.innerHTML = currentSettlements.length > 0
            ? currentSettlements.map(s => `
                <div class="settlement-item settlement-item-compact">
                    <div class="user-names">
                        <span class="debtor">${escapeHtml(s.fromUserName)}</span>
                        <i class="fa-solid fa-arrow-right" style="color: var(--text-muted); font-size: 0.8rem;"></i>
                        <span class="creditor">${escapeHtml(s.toUserName)}</span>
                    </div>
                    <div class="settlement-amount">${formatMoney(s.amount)}</div>
                </div>
            `).join('')
            : `<div class="detail-empty-row">Hiện không còn giao dịch công nợ phát sinh. Xác nhận để lưu trữ các chi tiêu hiện tại của nhóm.</div>`;
    }

    modal.style.display = 'flex';
}

function closeSettleConfirmModal() {
    const modal = document.getElementById('settleConfirmModal');
    if (modal) modal.style.display = 'none';
}

function confirmSettleAll() {
    const groupId = document.getElementById('groupSelect').value;
    if (!groupId) return;

    const confirmBtn = document.getElementById('confirmSettleBtn');
    const originalHtml = confirmBtn ? confirmBtn.innerHTML : '';
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xử lý...';
    }

    fetch(window.buildApiUrl(`/api/expenses/settle?groupId=${encodeURIComponent(groupId)}`), {
        method: 'POST'
    })
        .then(response => {
            if (response.ok) {
                closeSettleConfirmModal();
                showNotice('Thanh toán thành công! Toàn bộ chi tiêu hiện tại đã được lưu trữ.', 'success');
                loadSettlements();
            } else {
                showNotice('Có lỗi xảy ra khi thanh toán & lưu trữ.', 'error');
            }
        })
        .catch(error => {
            console.error('Error settling expenses:', error);
            showNotice('Không thể kết nối máy chủ để thực hiện thanh toán.', 'error');
        })
        .finally(() => {
            if (confirmBtn) {
                confirmBtn.disabled = false;
                confirmBtn.innerHTML = originalHtml;
            }
        });
}

function showNotice(message, type = 'success') {
    const noticeEl = document.getElementById('settlementNotice');
    if (!noticeEl) {
        alert(message);
        return;
    }

    const iconClass = type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check';
    noticeEl.className = `settlement-notice ${type === 'error' ? 'is-error' : 'is-success'}`;
    noticeEl.innerHTML = `<i class="fa-solid ${iconClass}"></i><span>${escapeHtml(message)}</span>`;
    noticeEl.style.display = 'flex';

    clearTimeout(noticeEl._hideTimer);
    noticeEl._hideTimer = setTimeout(() => {
        noticeEl.style.display = 'none';
    }, 5000);
}

function getInitials(name) {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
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
