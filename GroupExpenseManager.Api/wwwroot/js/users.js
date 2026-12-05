// users.js

const apiUrl = window.buildApiUrl("/api/users");

document.addEventListener('DOMContentLoaded', () => {
    loadUsers();
});

function loadUsers() {
    const tableBody = document.getElementById('userTableBody');
    tableBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted);">Đang tải dữ liệu...</td></tr>`;

    fetch(apiUrl)
        .then(response => response.json())
        .then(data => {
            renderUsers(data);
        })
        .catch(error => {
            console.error('Error fetching users:', error);
            updateUserStats([]);
            tableBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--danger); padding: 32px;">Lỗi tải dữ liệu!</td></tr>`;
        });
}

function updateUserStats(users) {
    const countEl = document.getElementById('statUserCount');
    const badgeEl = document.getElementById('userCountBadge');
    const list = Array.isArray(users) ? users : [];
    if (countEl) countEl.textContent = `${list.length} người`;
    if (badgeEl) badgeEl.textContent = `${list.length} người`;
}

function renderUsers(users) {
    const tableBody = document.getElementById('userTableBody');
    updateUserStats(users);
    
    if (!users || users.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted); padding: 32px;">Chưa có người dùng nào.</td></tr>`;
        return;
    }

    tableBody.innerHTML = users.map(user => `
        <tr>
            <td data-label="Tên thành viên">${user.name}</td>
            <td data-label="Số điện thoại">${user.phoneNumber || '—'}</td>
            <td data-label="Thao tác">
                <div class="table-actions">
                    <button type="button" class="btn btn-warning btn-sm" title="Chỉnh sửa người dùng" onclick="openEditModal('${user.id}', '${user.name}', '${user.phoneNumber || ''}')">
                        <i class="fa-solid fa-pen"></i> <span>Sửa</span>
                    </button>
                    <button type="button" class="btn btn-danger btn-sm" title="Xóa người dùng" onclick="deleteUser('${user.id}')">
                        <i class="fa-solid fa-trash"></i> <span>Xóa</span>
                    </button>
                </div>
            </td>
        </tr>
    `).join('');
}

function openModal() {
    document.getElementById('modalTitle').innerText = "Thêm Người Dùng Mới";
    document.getElementById('userId').value = "";
    document.getElementById('userName').value = "";
    document.getElementById('userPhone').value = "";
    document.getElementById('userModal').style.display = 'flex';
}

function openEditModal(id, name, phoneNumber) {
    document.getElementById('modalTitle').innerText = "Chỉnh Sửa Người Dùng";
    document.getElementById('userId').value = id;
    document.getElementById('userName').value = name;
    document.getElementById('userPhone').value = phoneNumber || "";
    document.getElementById('userModal').style.display = 'flex';
}

function closeModal() {
    document.getElementById('userModal').style.display = 'none';
}

function saveUser() {
    const id = document.getElementById('userId').value;
    const name = document.getElementById('userName').value;
    const phoneNumber = document.getElementById('userPhone').value;

    if (!name) {
        alert('Vui lòng nhập tên!');
        return;
    }

    const dto = { name, phoneNumber };

    const method = id ? 'PUT' : 'POST';
    const url = id ? `${apiUrl}/${id}` : apiUrl;

    fetch(url, {
        method: method,
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(dto)
    })
    .then(response => {
        if (response.ok) {
            closeModal();
            loadUsers();
        } else {
            alert('Lưu thất bại!');
        }
    })
    .catch(error => console.error('Error saving user:', error));
}

function deleteUser(id) {
    if (!confirm('Bạn có chắc chắn muốn xóa người dùng này?')) return;

    fetch(`${apiUrl}/${id}`, {
        method: 'DELETE'
    })
    .then(response => {
        if (response.ok) {
            loadUsers();
        } else {
            alert('Xóa thất bại!');
        }
    })
    .catch(error => console.error('Error deleting user:', error));
}
