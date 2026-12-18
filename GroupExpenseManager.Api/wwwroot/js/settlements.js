// settlements.js - Net debt computation, per-member & per-pair settlement recording

const vndFormatter = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

let currentSettlements = [];
let currentMembers = [];
let currentMemberFilter = 'all';
let currentGroupName = '';
let activeDetailMemberName = '';
let pendingSettlementPayload = null;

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
            closeSettleConfirmModal();
            closeMemberDetailModal();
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
        return Promise.resolve();
    }

    if (subtitleEl) {
        subtitleEl.textContent = `${currentGroupName} · Nhấn vào ảnh đại diện hoặc tên để xem chi tiết`;
    }

    if (listContainer) {
        listContainer.innerHTML = `<div class="settlement-empty-state">Đang tính toán công nợ...</div>`;
    }

    return Promise.all([
        fetch(window.buildApiUrl(`/api/settlements?groupId=${encodeURIComponent(groupId)}`), { cache: 'no-store' }).then(res => {
            if (!res.ok) throw new Error('Failed to load settlements');
            return res.json();
        }),
        fetch(window.buildApiUrl('/api/users/directory'), { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : []))
            .catch(() => [])
    ])
        .then(([settlementsData, usersData]) => {
            currentSettlements = Array.isArray(settlementsData) ? settlementsData : [];
            currentMembers = buildMemberSummaries(currentSettlements, Array.isArray(usersData) ? usersData : []);
            updateSettlementStats(currentSettlements, currentMembers);
            updateFilterCounts(currentMembers);
            renderMemberCards();

            // Refresh open member detail modal if still visible
            const detailModal = document.getElementById('memberDetailModal');
            if (detailModal && detailModal.style.display === 'flex' && activeDetailMemberName) {
                openMemberDetail(encodeURIComponent(activeDetailMemberName));
            }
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

    const ensureMember = (rawName, userId = null) => {
        const name = (rawName || '').trim();
        if (!name) return null;
        const key = name.toLowerCase();
        if (!memberMap.has(key)) {
            memberMap.set(key, {
                id: userId || '',
                name,
                owes: [],
                receives: [],
                totalOwes: 0,
                totalReceives: 0
            });
        } else if (userId && !memberMap.get(key).id) {
            memberMap.get(key).id = userId;
        }
        return memberMap.get(key);
    };

    users.forEach(u => ensureMember(u.name, u.id));

    settlements.forEach(s => {
        const amount = Number(s.amount) || 0;
        const fromMember = ensureMember(s.fromUserName, s.fromUserId);
        const toMember = ensureMember(s.toUserName, s.toUserId);

        if (fromMember && toMember && amount > 0) {
            fromMember.owes.push({
                userId: s.toUserId || toMember.id,
                userName: toMember.name,
                amount
            });
            fromMember.totalOwes += amount;

            toMember.receives.push({
                userId: s.fromUserId || fromMember.id,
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
        const hasDebt = member.totalOwes > 0.01 || member.totalReceives > 0.01;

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

                        <div class="member-card-actions">
                            <button type="button" class="btn btn-secondary btn-sm"
                                onclick="openMemberDetail('${encodedName}')">
                                <i class="fa-regular fa-eye"></i> Chi tiết
                            </button>
                            <button type="button" class="btn btn-settle-cta btn-sm member-settle-btn"
                                onclick="openMemberSettleModal('${encodedName}')"
                                ${hasDebt ? '' : 'disabled'}
                                title="${hasDebt ? 'Thanh toán & lưu trữ toàn bộ công nợ của thành viên này' : 'Đã cân bằng 0 đ'}">
                                <i class="fa-solid fa-check-double"></i> ${hasDebt ? 'Thanh toán & Lưu trữ' : 'Đã cân bằng'}
                            </button>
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

    activeDetailMemberName = member.name;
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
                    <div class="detail-item-right">
                        <span class="detail-item-amount is-owes">${formatMoney(item.amount)}</span>
                        <button type="button" class="btn btn-primary btn-xs pair-settle-btn"
                            onclick="openPairSettleModal('${escapeHtml(member.id)}', '${encodeURIComponent(member.name)}', '${escapeHtml(item.userId)}', '${encodeURIComponent(item.userName)}', ${Number(item.amount)})">
                            <i class="fa-solid fa-check"></i> Thanh toán
                        </button>
                    </div>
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
                    <div class="detail-item-right">
                        <span class="detail-item-amount is-receives">${formatMoney(item.amount)}</span>
                        <button type="button" class="btn btn-primary btn-xs pair-settle-btn"
                            onclick="openPairSettleModal('${escapeHtml(item.userId)}', '${encodeURIComponent(item.userName)}', '${escapeHtml(member.id)}', '${encodeURIComponent(member.name)}', ${Number(item.amount)})">
                            <i class="fa-solid fa-check"></i> Thanh toán
                        </button>
                    </div>
                </div>
            `).join('')
            : `<div class="detail-empty-row">Chưa có ai nợ thành viên này.</div>`;
    }

    modal.style.display = 'flex';
}

function closeMemberDetailModal() {
    const modal = document.getElementById('memberDetailModal');
    if (modal) modal.style.display = 'none';
    activeDetailMemberName = '';
}

function openPairSettleModal(fromUserId, encodedFromName, toUserId, encodedToName, amount) {
    const groupId = document.getElementById('groupSelect').value;
    if (!groupId || !fromUserId || !toUserId) return;

    const fromUserName = decodeURIComponent(encodedFromName || '');
    const toUserName = decodeURIComponent(encodedToName || '');

    openConfirmModalWithPairs(
        `Thanh toán riêng cặp ${fromUserName} → ${toUserName}`,
        [{
            fromUserId,
            fromUserName,
            toUserId,
            toUserName,
            amount: Number(amount) || 0
        }]
    );
}

function openMemberSettleModal(encodedName) {
    const memberName = decodeURIComponent(encodedName || '');
    const member = currentMembers.find(m => m.name === memberName);
    if (!member) return;

    const pairs = [];
    member.owes.forEach(item => {
        pairs.push({
            fromUserId: member.id,
            fromUserName: member.name,
            toUserId: item.userId,
            toUserName: item.userName,
            amount: Number(item.amount) || 0
        });
    });
    member.receives.forEach(item => {
        pairs.push({
            fromUserId: item.userId,
            fromUserName: item.userName,
            toUserId: member.id,
            toUserName: member.name,
            amount: Number(item.amount) || 0
        });
    });

    if (pairs.length === 0) {
        showNotice(`${member.name} đã cân bằng công nợ (0 ₫).`, 'success');
        return;
    }

    openConfirmModalWithPairs(`Thanh toán công nợ cho ${member.name}`, pairs);
}

function openSettleConfirmModal() {
    const groupId = document.getElementById('groupSelect').value;
    if (!groupId) {
        showNotice('Vui lòng chọn nhóm trước khi thanh toán & lưu trữ.', 'error');
        return;
    }

    if (currentSettlements.length === 0) {
        showNotice('Toàn bộ thành viên trong nhóm đã cân bằng công nợ (0 ₫).', 'success');
        return;
    }

    openConfirmModalWithPairs(
        `Thanh toán toàn bộ công nợ trong ${currentGroupName || 'nhóm'}`,
        currentSettlements.map(s => ({
            fromUserId: s.fromUserId,
            fromUserName: s.fromUserName,
            toUserId: s.toUserId,
            toUserName: s.toUserName,
            amount: Number(s.amount) || 0
        }))
    );
}

function openConfirmModalWithPairs(scopeTitle, pairs) {
    const groupId = document.getElementById('groupSelect').value;
    const modal = document.getElementById('settleConfirmModal');
    if (!modal || !groupId) return;

    pendingSettlementPayload = {
        groupId,
        pairs
    };

    const total = pairs.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
    const scopeEl = document.getElementById('confirmScopeSubtitle');
    const groupNameEl = document.getElementById('confirmGroupName');
    const txCountEl = document.getElementById('confirmTxCount');
    const totalEl = document.getElementById('confirmTotalAmount');
    const listEl = document.getElementById('confirmTxList');
    const noteInput = document.getElementById('settleNoteInput');

    if (scopeEl) scopeEl.textContent = scopeTitle || '';
    if (groupNameEl) groupNameEl.textContent = currentGroupName || 'Nhóm đã chọn';
    if (txCountEl) txCountEl.textContent = `${pairs.length} giao dịch`;
    if (totalEl) totalEl.textContent = formatMoney(total);
    if (noteInput) noteInput.value = '';

    if (listEl) {
        listEl.innerHTML = pairs.map(s => `
            <div class="settlement-item settlement-item-compact">
                <div class="user-names">
                    <span class="debtor">${escapeHtml(s.fromUserName)}</span>
                    <i class="fa-solid fa-arrow-right" style="color: var(--text-muted); font-size: 0.8rem;"></i>
                    <span class="creditor">${escapeHtml(s.toUserName)}</span>
                </div>
                <div class="settlement-amount">${formatMoney(s.amount)}</div>
            </div>
        `).join('');
    }

    modal.style.display = 'flex';
}

function closeSettleConfirmModal() {
    const modal = document.getElementById('settleConfirmModal');
    if (modal) modal.style.display = 'none';
    pendingSettlementPayload = null;
}

async function confirmPendingSettlement() {
    if (!pendingSettlementPayload || !pendingSettlementPayload.pairs || pendingSettlementPayload.pairs.length === 0) {
        return;
    }

    const noteInput = document.getElementById('settleNoteInput');
    const note = noteInput ? noteInput.value.trim() : '';

    const confirmBtn = document.getElementById('confirmSettleBtn');
    const originalHtml = confirmBtn ? confirmBtn.innerHTML : '';
    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu trữ...';
    }

    try {
        const res = await fetch(window.buildApiUrl('/api/settlements'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                groupId: pendingSettlementPayload.groupId,
                note: note || null,
                items: pendingSettlementPayload.pairs.map(p => ({
                    fromUserId: p.fromUserId,
                    toUserId: p.toUserId,
                    amount: p.amount
                }))
            })
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showNotice(data.message || 'Có lỗi xảy ra khi thanh toán & lưu trữ.', 'error');
            return;
        }

        closeSettleConfirmModal();
        showNotice('Thanh toán & lưu trữ thành công! Công nợ đã được cập nhật và lưu vào Lịch Sử.', 'success');
        if (window.Auth && window.Auth.showToast) {
            window.Auth.showToast('Đã lưu giao dịch vào bảng Settlement & Lịch Sử.', 'success');
        }
        await loadSettlements();
    } catch (error) {
        console.error('Error recording settlement:', error);
        showNotice('Không thể kết nối máy chủ để thực hiện thanh toán.', 'error');
    } finally {
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = originalHtml;
        }
    }
}

function showNotice(message, type = 'success') {
    const noticeEl = document.getElementById('settlementNotice');
    if (!noticeEl) {
        alert(message);
        return;
    }

    const iconClass = type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check';
    const historyLink = type === 'success'
        ? ` <a href="./history.html?tab=settlements" style="color: inherit; font-weight: 700; text-decoration: underline; margin-left: 6px;">Xem Lịch Sử</a>`
        : '';

    noticeEl.className = `settlement-notice ${type === 'error' ? 'is-error' : 'is-success'}`;
    noticeEl.innerHTML = `<i class="fa-solid ${iconClass}"></i><span>${escapeHtml(message)}${historyLink}</span>`;
    noticeEl.style.display = 'flex';

    clearTimeout(noticeEl._hideTimer);
    noticeEl._hideTimer = setTimeout(() => {
        noticeEl.style.display = 'none';
    }, 6500);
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
