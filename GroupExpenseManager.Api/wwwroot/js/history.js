// history.js - Read-only history for archived Settlements & soft-deleted Expenses

const vndFormatter = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
let activeHistoryTab = 'settlements';
let currentSettlementHistory = [];
let currentHistoryItems = [];
let historySearchTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await window.Auth.requireAuth();
        await loadHistoryGroups();

        const params = new URLSearchParams(window.location.search);
        const tabParam = params.get('tab');
        if (tabParam === 'expenses' || tabParam === 'edits') {
            const btn = document.querySelector(`[data-history-tab="${tabParam}"]`);
            switchHistoryTab(tabParam, btn);
        } else {
            await loadSettlementHistory();
        }

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                closeHistoryItemsModal();
                closeHistoryImageModal();
            }
        });
    } catch { }
});

function formatMoney(amount) {
    return vndFormatter.format(Number(amount) || 0);
}

function switchHistoryTab(tab, btnEl) {
    activeHistoryTab = (tab === 'expenses' || tab === 'edits') ? tab : 'settlements';

    document.querySelectorAll('[data-history-tab]').forEach(b => {
        b.classList.toggle('active', b.dataset.historyTab === activeHistoryTab);
    });

    document.getElementById('settlementHistorySection').style.display = activeHistoryTab === 'settlements' ? 'block' : 'none';
    document.getElementById('deletedExpensesSection').style.display = activeHistoryTab === 'expenses' ? 'block' : 'none';
    document.getElementById('editLogsSection').style.display = activeHistoryTab === 'edits' ? 'block' : 'none';

    reloadActiveHistory();
}

function reloadActiveHistory() {
    if (activeHistoryTab === 'expenses') {
        return loadDeletedExpensesHistory();
    }
    if (activeHistoryTab === 'edits') {
        return loadEditLogsHistory();
    }
    return loadSettlementHistory();
}

async function loadHistoryGroups() {
    const select = document.getElementById('historyGroupSelect');
    const esc = window.Auth.escapeHtml;
    try {
        const res = await fetch(window.buildApiUrl('/api/groups'), { cache: 'no-store' });
        if (!res.ok) return;
        const groups = await res.json();
        if (Array.isArray(groups)) {
            select.innerHTML = '<option value="">Tất cả nhóm</option>' +
                groups.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');
        }
    } catch { }
}

function handleHistorySearchInput() {
    clearTimeout(historySearchTimer);
    historySearchTimer = setTimeout(() => reloadActiveHistory(), 220);
}

function onHistoryDateChange() {
    document.querySelectorAll('.history-preset-btn').forEach(btn => btn.classList.remove('active'));
    reloadActiveHistory();
}

function toIsoDateInput(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function applyHistoryDatePreset(preset, btnEl) {
    document.querySelectorAll('.history-preset-btn').forEach(btn => btn.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');

    const fromEl = document.getElementById('historyFromDate');
    const toEl = document.getElementById('historyToDate');
    const today = new Date();

    if (preset === 'all') {
        fromEl.value = '';
        toEl.value = '';
    } else if (preset === 'today') {
        const iso = toIsoDateInput(today);
        fromEl.value = iso;
        toEl.value = iso;
    } else if (preset === '7days') {
        const start = new Date(today);
        start.setDate(today.getDate() - 6);
        fromEl.value = toIsoDateInput(start);
        toEl.value = toIsoDateInput(today);
    } else if (preset === 'month') {
        const start = new Date(today.getFullYear(), today.getMonth(), 1);
        fromEl.value = toIsoDateInput(start);
        toEl.value = toIsoDateInput(today);
    }

    reloadActiveHistory();
}

function resetHistoryFilters() {
    document.getElementById('historySearchInput').value = '';
    document.getElementById('historyGroupSelect').value = '';
    const allBtn = document.querySelector('.history-preset-btn[data-preset="all"]');
    applyHistoryDatePreset('all', allBtn);
}

function buildFilterParams() {
    const search = document.getElementById('historySearchInput')?.value.trim() || '';
    const groupId = document.getElementById('historyGroupSelect')?.value || '';
    const fromDate = document.getElementById('historyFromDate')?.value || '';
    const toDate = document.getElementById('historyToDate')?.value || '';

    const params = new URLSearchParams();
    if (groupId) params.set('groupId', groupId);
    if (search) params.set('search', search);
    if (fromDate) params.set('fromDate', fromDate);
    if (toDate) params.set('toDate', toDate);
    return params;
}

async function loadSettlementHistory() {
    const body = document.getElementById('settlementHistoryBody');
    const params = buildFilterParams();

    body.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 32px;">Đang tải lịch sử thanh toán...</td></tr>`;

    try {
        const res = await fetch(window.buildApiUrl(`/api/settlements/history?${params.toString()}`), { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        currentSettlementHistory = Array.isArray(data) ? data : [];
        updateSettlementHistoryStats(currentSettlementHistory);
        renderSettlementHistoryTable(currentSettlementHistory);
    } catch (error) {
        console.error('Error loading settlement history:', error);
        updateSettlementHistoryStats([]);
        body.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--danger); padding: 32px;">Không thể tải lịch sử thanh toán!</td></tr>`;
    }
}

function updateSettlementHistoryStats(items) {
    const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    document.getElementById('historyStatCountLabel').textContent = 'Tổng giao dịch thanh toán';
    document.getElementById('historyStatTotalLabel').textContent = 'Tổng tiền đã thanh toán';
    document.getElementById('historyStatCount').textContent = `${items.length} giao dịch`;
    document.getElementById('historyStatTotal').textContent = formatMoney(total);
    document.getElementById('settlementHistoryBadge').textContent = `${items.length} giao dịch`;

    const latestEl = document.getElementById('historyStatLatest');
    latestEl.textContent = items.length > 0 ? formatDateTime(items[0].settledAt) : '—';
}

function renderSettlementHistoryTable(items) {
    const body = document.getElementById('settlementHistoryBody');
    const esc = window.Auth.escapeHtml;

    if (!items || items.length === 0) {
        body.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 36px;">Chưa có giao dịch thanh toán nào được lưu trữ phù hợp bộ lọc.</td></tr>`;
        return;
    }

    body.innerHTML = items.map(s => `
        <tr>
            <td data-label="Giao dịch">
                <div class="user-names">
                    <span class="debtor">${esc(s.fromUserName)}</span>
                    <i class="fa-solid fa-arrow-right" style="color: var(--text-muted); font-size: 0.8rem;"></i>
                    <span class="creditor">${esc(s.toUserName)}</span>
                </div>
            </td>
            <td class="col-compact" data-label="Nhóm"><span class="chip">${esc(s.groupName || 'Nhóm')}</span></td>
            <td class="col-compact" data-label="Số tiền"><strong style="color: #059669; font-size: 1rem;">${formatMoney(s.amount)}</strong></td>
            <td class="col-compact" data-label="Thời gian chốt sổ">${formatDateTime(s.settledAt)}</td>
            <td class="col-compact" data-label="Người thực hiện">
                <span class="chip chip-payer"><i class="fa-solid fa-user-check" style="font-size: 0.7rem;"></i> ${esc(s.createdBy || 'system')}</span>
            </td>
            <td data-label="Ghi chú">${s.note ? `<span style="color: var(--text-secondary);">${esc(s.note)}</span>` : '<span style="color: var(--text-muted);">—</span>'}</td>
        </tr>
    `).join('');
}

async function loadDeletedExpensesHistory() {
    const body = document.getElementById('historyTableBody');
    const params = buildFilterParams();

    body.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 32px;">Đang tải lịch sử...</td></tr>`;

    try {
        const res = await fetch(window.buildApiUrl(`/api/expenses/history?${params.toString()}`), { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        currentHistoryItems = Array.isArray(data) ? data : [];
        updateDeletedHistoryStats(currentHistoryItems);
        renderHistoryTable(currentHistoryItems);
    } catch (error) {
        console.error('Error loading history:', error);
        updateDeletedHistoryStats([]);
        body.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--danger); padding: 32px;">Không thể tải lịch sử đã xóa!</td></tr>`;
    }
}

function updateDeletedHistoryStats(items) {
    const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    document.getElementById('historyStatCountLabel').textContent = 'Tổng bill đã xóa';
    document.getElementById('historyStatTotalLabel').textContent = 'Tổng giá trị đã xóa';
    document.getElementById('historyStatCount').textContent = `${items.length} khoản`;
    document.getElementById('historyStatTotal').textContent = formatMoney(total);
    document.getElementById('historyResultBadge').textContent = `${items.length} mục`;

    const latestEl = document.getElementById('historyStatLatest');
    if (items.length > 0) {
        const latest = items[0];
        const ts = latest.deletedAt || latest.expenseDate;
        latestEl.textContent = formatDateTime(ts);
    } else {
        latestEl.textContent = '—';
    }
}

function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return `${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} • ${d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
}

function renderHistoryTable(items) {
    const body = document.getElementById('historyTableBody');
    const esc = window.Auth.escapeHtml;

    if (!items || items.length === 0) {
        body.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 36px;">Chưa có khoản chi nào đã xóa phù hợp bộ lọc.</td></tr>`;
        return;
    }

    body.innerHTML = items.map(item => {
        let titleHtml = `<div class="expense-title">${esc(item.title)}</div>`;
        try {
            const parsed = JSON.parse(item.title);
            if (Array.isArray(parsed)) {
                titleHtml = `<a href="#" class="expense-items-link" onclick="openHistoryItemsModal('${esc(item.id)}'); return false;"><i class="fa-solid fa-list-ul"></i><span>Danh sách đồ (${parsed.length})</span></a>`;
            }
        } catch { }

        const resolvedImg = item.imagePath ? window.resolveMediaUrl(item.imagePath) : '';
        const imageHtml = resolvedImg
            ? `<img src="${esc(resolvedImg)}" class="expense-thumb" alt="Ảnh bill" loading="lazy" onclick="openHistoryImageModal('${esc(resolvedImg)}')" title="Nhấn để phóng to">`
            : `<span style="color: var(--text-muted); font-size: 0.82rem;">—</span>`;

        const splitsHtml = item.splits && item.splits.length > 0
            ? `<div style="display: flex; flex-wrap: wrap; gap: 5px;">${item.splits.map(s => `
                <span class="chip">
                    <span style="font-weight: 500; color: var(--text-muted);">${esc(s.userName)}:</span>
                    <span style="font-weight: 700;">${formatMoney(s.owedAmount)}</span>
                </span>`).join('')}</div>`
            : `<span style="color: var(--text-muted);">—</span>`;

        const deleterRoleBadge = item.deletedByRole
            ? `<span class="rbac-badge ${item.deletedByRole === 'Admin' ? 'rbac-badge-admin' : 'rbac-badge-user'}">${esc(item.deletedByRole)}</span>`
            : '';

        return `
            <tr>
                <td class="col-title" data-label="Danh sách đồ">${titleHtml}</td>
                <td class="col-compact" data-label="Nhóm"><span class="chip">${esc(item.groupName || 'Nhóm')}</span></td>
                <td class="col-compact" data-label="Thời gian">
                    <div class="history-time-stack">
                        <div><small style="color: var(--text-muted);">Chi:</small> ${formatDateTime(item.expenseDate)}</div>
                        <div><small style="color: #b91c1c; font-weight: 600;">Xóa:</small> ${formatDateTime(item.deletedAt || item.expenseDate)}</div>
                    </div>
                </td>
                <td class="col-compact" data-label="Hình ảnh">${imageHtml}</td>
                <td class="col-compact" data-label="Người trả & Số tiền">
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <span class="chip chip-payer"><i class="fa-solid fa-user" style="font-size: 0.7rem;"></i>${esc(item.paidByName)}</span>
                        <strong style="color: var(--accent-primary);">${formatMoney(item.amount)}</strong>
                    </div>
                </td>
                <td class="col-splits" data-label="Chi tiết chia">${splitsHtml}</td>
                <td class="col-splits" data-label="Người xóa & Lý do">
                    <div class="history-reason-card">
                        <div class="history-deleter-meta">
                            <span><i class="fa-solid fa-user-slash"></i> <strong>${esc(item.deletedByName || 'Không rõ')}</strong></span>
                            ${deleterRoleBadge}
                        </div>
                        <div class="deleted-reason-text">${esc(item.deleteReason)}</div>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

function openHistoryItemsModal(expenseId) {
    const item = currentHistoryItems.find(x => String(x.id) === String(expenseId));
    if (!item) return;

    const esc = window.Auth.escapeHtml;
    let list = [];
    try {
        const parsed = JSON.parse(item.title);
        if (Array.isArray(parsed)) list = parsed;
    } catch { }

    document.getElementById('historyItemsSubtitle').textContent =
        `Người trả: ${item.paidByName}  |  Người xóa: ${item.deletedByName}`;

    const listEl = document.getElementById('historyItemsList');
    if (list.length === 0) {
        listEl.innerHTML = `<li class="items-popup-empty">Không có danh sách món đồ.</li>`;
    } else {
        listEl.innerHTML = list.map((sub, idx) => `
            <li class="items-popup-row">
                <span class="items-popup-name">
                    <span class="items-popup-index">${idx + 1}</span>
                    <span>${esc(sub.name || '')}</span>
                </span>
                <span class="items-popup-price">${formatMoney(sub.price || 0)}</span>
            </li>
        `).join('');
    }

    document.getElementById('historyItemsTotal').textContent = formatMoney(item.amount);
    document.getElementById('historyItemsModal').style.display = 'flex';
}

function closeHistoryItemsModal() {
    const modal = document.getElementById('historyItemsModal');
    if (modal) modal.style.display = 'none';
}

function openHistoryImageModal(url) {
    const modal = document.getElementById('historyImageModal');
    const img = document.getElementById('historyLightboxImg');
    if (modal && img) {
        img.src = url;
        modal.style.display = 'flex';
    }
}

function closeHistoryImageModal() {
    const modal = document.getElementById('historyImageModal');
    if (modal) modal.style.display = 'none';
}


async function loadEditLogsHistory() {
    const body = document.getElementById('editLogsBody');
    const esc = window.Auth.escapeHtml;
    const params = buildFilterParams();

    body.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 32px;">Đang tải vết chỉnh sửa...</td></tr>`;

    try {
        const res = await fetch(window.buildApiUrl(`/api/expenses/edit-logs?${params.toString()}`), { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const items = await res.json();
        const list = Array.isArray(items) ? items : [];

        document.getElementById('historyStatCountLabel').textContent = 'Tổng lượt chỉnh sửa';
        document.getElementById('historyStatTotalLabel').textContent = 'Trạng thái lưu vết';
        document.getElementById('historyStatCount').textContent = `${list.length} lượt sửa`;
        document.getElementById('historyStatTotal').textContent = 'Đã lưu vết đầy đủ';
        document.getElementById('historyStatLatest').textContent = list.length > 0 ? formatDateTime(list[0].editedAt) : '—';
        document.getElementById('editLogsBadge').textContent = `${list.length} lượt sửa`;

        if (list.length === 0) {
            body.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 36px;">Chưa có vết chỉnh sửa nào phù hợp bộ lọc.</td></tr>`;
            return;
        }

        body.innerHTML = list.map(l => `
            <tr>
                <td class="col-compact" data-label="Thời gian sửa">${formatDateTime(l.editedAt)}</td>
                <td class="col-compact" data-label="Nhóm"><span class="chip">${esc(l.groupName)}</span></td>
                <td class="col-compact" data-label="Người sửa">
                    <span class="chip chip-payer"><i class="fa-solid fa-user-pen" style="font-size: 0.7rem;"></i> ${esc(l.editedByName)} (@${esc(l.editedByUsername)})</span>
                </td>
                <td data-label="Lý do sửa">${l.editReason ? esc(l.editReason) : '<span style="color: var(--text-muted);">—</span>'}</td>
                <td data-label="Trước khi sửa"><div class="edit-log-old" style="font-size: 0.82rem;">${esc(l.previousSummary)}</div></td>
                <td data-label="Sau khi sửa"><div class="edit-log-new" style="font-size: 0.82rem;">${esc(l.newSummary)}</div></td>
            </tr>
        `).join('');
    } catch (error) {
        console.error('Error loading edit logs:', error);
        body.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--danger); padding: 32px;">Không thể tải lịch sử chỉnh sửa!</td></tr>`;
    }
}
