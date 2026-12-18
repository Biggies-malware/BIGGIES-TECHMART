
const API = (window.BIGGIES_API_BASE || 'http://localhost:4000/api').replace(/\/$/, '');
const $ = selector => document.querySelector(selector);
const money = n => '₦' + Number(n || 0).toLocaleString('en-NG');

let token = localStorage.getItem('biggies_admin_token');
let me = null;
let products = [];
let orders = [];

// ========================================
// API REQUEST FUNCTION
// Supports JSON and image FormData uploads
// ========================================

async function request(path, opts = {}) {
  const isFormData = opts.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(opts.headers || {})
  };

  const r = await fetch(API + path, {
    ...opts,
    headers
  });

  if (r.status === 401 && path !== '/auth/login') {
    logout();
    throw Error('Your session has expired. Please sign in again.');
  }

  const data = await r.json().catch(() => ({}));

  if (!r.ok) {
    throw Error(data.error || 'Request failed');
  }

  return data;
}


// ========================================
// GENERAL MESSAGES
// ========================================

function message(t) {
  $('#admin-message').textContent = t;
  $('#admin-message').hidden = !t;
}


// ========================================
// NAVIGATION
// ========================================

function showTab(id) {
  document.querySelectorAll('.panel').forEach(x => {
    x.classList.toggle('active', x.id === id);
  });

  document.querySelectorAll('.nav').forEach(x => {
    x.classList.toggle('active', x.dataset.tab === id);
  });

  $('#page-title').textContent = {
    overview: 'Overview',
    products: 'Products & inventory',
    orders: 'Orders',
    staff: 'Staff & permissions'
  }[id];

  if (id === 'products') loadProducts();
  if (id === 'orders') loadOrders();
  if (id === 'staff') loadStaff();
}

window.showTab = showTab;

document.querySelectorAll('.nav').forEach(b => {
  b.onclick = () => showTab(b.dataset.tab);
});


// ========================================
// LOGIN
// ========================================

async function login(e) {
  e.preventDefault();

  $('#login-error').textContent = '';

  try {
    const d = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: $('#login-email').value,
        password: $('#login-password').value
      })
    });

    token = d.token;

    localStorage.setItem('biggies_admin_token', token);

    me = d.user;

    await boot();

  } catch (err) {
    $('#login-error').textContent = err.message;
  }
}



// ========================================
// ADMIN PROFILE PICTURE DISPLAY
// ========================================

function renderAdminProfile() {
  const image = $('#admin-profile-image');
  const fallback = $('#admin-avatar-fallback');

  if (!image || !fallback) {
    console.error('Profile picture HTML elements not found.');
    return;
  }

  const imageUrl = me?.profileImageUrl;

  if (!imageUrl) {
    image.removeAttribute('src');
    image.hidden = true;
    fallback.hidden = false;
    return;
  }

  // Ensure relative upload URLs use the API server.
  const fullImageUrl = imageUrl.startsWith('/')
    ? new URL(imageUrl, new URL(API).origin).href
    : imageUrl;

  image.onerror = () => {
    console.error('Could not load profile picture:', fullImageUrl);
    image.hidden = true;
    fallback.hidden = false;
  };

  image.onload = () => {
    image.hidden = false;
    fallback.hidden = true;
  };

  image.src = fullImageUrl + (fullImageUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
}


// ========================================
// UPLOAD MY PROFILE PICTURE
// ========================================

async function uploadMyProfilePicture(file) {
  if (!file) {
    throw Error('Please select a picture.');
  }

  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw Error('Choose a JPG, PNG or WebP image.');
  }

  if (file.size > 5 * 1024 * 1024) {
    throw Error('Image is too large. Maximum size is 5MB.');
  }

  const formData = new FormData();
  formData.append('image', file);

  message('Uploading profile picture...');

  const result = await request('/auth/profile-picture', {
    method: 'POST',
    body: formData
  });

  // Get the latest profile information from the server.
  me = await request('/auth/me');

  renderAdminProfile();

  message('Profile picture uploaded successfully!');

  return result;
}


// ========================================
// OWN PROFILE PICTURE UPLOAD CONTROL
// ========================================

const profilePictureButton = $('#change-profile-picture');
const profilePictureInput = $('#profile-picture-file');

if (profilePictureButton && profilePictureInput) {

  profilePictureButton.addEventListener('click', () => {
    profilePictureInput.click();
  });

  profilePictureInput.addEventListener('change', async event => {
    const file = event.target.files[0];

    if (!file) return;

    try {
      profilePictureButton.disabled = true;
      profilePictureButton.textContent = 'Uploading...';

      await uploadMyProfilePicture(file);

    } catch (error) {
      console.error('Profile picture upload failed:', error);
      message('Profile picture upload failed: ' + error.message);

    } finally {
      profilePictureButton.disabled = false;
      profilePictureButton.textContent = 'Change picture';
      profilePictureInput.value = '';
    }
  });

} else {
  console.error('Profile picture upload controls were not found.');
}


// ========================================
// LOGOUT
// ========================================

function logout() {
  token = null;
  me = null;

  localStorage.removeItem('biggies_admin_token');

  $('#admin-app').hidden = true;
  $('#login-screen').hidden = false;
}


// ========================================
// DASHBOARD INITIALISATION
// ========================================

async function boot() {
  try {
    me = await request('/auth/me');

    $('#login-screen').hidden = true;
    $('#admin-app').hidden = false;

    $('#admin-name').textContent = me.name;
    $('#admin-role').textContent = me.role.replaceAll('_', ' ');

    renderAdminProfile();

    await Promise.all([
      loadProducts(),
      loadOrders()
    ]);

    message('Connected to the BIGGIES TECHMART database.');

  } catch (e) {
    message(e.message);
  }
}


// ========================================
// SECURITY: ESCAPE HTML
// ========================================

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}


// ========================================
// LOAD PRODUCTS WITH PRODUCT IMAGES
// ========================================

async function loadProducts() {
  try {
    products = await request('/products');

    $('#product-rows').innerHTML = products.map(p => `
      <tr>
        <td>
          ${
            p.imageUrl
              ? `<img
                   src="${esc(p.imageUrl)}"
                   alt="${esc(p.name)}"
                   loading="lazy"
                   style="width:65px;height:65px;object-fit:cover;border-radius:8px;"
                   onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
                 >
                 <span style="display:none;width:65px;height:65px;background:#eee;border-radius:8px;align-items:center;justify-content:center;font-size:10px;">
                   No image
                 </span>`
              : `<span style="display:flex;width:65px;height:65px;background:#eee;border-radius:8px;align-items:center;justify-content:center;font-size:10px;">
                   No image
                 </span>`
          }
        </td>

        <td>
          <b>${esc(p.name)}</b><br>
          <small>${esc(p.sku || '')}</small>
        </td>

        <td>${esc(p.category)}</td>

        <td>${money(p.price)}</td>

        <td>${p.stock}</td>

        <td>
          <button onclick="editProduct('${esc(p.id)}')">
            Edit
          </button>

          <button onclick="archiveProduct('${esc(p.id)}')">
            Archive
          </button>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="6">No products found.</td></tr>';

    $('#stat-products').textContent = products.length;

    $('#stat-stock').textContent = products.reduce(
      (a, p) => a + p.stock, 0
    );

  } catch (e) {
    message(e.message);
  }
}


// ========================================
// PRODUCT IMAGE PREVIEW
// ========================================

const imageInput = $('#p-image-file');
const imagePreview = $('#p-image-preview');
const imageStatus = $('#image-upload-status');

function showImagePreview(src, status) {
  imagePreview.src = src || '';
  imagePreview.style.display = src ? 'block' : 'none';

  imageStatus.textContent = status || '';
}

imageInput.addEventListener('change', () => {
  const file = imageInput.files[0];

  if (!file) return;

  const allowedTypes = [
    'image/jpeg',
    'image/png',
    'image/webp'
  ];

  if (!allowedTypes.includes(file.type)) {
    imageInput.value = '';

    showImagePreview(
      '',
      'Invalid image format. Choose JPG, PNG or WebP.'
    );

    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    imageInput.value = '';

    showImagePreview(
      '',
      'Image is too large. Maximum size is 5MB.'
    );

    return;
  }

  const previewURL = URL.createObjectURL(file);

  showImagePreview(
    previewURL,
    `Selected: ${file.name}`
  );
});


// ========================================
// RESET PRODUCT FORM
// ========================================

function resetProductForm() {
  $('#product-form').reset();

  $('#product-id').value = '';

  imageInput.value = '';

  showImagePreview(
    '',
    'Choose a product image (JPG, PNG or WebP, maximum 5MB).'
  );
}


// ========================================
// OPEN ADD PRODUCT FORM
// ========================================

$('#show-add').onclick = () => {
  resetProductForm();

  $('#form-title').textContent = 'Add product';

  $('#product-form-card').hidden = false;
};

$('#cancel-form').onclick = () => {
  $('#product-form-card').hidden = true;
};


// ========================================
// SAVE PRODUCT AND UPLOAD IMAGE
// ========================================

$('#product-form').onsubmit = async e => {
  e.preventDefault();

  const id = $('#product-id').value;

  const selectedFile = imageInput.files[0];

  let imageUrl = id
    ? (products.find(p => p.id === id)?.imageUrl || null)
    : null;

  try {
    // STEP 1: UPLOAD IMAGE IF SELECTED

    if (selectedFile) {
      imageStatus.textContent = 'Uploading product image...';

      const formData = new FormData();

      formData.append('image', selectedFile);

      const uploadResult = await request('/admin/uploads', {
        method: 'POST',
        body: formData
      });

      imageUrl = uploadResult.imageUrl;

      imageStatus.textContent = 'Image uploaded successfully.';
    }

    // STEP 2: PREPARE PRODUCT DETAILS

    const p = {
      name: $('#p-name').value.trim(),
      sku: $('#p-sku').value.trim() || null,
      category: $('#p-category').value,
      price: Number($('#p-price').value),
      stock: Number($('#p-stock').value),
      imageUrl,
      description: $('#p-description').value.trim()
    };

    // STEP 3: SAVE PRODUCT TO DATABASE

    await request(
      id ? `/admin/products/${id}` : '/admin/products',
      {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(p)
      }
    );

    $('#product-form-card').hidden = true;

    resetProductForm();

    await loadProducts();

    message(
      id
        ? 'Product updated successfully.'
        : 'Product added successfully.'
    );

  } catch (e) {
    imageStatus.textContent = e.message;
    message(e.message);
  }
};


// ========================================
// EDIT PRODUCT
// ========================================

window.editProduct = id => {
  const p = products.find(x => x.id === id);

  if (!p) return;

  $('#product-id').value = p.id;

  $('#p-name').value = p.name;
  $('#p-sku').value = p.sku || '';
  $('#p-category').value = p.category;
  $('#p-price').value = p.price;
  $('#p-stock').value = p.stock;
  $('#p-description').value = p.description || '';

  imageInput.value = '';

  showImagePreview(
    p.imageUrl || '',
    p.imageUrl
      ? 'Current product image. Choose another file to replace it.'
      : 'No image uploaded yet. Choose a product image.'
  );

  $('#form-title').textContent = 'Edit product';

  $('#product-form-card').hidden = false;

  $('#product-form-card').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
};


// ========================================
// ARCHIVE PRODUCT
// ========================================

window.archiveProduct = async id => {
  if (!confirm('Archive this product? It will no longer appear in the shop.')) {
    return;
  }

  try {
    await request(`/admin/products/${id}`, {
      method: 'DELETE'
    });

    await loadProducts();

    message('Product archived.');

  } catch (e) {
    message(e.message);
  }
};


// ========================================
// LOAD ORDERS
// ========================================

async function loadOrders() {
  try {
    orders = await request('/admin/orders');

    $('#order-rows').innerHTML = orders.map(o => `
      <tr>
        <td>${esc(o.orderNumber)}</td>

        <td>
          ${esc(o.customer.name)}<br>
          <small>${esc(o.customer.phone)}</small>
        </td>

        <td>
          ${o.items.map(i =>
            `${esc(i.productName)} × ${i.quantity}`
          ).join('<br>')}
        </td>

        <td>${money(o.total)}</td>

        <td>${esc(o.paymentStatus)}</td>

        <td>${esc(o.status)}</td>

        <td>
          <select onchange="updateOrder('${esc(o.id)}',this.value)">
            ${[
              'PENDING',
              'CONFIRMED',
              'PROCESSING',
              'SHIPPED',
              'DELIVERED',
              'CANCELLED'
            ].map(s => `
              <option ${s === o.status ? 'selected' : ''}>${s}</option>
            `).join('')}
          </select>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="7">No orders recorded yet.</td></tr>';

    $('#stat-orders').textContent = orders.length;

    $('#stat-sales').textContent = money(
      orders.reduce((a, o) => a + o.total, 0)
    );

    $('#recent-orders').innerHTML = orders.slice(0, 5).map(o => `
      <p>
        <b>${esc(o.orderNumber)}</b> ·
        ${esc(o.customer.name)} ·
        ${money(o.total)} ·
        ${esc(o.status)}
      </p>
    `).join('') || '<p>No orders yet.</p>';

  } catch (e) {
    message(e.message);
  }
}


// ========================================
// UPDATE ORDER STATUS
// ========================================

window.updateOrder = async (id, status) => {
  try {
    await request(`/admin/orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });

    await loadOrders();

    message('Order status updated.');

  } catch (e) {
    message(e.message);
  }
};


// ========================================
// EXPORT ORDERS CSV
// ========================================

async function exportCsv() {
  try {
    const r = await fetch(API + '/admin/reports/orders.csv', {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!r.ok) {
      throw Error('Could not export report.');
    }

    const blob = await r.blob();

    const a = document.createElement('a');

    a.href = URL.createObjectURL(blob);
    a.download = 'biggies-techmart-orders.csv';

    a.click();

    URL.revokeObjectURL(a.href);

  } catch (e) {
    message(e.message);
  }
}

$('#export-orders').onclick = exportCsv;
$('#export-orders-2').onclick = exportCsv;


// ========================================
// STAFF MANAGEMENT
// ========================================

async function loadStaff() {
  try {
    const list = await request('/admin/staff');
    const isSuperAdmin = me?.role === 'SUPER_ADMIN';

    $('#staff-rows').innerHTML = list.map(u => {
      const initial = esc((u.name || 'S').charAt(0).toUpperCase());

      const picture = u.profileImageUrl
        ? `<img
             src="${esc(u.profileImageUrl)}"
             alt="${esc(u.name)}"
             onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
             style="width:38px;height:38px;object-fit:cover;border-radius:50%;"
           >
           <span style="display:none;width:38px;height:38px;border-radius:50%;background:#e8edf5;align-items:center;justify-content:center;">
             ${initial}
           </span>`
        : `<span style="display:flex;width:38px;height:38px;border-radius:50%;background:#e8edf5;align-items:center;justify-content:center;">
             ${initial}
           </span>`;

      return `
        <tr>
          <td>
            <div style="display:flex;align-items:center;gap:10px;">
              ${picture}
              <span>${esc(u.name)}</span>
            </div>

            ${isSuperAdmin ? `
              <button onclick="changeStaffPicture('${esc(u.id)}')">
                Change picture
              </button>
            ` : ''}
          </td>

          <td>${esc(u.email)}</td>
          <td>${esc(u.role)}</td>
          <td>${u.isActive ? 'Active' : 'Suspended'}</td>

          <td>
            <button onclick="toggleStaff('${esc(u.id)}',${!u.isActive})">
              ${u.isActive ? 'Suspend' : 'Reactivate'}
            </button>
          </td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="5">No staff accounts found.</td></tr>';

  } catch (e) {
    message(e.message);
  }
}


// ========================================
// SUPER ADMIN: CHANGE STAFF PROFILE PICTURE
// ========================================

window.changeStaffPicture = id => {
  if (me?.role !== 'SUPER_ADMIN') {
    message('Only Super Administrators can change another staff member’s picture.');
    return;
  }

  const input = document.createElement('input');

  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp';

  input.onchange = async () => {
    const file = input.files[0];

    if (!file) return;

    try {
      const allowedTypes = [
        'image/jpeg',
        'image/png',
        'image/webp'
      ];

      if (!allowedTypes.includes(file.type)) {
        throw Error('Choose a JPG, PNG or WebP image.');
      }

      if (file.size > 5 * 1024 * 1024) {
        throw Error('Image is too large. Maximum size is 5MB.');
      }

      const formData = new FormData();
      formData.append('image', file);

      await request(
        `/admin/staff/${encodeURIComponent(id)}/profile-picture`,
        {
          method: 'POST',
          body: formData
        }
      );

      await loadStaff();

      message('Staff profile picture updated successfully.');

    } catch (e) {
      message(e.message);
    }
  };

  input.click();
};


// ========================================
// CHANGE STAFF STATUS
// ========================================

window.toggleStaff = async (id, isActive) => {
  try {
    await request(`/admin/staff/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive })
    });

    await loadStaff();

    message('Staff status updated.');

  } catch (e) {
    message(e.message);
  }
};


// ========================================
// CREATE STAFF ACCOUNT
// ========================================

$('#add-staff').onclick = async () => {
  if (!confirm('Create a staff account? You will be asked for details in the next prompts.')) {
    return;
  }

  const name = prompt('Staff full name');
  const email = prompt('Staff email');

  const role = prompt(
    'Role: ORDER_MANAGER, INVENTORY_MANAGER, CUSTOMER_SUPPORT or REPORT_MANAGER'
  );

  const password = prompt('Temporary password (minimum 12 characters)');

  if (!name || !email || !role || !password) return;

  try {
    await request('/admin/staff', {
      method: 'POST',
      body: JSON.stringify({
        name,
        email,
        role,
        password
      })
    });

    await loadStaff();

    message('Staff account created. Share the temporary password securely.');

  } catch (e) {
    message(e.message);
  }
};


// ========================================
// OWN PROFILE PICTURE UPLOAD CONTROL
// ========================================

$('#change-profile-picture').onclick = () => {
  $('#profile-picture-file').click();
};

$('#profile-picture-file').addEventListener('change', async e => {
  const file = e.target.files[0];

  if (!file) return;

  try {
    $('#change-profile-picture').disabled = true;
    $('#change-profile-picture').textContent = 'Uploading...';

    await uploadMyProfilePicture(file);

  } catch (error) {
    message(error.message);

  } finally {
    $('#change-profile-picture').disabled = false;
    $('#change-profile-picture').textContent = 'Change picture';
    e.target.value = '';
  }
});


// ========================================
// EVENT LISTENERS
// ========================================

$('#login-form').onsubmit = login;
$('#logout').onclick = logout;


// ========================================
// START APPLICATION
// ========================================

if (token) {
  boot();
}
