// ============ ADMIN JS ============
const API = '/api/admin';

async function api(url, opts) {
  const res = await fetch(url, opts);
  if (res.status === 401) { window.location.href = '/admin/login.html'; return null; }
  return res.json();
}

// ============ NAVIGATION ============
document.querySelectorAll('.sidebar__link').forEach(link => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    document.querySelectorAll('.sidebar__link').forEach(l => l.classList.remove('active'));
    link.classList.add('active');
    document.querySelectorAll('.panel').forEach(p => p.classList.add('hidden'));
    document.getElementById('panel-' + link.dataset.section).classList.remove('hidden');
    loadSection(link.dataset.section);
  });
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await fetch('/api/admin/logout', { method: 'POST' });
  window.location.href = '/admin/login.html';
});

function loadSection(section) {
  switch (section) {
    case 'dashboard': loadDashboard(); break;
    case 'orders': loadOrders(); break;
    case 'quick-orders': loadQuickOrders(); break;
    case 'products': loadAdminProducts(); break;
    case 'categories': loadAdminCategories(); break;
    case 'reviews': loadAdminReviews(); break;
    case 'blog': loadAdminBlog(); break;
  }
}

// ============ DASHBOARD ============
async function loadDashboard() {
  const stats = await api(API + '/stats');
  if (!stats) return;
  document.getElementById('statsGrid').innerHTML = `
    <div class="stat-card"><div class="stat-card__value">${stats.totalOrders}</div><div class="stat-card__label">Всего заказов</div></div>
    <div class="stat-card"><div class="stat-card__value">${stats.todayOrders}</div><div class="stat-card__label">Сегодня</div></div>
    <div class="stat-card"><div class="stat-card__value">${stats.totalRevenue.toLocaleString('ru')} ₽</div><div class="stat-card__label">Общая сумма</div></div>
    <div class="stat-card"><div class="stat-card__value">${stats.totalProducts}</div><div class="stat-card__label">Товаров</div></div>
    <div class="stat-card"><div class="stat-card__value">${stats.pendingReviews}</div><div class="stat-card__label">Отзывов на модерации</div></div>
    <div class="stat-card"><div class="stat-card__value">${stats.newQuickOrders}</div><div class="stat-card__label">Быстрых заказов</div></div>
  `;
}

// ============ ORDERS ============
async function loadOrders() {
  const orders = await api(API + '/orders');
  if (!orders) return;
  const statusMap = { new: 'Новый', confirmed: 'Подтверждён', preparing: 'Готовится', delivering: 'Доставляется', done: 'Выполнен', cancelled: 'Отменён' };
  document.getElementById('ordersTable').innerHTML = `<table>
    <thead><tr><th>№</th><th>Клиент</th><th>Телефон</th><th>Товары</th><th>Сумма</th><th>Доставка</th><th>Статус</th><th>Дата</th></tr></thead>
    <tbody>${orders.map(o => `<tr>
      <td>${o.order_number}</td>
      <td>${o.customer_name}</td>
      <td><a href="tel:${o.phone}">${o.phone}</a></td>
      <td>${o.items.map(i => `${i.product_name} ${i.desired_weight || 'x' + i.quantity}`).join('<br>')}</td>
      <td>${o.total_approx.toLocaleString('ru')} ₽</td>
      <td>${o.delivery_type === 'pickup' ? 'Самовывоз' : o.address || 'Доставка'}</td>
      <td><select class="status-select" onchange="updateOrderStatus(${o.id}, this.value)">
        ${Object.entries(statusMap).map(([k, v]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${v}</option>`).join('')}
      </select></td>
      <td>${new Date(o.created_at).toLocaleString('ru')}</td>
    </tr>`).join('')}</tbody></table>`;
}

async function updateOrderStatus(id, status) {
  await api(API + '/orders/' + id + '/status', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status })
  });
}

// ============ QUICK ORDERS ============
async function loadQuickOrders() {
  const orders = await api(API + '/quick-orders');
  if (!orders) return;
  document.getElementById('quickOrdersTable').innerHTML = `<table>
    <thead><tr><th>Имя</th><th>Телефон</th><th>Товар</th><th>Дата</th></tr></thead>
    <tbody>${orders.map(o => `<tr>
      <td>${o.customer_name}</td>
      <td><a href="tel:${o.phone}">${o.phone}</a></td>
      <td>${o.product_name || '—'}</td>
      <td>${new Date(o.created_at).toLocaleString('ru')}</td>
    </tr>`).join('')}</tbody></table>`;
}

// ============ PRODUCTS ============
let adminCategories = [];

async function loadAdminProducts() {
  const [products, cats] = await Promise.all([api(API + '/products'), api(API + '/categories')]);
  if (!products) return;
  adminCategories = cats || [];

  document.getElementById('productsTable').innerHTML = `<table>
    <thead><tr><th>Фото</th><th>Название</th><th>Категория</th><th>Цена</th><th>Вес</th><th>Хит</th><th>Действия</th></tr></thead>
    <tbody>${products.map(p => `<tr>
      <td>${p.image ? `<img src="${p.image}" style="width:50px;height:50px;object-fit:cover;border-radius:6px">` : '—'}</td>
      <td>${p.name}</td>
      <td>${p.category_name}</td>
      <td>${p.price} ₽/${p.price_unit}</td>
      <td>${p.weight || '—'}</td>
      <td>${p.is_hit ? '🔥' : ''} ${p.is_new ? '🆕' : ''}</td>
      <td>
        <button class="btn-sm btn-edit" onclick='editProduct(${JSON.stringify(p).replace(/'/g, "&#39;")})'>✏️</button>
        <button class="btn-sm btn-del" onclick="deleteProduct(${p.id})">🗑️</button>
      </td>
    </tr>`).join('')}</tbody></table>`;
}

document.getElementById('addProductBtn').addEventListener('click', () => {
  document.getElementById('productForm').reset();
  document.getElementById('pf_id').value = '';
  document.getElementById('productModalTitle').textContent = 'Добавить товар';
  populateCategorySelect();
  document.getElementById('productModal').classList.remove('hidden');
});

function populateCategorySelect() {
  const sel = document.getElementById('pf_category');
  sel.innerHTML = adminCategories.map(c => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join('');
}

function editProduct(p) {
  populateCategorySelect();
  document.getElementById('pf_id').value = p.id;
  document.getElementById('pf_category').value = p.category_id;
  document.getElementById('pf_name').value = p.name;
  document.getElementById('pf_desc').value = p.description || '';
  document.getElementById('pf_comp').value = p.composition || '';
  document.getElementById('pf_price').value = p.price;
  document.getElementById('pf_unit').value = p.price_unit;
  document.getElementById('pf_weight').value = p.weight || '';
  document.getElementById('pf_weighted').checked = !!p.is_weighted;
  document.getElementById('pf_hit').checked = !!p.is_hit;
  document.getElementById('pf_new').checked = !!p.is_new;
  document.getElementById('pf_storage').value = p.storage_info || '';
  document.getElementById('pf_shelf').value = p.shelf_life || '';
  document.getElementById('productModalTitle').textContent = 'Редактировать товар';
  document.getElementById('productModal').classList.remove('hidden');
}

document.getElementById('productForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const id = fd.get('id');
  const url = id ? API + '/products/' + id : API + '/products';
  const method = id ? 'PUT' : 'POST';
  await fetch(url, { method, body: fd });
  closeAdminModal('productModal');
  loadAdminProducts();
});

async function deleteProduct(id) {
  if (!confirm('Удалить товар?')) return;
  await api(API + '/products/' + id, { method: 'DELETE' });
  loadAdminProducts();
}

// ============ CATEGORIES ============
async function loadAdminCategories() {
  const cats = await api(API + '/categories');
  if (!cats) return;
  document.getElementById('categoriesTable').innerHTML = `<table>
    <thead><tr><th>Иконка</th><th>Название</th><th>Slug</th><th>Порядок</th><th>Действия</th></tr></thead>
    <tbody>${cats.map(c => `<tr>
      <td>${c.icon}</td><td>${c.name}</td><td>${c.slug}</td><td>${c.sort_order}</td>
      <td>
        <button class="btn-sm btn-edit" onclick='editCategory(${JSON.stringify(c).replace(/'/g, "&#39;")})'>✏️</button>
        <button class="btn-sm btn-del" onclick="deleteCategory(${c.id})">🗑️</button>
      </td>
    </tr>`).join('')}</tbody></table>`;
}

document.getElementById('addCategoryBtn').addEventListener('click', () => {
  document.getElementById('categoryForm').reset();
  document.getElementById('cf_id').value = '';
  document.getElementById('categoryModalTitle').textContent = 'Добавить категорию';
  document.getElementById('categoryModal').classList.remove('hidden');
});

function editCategory(c) {
  document.getElementById('cf_id').value = c.id;
  document.getElementById('cf_name').value = c.name;
  document.getElementById('cf_slug').value = c.slug;
  document.getElementById('cf_desc').value = c.description || '';
  document.getElementById('cf_icon').value = c.icon || '';
  document.getElementById('cf_sort').value = c.sort_order;
  document.getElementById('categoryModalTitle').textContent = 'Редактировать категорию';
  document.getElementById('categoryModal').classList.remove('hidden');
}

document.getElementById('categoryForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const data = Object.fromEntries(fd);
  const id = data.id;
  delete data.id;
  const url = id ? API + '/categories/' + id : API + '/categories';
  const method = id ? 'PUT' : 'POST';
  await api(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  closeAdminModal('categoryModal');
  loadAdminCategories();
});

async function deleteCategory(id) {
  if (!confirm('Удалить категорию?')) return;
  await api(API + '/categories/' + id, { method: 'DELETE' });
  loadAdminCategories();
}

// ============ REVIEWS ============
async function loadAdminReviews() {
  const reviews = await api(API + '/reviews');
  if (!reviews) return;
  document.getElementById('reviewsTable').innerHTML = `<table>
    <thead><tr><th>Автор</th><th>Рейтинг</th><th>Текст</th><th>Статус</th><th>Дата</th><th>Действия</th></tr></thead>
    <tbody>${reviews.map(r => `<tr>
      <td>${r.author}</td>
      <td>${'★'.repeat(r.rating)}</td>
      <td>${r.text}</td>
      <td>${r.is_approved ? '✅' : '⏳'}</td>
      <td>${new Date(r.created_at).toLocaleDateString('ru')}</td>
      <td>
        ${!r.is_approved ? `<button class="btn-sm btn-approve" onclick="approveReview(${r.id})">✅</button>` : ''}
        <button class="btn-sm btn-del" onclick="deleteReview(${r.id})">🗑️</button>
      </td>
    </tr>`).join('')}</tbody></table>`;
}

async function approveReview(id) {
  await api(API + '/reviews/' + id + '/approve', { method: 'PUT' });
  loadAdminReviews();
}

async function deleteReview(id) {
  if (!confirm('Удалить отзыв?')) return;
  await api(API + '/reviews/' + id, { method: 'DELETE' });
  loadAdminReviews();
}

// ============ BLOG ============
async function loadAdminBlog() {
  const posts = await api(API + '/blog');
  if (!posts) return;
  document.getElementById('blogTable').innerHTML = `<table>
    <thead><tr><th>Заголовок</th><th>Slug</th><th>Опубликовано</th><th>Дата</th><th>Действия</th></tr></thead>
    <tbody>${posts.map(p => `<tr>
      <td>${p.title}</td><td>${p.slug}</td><td>${p.is_published ? '✅' : '❌'}</td>
      <td>${new Date(p.created_at).toLocaleDateString('ru')}</td>
      <td>
        <button class="btn-sm btn-edit" onclick='editBlog(${JSON.stringify(p).replace(/'/g, "&#39;")})'>✏️</button>
        <button class="btn-sm btn-del" onclick="deleteBlog(${p.id})">🗑️</button>
      </td>
    </tr>`).join('')}</tbody></table>`;
}

document.getElementById('addBlogBtn').addEventListener('click', () => {
  document.getElementById('blogForm').reset();
  document.getElementById('bf_id').value = '';
  document.getElementById('blogModalTitle').textContent = 'Добавить статью';
  document.getElementById('blogModal').classList.remove('hidden');
});

function editBlog(p) {
  document.getElementById('bf_id').value = p.id;
  document.getElementById('bf_title').value = p.title;
  document.getElementById('bf_slug').value = p.slug;
  document.getElementById('bf_content').value = p.content;
  document.getElementById('bf_pub').checked = !!p.is_published;
  document.getElementById('blogModalTitle').textContent = 'Редактировать статью';
  document.getElementById('blogModal').classList.remove('hidden');
}

document.getElementById('blogForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const data = Object.fromEntries(fd);
  data.is_published = document.getElementById('bf_pub').checked;
  const id = data.id;
  delete data.id;
  const url = id ? API + '/blog/' + id : API + '/blog';
  const method = id ? 'PUT' : 'POST';
  await api(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  closeAdminModal('blogModal');
  loadAdminBlog();
});

async function deleteBlog(id) {
  if (!confirm('Удалить статью?')) return;
  await api(API + '/blog/' + id, { method: 'DELETE' });
  loadAdminBlog();
}

// ============ HELPERS ============
function closeAdminModal(id) {
  document.getElementById(id).classList.add('hidden');
}

// Init
loadDashboard();
