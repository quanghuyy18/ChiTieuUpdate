// app.js

// State
let currentGroupId = ""; // Should be set when a group is selected
const apiUrl = window.buildApiUrl("/api/expenses");
let currentItems = []; // Store items for the current expense session
let currentExpenses = []; // Cached expenses for client-side sorting
let selectedImageFile = null; // Pending image file to upload

// Default to showing all expenses (date empty)
// document.getElementById('expenseDate').valueAsDate = new Date();

// Load data on start (protected by Auth)
document.addEventListener('DOMContentLoaded', async () => {
    try {
        await window.Auth.requireAuth();
        loadGroups();
        loadUsersForSelect();
        loadUsersForCheckboxes();
    } catch { }
});

function loadGroups() {
    fetch(window.buildApiUrl('/api/groups'))
        .then(response => response.json())
        .then(data => {
            renderGroups(data);
            if (data.length > 0) {
                currentGroupId = data[0].id;
                const activeLabel = document.getElementById('activeGroupLabel');
                if (activeLabel) activeLabel.textContent = data[0].name;
                loadExpenses();
            } else {
                currentExpenses = [];
                updateExpenseStats([]);
                document.getElementById('expenseTableBody').innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 32px;">Vui lòng tạo nhóm trước.</td></tr>`;
            }
        })
        .catch(error => console.error('Error fetching groups:', error));
}

function renderGroups(groups) {
    const groupList = document.getElementById('groupList');
    if (!groups || groups.length === 0) {
        groupList.innerHTML = `<li class="category-item active">Chưa có nhóm</li>`;
        return;
    }

    groupList.innerHTML = groups.map((g, index) => `
        <li class="category-item ${index === 0 ? 'active' : ''}" onclick="selectGroup(this, '${g.id}')">
            <i class="fa-solid fa-users"></i> ${g.name}
        </li>
    `).join('');
}

function loadUsersForSelect() {
    const select = document.getElementById('paidBy');

    fetch(window.buildApiUrl('/api/users/directory'))
        .then(response => response.json())
        .then(data => {
            select.innerHTML = '<option value="">Chọn người trả</option>' +
                data.map(u => `<option value="${u.id}">${u.name}</option>`).join('');
        })
        .catch(error => console.error('Error fetching users for select:', error));
}

function loadUsersForCheckboxes() {
    const container = document.getElementById('itemParticipantsList');

    fetch(window.buildApiUrl('/api/users/directory'))
        .then(response => response.json())
        .then(data => {
            if (!data || data.length === 0) {
                container.innerHTML = '<span style="color: var(--text-muted);">Chưa có người dùng nào.</span>';
                return;
            }

            container.innerHTML = data.map(u => `
                <label class="checkbox-item">
                    <input type="checkbox" name="itemParticipants" value="${u.id}">
                    <span>${u.name}</span>
                </label>
            `).join('');
        })
        .catch(error => console.error('Error fetching users for checkboxes:', error));
}

function loadExpenses() {
    if (!currentGroupId) return;

    const date = document.getElementById('expenseDate').value;
    const tableBody = document.getElementById('expenseTableBody');

    tableBody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 32px;">Đang tải dữ liệu...</td></tr>`;

    let url = `${apiUrl}?groupId=${currentGroupId}`;
    if (date) {
        url += `&date=${date}`;
    }

    fetch(url)
        .then(response => {
            if (!response.ok) throw new Error('Network response was not ok');
            return response.json();
        })
        .then(data => {
            currentExpenses = Array.isArray(data) ? data : [];
            applyExpenseSortAndRender();
        })
        .catch(error => {
            console.error('Error fetching expenses:', error);
            currentExpenses = [];
            updateExpenseStats([]);
            tableBody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--danger); padding: 32px;">Lỗi tải dữ liệu từ server!</td></tr>`;
        });
}

function getExpenseSortTitle(exp) {
    try {
        const items = JSON.parse(exp.title);
        if (Array.isArray(items) && items.length > 0) {
            return items.map(item => (item.name || '').trim()).filter(Boolean).join(', ');
        }
    } catch (e) {
        // Plain text title
    }
    return (exp.title || '').trim();
}

function applyExpenseSortAndRender() {
    const sortSelect = document.getElementById('expenseSort');
    const sortMode = sortSelect ? sortSelect.value : 'date-desc';
    const sorted = [...currentExpenses];

    sorted.sort((a, b) => {
        if (sortMode === 'date-asc') {
            return new Date(a.date) - new Date(b.date);
        }
        if (sortMode === 'name-asc') {
            return getExpenseSortTitle(a).localeCompare(getExpenseSortTitle(b), 'vi', { sensitivity: 'base' });
        }
        if (sortMode === 'name-desc') {
            return getExpenseSortTitle(b).localeCompare(getExpenseSortTitle(a), 'vi', { sensitivity: 'base' });
        }
        return new Date(b.date) - new Date(a.date);
    });

    renderExpenses(sorted);
}

function updateExpenseStats(expenses) {
    const totalEl = document.getElementById('statTotalAmount');
    const countEl = document.getElementById('statExpenseCount');
    const latestEl = document.getElementById('statLatestExpense');
    const badgeEl = document.getElementById('expenseCountBadge');

    const list = Array.isArray(expenses) ? expenses : [];
    const activeList = list.filter(exp => !exp.isDeleted);
    const total = activeList.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);

    if (totalEl) totalEl.textContent = formatMoney(total);
    if (countEl) countEl.textContent = `${activeList.length} khoản`;
    if (badgeEl) badgeEl.textContent = `${activeList.length} mục`;
    if (latestEl) {
        if (activeList.length > 0) {
            const sorted = [...activeList].sort((a, b) => new Date(b.date) - new Date(a.date));
            latestEl.textContent = formatMoney(sorted[0].amount);
        } else {
            latestEl.textContent = '—';
        }
    }
}

function renderExpenses(expenses) {
    const tableBody = document.getElementById('expenseTableBody');
    updateExpenseStats(expenses);

    if (!expenses || expenses.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 32px;">Không có chi tiêu nào trong ngày này.</td></tr>`;
        return;
    }

    tableBody.innerHTML = expenses.map(exp => {
        const isDeleted = Boolean(exp.isDeleted);

        // Tạo chuỗi hiển thị chi tiết chia tiền hoặc lý do xóa nếu bill đã bị xóa
        const splitsHtml = isDeleted
            ? `<div class="deleted-reason-box">
                    <span class="deleted-badge"><i class="fa-solid fa-ban"></i> Đã xóa</span>
                    <span class="deleted-reason-text">${escapeHtml(exp.deleteReason || 'Không có lý do')}</span>
               </div>`
            : (exp.splits && exp.splits.length > 0
                ? `<div style="display: flex; flex-wrap: wrap; gap: 6px;">` +
                exp.splits.map(s => `
                    <span class="chip">
                        <span style="font-weight: 500; color: var(--text-muted);">${escapeHtml(s.userName)}:</span>
                        <span style="color: var(--text); font-weight: 700;">${formatMoney(s.owedAmount)}</span>
                    </span>
                  `).join('') +
                `</div>`
                : '<span style="color: var(--text-muted);">Chưa chia</span>');

        const expDate = new Date(exp.date);
        const timeStr = expDate.toLocaleTimeString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit'
        });
        const dateStr = expDate.toLocaleDateString('vi-VN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });

        let titleHtml = `<div class="expense-title">${escapeHtml(exp.title)}</div>`;
        try {
            const items = JSON.parse(exp.title);
            if (Array.isArray(items)) {
                titleHtml = `<a href="#" class="expense-items-link" onclick="openItemsPopup('${escapeHtml(exp.id)}'); return false;" title="Nhấn để xem danh sách đồ"><i class="fa-solid fa-list-ul"></i><span>Danh sách đồ</span></a>`;
            }
        } catch (e) {
            // Not JSON, use as is
        }

        const resolvedImageUrl = exp.imagePath ? window.resolveMediaUrl(exp.imagePath) : '';
        const imageHtml = resolvedImageUrl
            ? `<img src="${escapeHtml(resolvedImageUrl)}" class="expense-thumb" alt="Ảnh chi tiêu" title="Nhấn để phóng to" loading="lazy" decoding="async" onclick="openImageLightbox('${escapeHtml(resolvedImageUrl)}')">`
            : `<span style="color: var(--text-muted); font-size: 0.82rem;">—</span>`;

        const currentUser = window.Auth ? window.Auth.getCurrentUser() : null;
        const canDelete = Boolean(window.Auth && window.Auth.isAdmin())
            || Boolean(currentUser && exp.createdByUserId && String(exp.createdByUserId).toLowerCase() === String(currentUser.id).toLowerCase());

        const actionHtml = isDeleted
            ? `<span class="deleted-action-label"><i class="fa-solid fa-ban"></i> Đã xóa</span>`
            : (canDelete
                ? `<button type="button" class="btn btn-danger btn-sm" onclick="openDeleteModal('${exp.id}')" title="Xóa khoản chi này">
                       <i class="fa-solid fa-trash"></i> <span>Xóa</span>
                   </button>`
                : `<span style="color: var(--text-muted); font-size: 0.78rem;">Chỉ xem</span>`);

        return `
            <tr class="${isDeleted ? 'expense-row-deleted' : ''}">
                <td class="col-title" data-label="Tiêu đề">${titleHtml}</td>
                <td class="col-compact" data-label="Thời gian">
                    <div class="expense-time-box">
                        <span class="expense-time-hour"><i class="fa-regular fa-clock"></i> ${timeStr}</span>
                        <span class="expense-time-date">${dateStr}</span>
                    </div>
                </td>
                <td class="col-compact" data-label="Hình ảnh">${imageHtml}</td>
                <td class="col-compact" data-label="Người trả">
                    <span class="chip chip-payer">
                        <i class="fa-solid fa-user" style="font-size: 0.7rem;"></i>${escapeHtml(exp.paidByName || 'N/A')}
                    </span>
                </td>
                <td class="col-compact" data-label="Số tiền">
                    <span class="amount" style="font-size: 1.05rem;">${formatMoney(exp.amount)}</span>
                </td>
                <td class="col-splits" data-label="Chi tiết chia">${splitsHtml}</td>
                <td class="col-actions" data-label="Thao tác">
                    <div class="table-actions">
                        ${actionHtml}
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

let pendingDeleteExpenseId = null;

function openDeleteModal(id) {
    const exp = currentExpenses.find(e => String(e.id) === String(id));
    if (!exp || exp.isDeleted) return;

    pendingDeleteExpenseId = exp.id;
    const modal = document.getElementById('deleteExpenseModal');
    const summaryEl = document.getElementById('deleteExpenseSummary');
    const reasonInput = document.getElementById('deleteReasonInput');
    const errorEl = document.getElementById('deleteReasonError');
    const confirmBtn = document.getElementById('confirmDeleteBtn');

    if (!modal || !reasonInput) return;

    const d = new Date(exp.date);
    const timeStr = !isNaN(d.getTime())
        ? `${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} • ${d.toLocaleDateString('vi-VN', { year: 'numeric', month: '2-digit', day: '2-digit' })}`
        : '';

    if (summaryEl) {
        summaryEl.innerHTML = `
            <div><strong>Người trả:</strong> ${escapeHtml(exp.paidByName || 'N/A')}</div>
            <div><strong>Số tiền:</strong> ${formatMoney(exp.amount)}</div>
            ${timeStr ? `<div><strong>Thời gian:</strong> ${timeStr}</div>` : ''}
        `;
    }

    reasonInput.value = '';
    if (errorEl) errorEl.style.display = 'none';
    if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = '<i class="fa-solid fa-trash"></i> Xác nhận xóa';
    }

    modal.style.display = 'flex';
    setTimeout(() => reasonInput.focus(), 50);
}

function closeDeleteModal() {
    const modal = document.getElementById('deleteExpenseModal');
    if (modal) {
        modal.style.display = 'none';
    }
    pendingDeleteExpenseId = null;
}

async function confirmDeleteExpense() {
    if (!pendingDeleteExpenseId) return;

    const reasonInput = document.getElementById('deleteReasonInput');
    const errorEl = document.getElementById('deleteReasonError');
    const confirmBtn = document.getElementById('confirmDeleteBtn');
    const reason = reasonInput ? reasonInput.value.trim() : '';

    if (!reason) {
        if (errorEl) errorEl.style.display = 'block';
        if (reasonInput) reasonInput.focus();
        return;
    }

    if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xóa...';
    }

    try {
        const response = await fetch(`${apiUrl}/${pendingDeleteExpenseId}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ reason })
        });

        if (response.ok) {
            closeDeleteModal();
            loadExpenses();
        } else {
            let errMsg = 'Xóa thất bại!';
            try {
                const errData = await response.json();
                if (errData && errData.message) errMsg = errData.message;
            } catch (_) { }
            alert(errMsg);
            if (confirmBtn) {
                confirmBtn.disabled = false;
                confirmBtn.innerHTML = '<i class="fa-solid fa-trash"></i> Xác nhận xóa';
            }
        }
    } catch (error) {
        console.error('Error deleting expense:', error);
        alert('Có lỗi xảy ra khi xóa khoản chi.');
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = '<i class="fa-solid fa-trash"></i> Xác nhận xóa';
        }
    }
}

function openModal() {
    document.getElementById('expenseModal').style.display = 'flex';
    // Reset form
    document.getElementById('paidBy').value = '';
    currentItems = [];
    clearSelectedImage();
    renderItems();
    hideAddItemForm();
}

function handleImageSelected(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) {
        clearSelectedImage();
        return;
    }

    selectedImageFile = file;
    document.getElementById('imageUploadText').textContent = file.name;

    const reader = new FileReader();
    reader.onload = e => {
        const preview = document.getElementById('imagePreview');
        preview.src = e.target.result;
        document.getElementById('imagePreviewContainer').style.display = 'flex';
    };
    reader.readAsDataURL(file);
}

function clearSelectedImage() {
    selectedImageFile = null;
    const input = document.getElementById('expenseImage');
    const previewContainer = document.getElementById('imagePreviewContainer');
    const preview = document.getElementById('imagePreview');
    const uploadText = document.getElementById('imageUploadText');
    if (input) input.value = '';
    if (preview) preview.src = '';
    if (previewContainer) previewContainer.style.display = 'none';
    if (uploadText) uploadText.textContent = 'Chọn hình ảnh từ thiết bị';
}

let lightboxZoom = 1;
let lightboxBaseWidth = 0;
let isLightboxDragging = false;
let lightboxDragMoved = false;
let lightboxDragStartX = 0;
let lightboxDragStartY = 0;
let lightboxScrollStartLeft = 0;
let lightboxScrollStartTop = 0;
let lightboxInteractionsBound = false;

function initLightboxInteractions() {
    if (lightboxInteractionsBound) return;
    lightboxInteractionsBound = true;

    const viewport = document.getElementById('lightboxViewport');
    const img = document.getElementById('lightboxImage');
    if (!viewport || !img) return;

    img.addEventListener('load', () => {
        if (lightboxZoom === 1) {
            lightboxBaseWidth = img.clientWidth || 0;
        }
    });

    img.addEventListener('click', () => {
        if (lightboxDragMoved) {
            lightboxDragMoved = false;
            return;
        }
        if (lightboxZoom === 1) {
            setLightboxZoom(2);
        } else {
            resetLightboxZoom();
        }
    });

    viewport.addEventListener('wheel', (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        changeLightboxZoom(e.deltaY < 0 ? 0.25 : -0.25);
    }, { passive: false });

    viewport.addEventListener('mousedown', (e) => {
        if (lightboxZoom <= 1 || e.button !== 0) return;
        isLightboxDragging = true;
        lightboxDragMoved = false;
        lightboxDragStartX = e.clientX;
        lightboxDragStartY = e.clientY;
        lightboxScrollStartLeft = viewport.scrollLeft;
        lightboxScrollStartTop = viewport.scrollTop;
        viewport.classList.add('is-dragging');
    });

    window.addEventListener('mousemove', (e) => {
        if (!isLightboxDragging) return;
        const dx = e.clientX - lightboxDragStartX;
        const dy = e.clientY - lightboxDragStartY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
            lightboxDragMoved = true;
        }
        viewport.scrollLeft = lightboxScrollStartLeft - dx;
        viewport.scrollTop = lightboxScrollStartTop - dy;
    });

    window.addEventListener('mouseup', () => {
        if (!isLightboxDragging) return;
        isLightboxDragging = false;
        viewport.classList.remove('is-dragging');
    });

    document.addEventListener('keydown', (e) => {
        const lightbox = document.getElementById('imageLightboxModal');
        if (!lightbox || lightbox.style.display !== 'flex') return;

        if (e.key === 'Escape') {
            closeImageLightbox();
        } else if (e.key === '+' || e.key === '=') {
            e.preventDefault();
            changeLightboxZoom(0.25);
        } else if (e.key === '-') {
            e.preventDefault();
            changeLightboxZoom(-0.25);
        } else if (e.key === '0') {
            e.preventDefault();
            resetLightboxZoom();
        }
    });
}

function applyLightboxZoom(previousZoom = lightboxZoom) {
    const img = document.getElementById('lightboxImage');
    const viewport = document.getElementById('lightboxViewport');
    const zoomLabel = document.getElementById('lightboxZoomLabel');
    const zoomOutBtn = document.getElementById('zoomOutBtn');
    const zoomInBtn = document.getElementById('zoomInBtn');
    const zoomResetBtn = document.getElementById('zoomResetBtn');
    if (!img || !viewport) return;

    if (lightboxZoom !== 1 && !lightboxBaseWidth) {
        lightboxBaseWidth = img.clientWidth || Math.min(img.naturalWidth || 600, Math.max(260, viewport.clientWidth - 48));
    }

    const prevScrollRatioX = viewport.scrollWidth > viewport.clientWidth
        ? (viewport.scrollLeft + viewport.clientWidth / 2) / viewport.scrollWidth
        : 0.5;
    const prevScrollRatioY = viewport.scrollHeight > viewport.clientHeight
        ? (viewport.scrollTop + viewport.clientHeight / 2) / viewport.scrollHeight
        : 0.5;

    if (lightboxZoom === 1) {
        img.classList.remove('is-zoomed');
        img.style.width = '';
        viewport.classList.remove('is-pannable');
    } else {
        img.classList.add('is-zoomed');
        img.style.width = `${Math.round(lightboxBaseWidth * lightboxZoom)}px`;
        viewport.classList.toggle('is-pannable', lightboxZoom > 1);
    }

    if (zoomLabel) zoomLabel.textContent = `${Math.round(lightboxZoom * 100)}%`;
    if (zoomOutBtn) zoomOutBtn.disabled = lightboxZoom <= 0.5;
    if (zoomInBtn) zoomInBtn.disabled = lightboxZoom >= 4;
    if (zoomResetBtn) zoomResetBtn.disabled = lightboxZoom === 1;

    if (lightboxZoom > 1 && previousZoom !== lightboxZoom) {
        requestAnimationFrame(() => {
            viewport.scrollLeft = Math.max(0, viewport.scrollWidth * prevScrollRatioX - viewport.clientWidth / 2);
            viewport.scrollTop = Math.max(0, viewport.scrollHeight * prevScrollRatioY - viewport.clientHeight / 2);
        });
    }
}

function setLightboxZoom(nextZoom) {
    const prev = lightboxZoom;
    lightboxZoom = Math.min(4, Math.max(0.5, Math.round(nextZoom * 100) / 100));
    applyLightboxZoom(prev);
}

function changeLightboxZoom(delta) {
    setLightboxZoom(lightboxZoom + delta);
}

function resetLightboxZoom() {
    setLightboxZoom(1);
}

function openImageLightbox(imagePath) {
    initLightboxInteractions();

    const lightbox = document.getElementById('imageLightboxModal');
    const img = document.getElementById('lightboxImage');
    const downloadBtn = document.getElementById('lightboxDownloadBtn');
    const viewport = document.getElementById('lightboxViewport');
    if (!lightbox || !img) return;

    lightboxZoom = 1;
    lightboxBaseWidth = 0;
    lightboxDragMoved = false;
    img.classList.remove('is-zoomed');
    img.style.width = '';
    if (downloadBtn) {
        downloadBtn.href = imagePath;
        const cleanName = (imagePath.split('/').pop() || 'hinh-anh-chi-tieu.jpg').split('?')[0];
        downloadBtn.setAttribute('download', `chi-tieu-${cleanName}`);
    }

    lightbox.style.display = 'flex';
    img.src = imagePath;
    if (img.complete && img.naturalWidth > 0) {
        requestAnimationFrame(() => {
            if (lightboxZoom === 1 && img.clientWidth > 0) {
                lightboxBaseWidth = img.clientWidth;
            }
        });
    }
    applyLightboxZoom(1);

    if (viewport) {
        viewport.scrollTop = 0;
        viewport.scrollLeft = 0;
    }
}

function closeImageLightbox() {
    const lightbox = document.getElementById('imageLightboxModal');
    const img = document.getElementById('lightboxImage');
    const viewport = document.getElementById('lightboxViewport');
    isLightboxDragging = false;
    lightboxZoom = 1;
    lightboxBaseWidth = 0;
    if (viewport) viewport.classList.remove('is-dragging', 'is-pannable');
    if (lightbox) lightbox.style.display = 'none';
    if (img) {
        img.classList.remove('is-zoomed');
        img.style.width = '';
        img.src = '';
    }
}

function closeModal() {
    document.getElementById('expenseModal').style.display = 'none';
}

async function saveExpense() {
    const date = document.getElementById('expenseDate').value;
    const paidById = document.getElementById('paidBy').value;

    if (!paidById || currentItems.length === 0) {
        alert('Vui lòng chọn người trả và thêm ít nhất 1 món đồ!');
        return;
    }

    if (!currentGroupId) {
        alert('Vui lòng chọn nhóm!');
        return;
    }

    const saveBtn = document.getElementById('saveExpenseBtn');
    if (saveBtn) saveBtn.disabled = true;

    try {
        let imagePath = null;
        if (selectedImageFile) {
            const formData = new FormData();
            formData.append('file', selectedImageFile);

            const uploadRes = await fetch(`${apiUrl}/upload-image`, {
                method: 'POST',
                body: formData
            });

            if (!uploadRes.ok) {
                let errMsg = `Tải hình ảnh thất bại (HTTP ${uploadRes.status})`;
                if (uploadRes.status === 404) {
                    errMsg = 'Không tìm thấy API tải ảnh (HTTP 404). Vui lòng dừng và chạy lại (Restart) server trong Visual Studio để cập nhật code mới!';
                } else {
                    try {
                        const errBody = await uploadRes.json();
                        if (errBody && errBody.message) errMsg = errBody.message;
                    } catch (_) { }
                }
                alert(errMsg);
                return;
            }

            const uploadData = await uploadRes.json();
            imagePath = uploadData.imagePath || null;
        }

        // Lấy giờ hiện tại để lưu cùng ngày
        const now = new Date();
        let selectedDate;

        if (date) {
            selectedDate = new Date(date);
            selectedDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
        } else {
            selectedDate = new Date(); // Fallback to now if no date selected
        }

        // Lấy chuỗi thời gian theo giờ địa phương (không có chữ Z ở cuối)
        const tzoffset = selectedDate.getTimezoneOffset() * 60000;
        const localDateStr = (new Date(selectedDate - tzoffset)).toISOString().slice(0, -1);

        // Tính toán tổng tiền và chia tiền
        let totalAmount = 0;
        const userSplits = {};

        currentItems.forEach(item => {
            totalAmount += item.price;
            const share = item.price / item.participantIds.length;
            item.participantIds.forEach(userId => {
                if (!userSplits[userId]) {
                    userSplits[userId] = 0;
                }
                userSplits[userId] += share;
            });
        });

        const splitsList = Object.keys(userSplits).map(userId => ({
            userId: userId,
            owedAmount: userSplits[userId]
        }));

        const dto = {
            title: JSON.stringify(currentItems),
            amount: totalAmount,
            date: localDateStr,
            groupId: currentGroupId,
            paidById: paidById,
            imagePath: imagePath,
            splits: splitsList
        };

        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(dto)
        });

        if (response.ok) {
            closeModal();
            loadExpenses();
        } else {
            alert('Lưu thất bại!');
        }
    } catch (error) {
        console.error('Error saving expense:', error);
        alert('Có lỗi xảy ra khi lưu chi tiêu!');
    } finally {
        if (saveBtn) saveBtn.disabled = false;
    }
}

// New functions for item management
function showAddItemForm() {
    document.getElementById('addItemForm').style.display = 'block';
    // Reset item inputs
    document.getElementById('itemName').value = '';
    document.getElementById('itemPrice').value = '';
    const checkboxes = document.querySelectorAll('input[name="itemParticipants"]');
    checkboxes.forEach(cb => cb.checked = false);
}

function hideAddItemForm() {
    document.getElementById('addItemForm').style.display = 'none';
}

function addItem() {
    const name = document.getElementById('itemName').value;
    const price = parseFloat(document.getElementById('itemPrice').value);
    const checkboxes = document.querySelectorAll('input[name="itemParticipants"]:checked');
    const participantIds = Array.from(checkboxes).map(cb => cb.value);

    if (!name || !price || participantIds.length === 0) {
        alert('Vui lòng nhập đầy đủ tên đồ, giá và chọn ít nhất 1 người tham gia!');
        return;
    }

    currentItems.push({
        name: name,
        price: price,
        participantIds: participantIds
    });

    renderItems();
    hideAddItemForm();
}

function renderItems() {
    const container = document.getElementById('itemsList');
    const totalSpan = document.getElementById('totalAmount');

    if (currentItems.length === 0) {
        container.innerHTML = '<span style="color: var(--text-muted);">Chưa có món nào được thêm.</span>';
        totalSpan.textContent = '0 đ';
        return;
    }

    let total = 0;
    container.innerHTML = currentItems.map((item, index) => {
        total += item.price;
        return `
            <div class="item-row">
                <div>
                    <div style="font-weight: 600; color: var(--text);">${item.name}</div>
                    <div style="font-size: 0.8rem; color: var(--text-muted);">Số người: ${item.participantIds.length}</div>
                </div>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <span class="amount">${formatMoney(item.price)}</span>
                    <button type="button" class="btn btn-danger btn-sm" style="padding: 4px 9px;" onclick="removeItem(${index})" title="Xóa món này">
                        <i class="fa-solid fa-times"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    totalSpan.textContent = formatMoney(total);
}

function removeItem(index) {
    currentItems.splice(index, 1);
    renderItems();
}

function selectAllItemParticipants() {
    const checkboxes = document.querySelectorAll('input[name="itemParticipants"]');
    checkboxes.forEach(cb => cb.checked = true);
}

function selectGroup(element, groupId) {
    document.querySelectorAll('.category-item').forEach(el => el.classList.remove('active'));
    element.classList.add('active');
    currentGroupId = groupId;
    const activeLabel = document.getElementById('activeGroupLabel');
    if (activeLabel) activeLabel.textContent = element.textContent.trim();
    loadExpenses();
}

const vndFormatter = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

function formatMoney(amount) {
    return vndFormatter.format(amount);
}

function clearDateFilter() {
    document.getElementById('expenseDate').value = '';
    loadExpenses();
}

function selectAllParticipants() {
    const checkboxes = document.querySelectorAll('input[name="participants"]');
    checkboxes.forEach(cb => cb.checked = true);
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


function openItemsPopup(expenseId) {
    const exp = currentExpenses.find(e => String(e.id) === String(expenseId));
    const modal = document.getElementById('expenseItemsModal');
    const listEl = document.getElementById('itemsPopupList');
    const subtitleEl = document.getElementById('itemsPopupSubtitle');
    const totalEl = document.getElementById('itemsPopupTotal');

    if (!exp || !modal || !listEl || !subtitleEl || !totalEl) return;

    let items = [];
    try {
        const parsed = JSON.parse(exp.title);
        if (Array.isArray(parsed)) {
            items = parsed;
        }
    } catch (e) {
        items = [];
    }

    const d = new Date(exp.date);
    const timeStr = !isNaN(d.getTime())
        ? `${d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} • ${d.toLocaleDateString('vi-VN', { year: 'numeric', month: '2-digit', day: '2-digit' })}`
        : '';

    const metaParts = [];
    if (exp.paidByName) metaParts.push(`Người trả: ${exp.paidByName}`);
    if (timeStr) metaParts.push(timeStr);
    subtitleEl.textContent = metaParts.join('  |  ');

    if (items.length === 0) {
        listEl.innerHTML = `<li class="items-popup-empty">Không có mục đồ nào.</li>`;
    } else {
        listEl.innerHTML = items.map((item, idx) => `
            <li class="items-popup-row">
                <span class="items-popup-name">
                    <span class="items-popup-index">${idx + 1}</span>
                    <span>${escapeHtml(item.name || '')}</span>
                </span>
                <span class="items-popup-price">${formatMoney(item.price || 0)}</span>
            </li>
        `).join('');
    }

    totalEl.textContent = formatMoney(exp.amount || 0);
    modal.style.display = 'flex';
}

function closeItemsPopup() {
    const modal = document.getElementById('expenseItemsModal');
    if (modal) {
        modal.style.display = 'none';
    }
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const itemsModal = document.getElementById('expenseItemsModal');
        if (itemsModal && itemsModal.style.display === 'flex') {
            closeItemsPopup();
        }
        const deleteModal = document.getElementById('deleteExpenseModal');
        if (deleteModal && deleteModal.style.display === 'flex') {
            closeDeleteModal();
        }
    }
});
