// ============ STATE ============
let cart = JSON.parse(localStorage.getItem('alpine_cart') || '[]');
let products = [];
let categories = [];

// ============ INIT ============
document.addEventListener('DOMContentLoaded', async () => {
  await loadCategories();
  await loadProducts();
  loadReviews();
  loadBlog();
  updateCartUI();
  initEvents();
});

// ============ API ============
async function api(url, opts) {
  const res = await fetch(url, opts);
  return res.json();
}

async function loadCategories() {
  categories = await api('/api/categories');
  const container = document.getElementById('categoryFilters');
  if (!container) return;
  let html = '<button class="filter-btn active" data-cat="">Все</button>';
  categories.forEach(c => {
    html += `<button class="filter-btn" data-cat="${c.slug}">${c.icon} ${c.name}</button>`;
  });
  container.innerHTML = html;
  container.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      loadProducts({ category: btn.dataset.cat });
    });
  });
}

async function loadProducts(filters = {}) {
  const params = new URLSearchParams();
  if (filters.category) params.set('category', filters.category);
  if (filters.search) params.set('search', filters.search);
  if (filters.sort) params.set('sort', filters.sort);
  products = await api('/api/products?' + params.toString());
  renderProducts();
}

function renderProducts() {
  const grid = document.getElementById('productsGrid');
  if (!grid) return;
  if (!products.length) {
    grid.innerHTML = '<p class="text-center text-muted" style="grid-column:1/-1;padding:40px">Товары не найдены</p>';
    return;
  }
  grid.innerHTML = products.map(p => {
    const badges = [];
    if (p.is_hit) badges.push('<span class="badge badge--hit">Хит</span>');
    if (p.is_new) badges.push('<span class="badge badge--new">Новинка</span>');
    if (p.is_weighted) badges.push('<span class="badge badge--weighted">Весовой</span>');

    const imageContent = p.image
      ? `<img src="${p.image}" alt="${p.name}" loading="lazy">`
      : getCategoryIcon(p.category_slug);

    const weightCalc = p.is_weighted ? `
      <div class="product-card__weight-calc">
        <label>Желаемый вес (г):</label>
        <input type="number" min="100" step="50" value="500" data-price="${p.price}" onchange="calcWeight(this)">
        <div class="calc-result">≈ ${Math.round(p.price * 0.5)} ₽</div>
      </div>` : '';

    return `
      <div class="product-card" data-id="${p.id}">
        <div class="product-card__image">
          ${imageContent}
          <div class="product-card__badges">${badges.join('')}</div>
        </div>
        <div class="product-card__body">
          <div class="product-card__category">${p.category_name}</div>
          <div class="product-card__name">${p.name}</div>
          <div class="product-card__desc">${truncate(p.description, 80)}</div>
          ${p.weight ? `<div class="product-card__weight"><i class="bi bi-rulers"></i> ${p.weight}</div>` : ''}
          <div class="product-card__price">${p.price.toLocaleString('ru')} ₽ <span class="product-card__price-unit">/ ${p.price_unit}</span></div>
          ${weightCalc}
          <div class="product-card__actions">
            <button class="btn btn--primary btn--sm" onclick="addToCart(${p.id})">В корзину</button>
            <button class="btn btn--gold btn--sm" onclick="quickOrder(${p.id}, '${escapeHtml(p.name)}')">В 1 клик</button>
          </div>
        </div>
      </div>`;
  }).join('');
}

function getCategoryIcon(slug) {
  const map = {
    steyki: 'bi-fire',
    chipsy: 'bi-lightning',
    kolbasy: 'bi-award',
    nabory: 'bi-gift',
    'v-dorogu': 'bi-luggage'
  };
  return `<i class="bi ${map[slug] || 'bi-box'}"></i>`;
}

function truncate(str, len) {
  if (!str) return '';
  return str.length > len ? str.slice(0, len) + '...' : str;
}

function escapeHtml(str) {
  return str.replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

// ============ WEIGHT CALCULATOR ============
function calcWeight(input) {
  const grams = parseFloat(input.value) || 0;
  const pricePerKg = parseFloat(input.dataset.price);
  const result = Math.round(pricePerKg * (grams / 1000));
  input.parentElement.querySelector('.calc-result').textContent = `≈ ${result.toLocaleString('ru')} ₽`;
}

// ============ CART ============
function saveCart() {
  localStorage.setItem('alpine_cart', JSON.stringify(cart));
  updateCartUI();
}

function addToCart(productId) {
  const product = products.find(p => p.id === productId);
  if (!product) return;

  const existing = cart.find(i => i.product_id === productId);
  if (existing && !product.is_weighted) {
    existing.quantity++;
    existing.subtotal = existing.price * existing.quantity;
  } else {
    let desiredWeight = '';
    let qty = 1;
    let subtotal = product.price;

    if (product.is_weighted) {
      const card = document.querySelector(`.product-card[data-id="${productId}"]`);
      const weightInput = card?.querySelector('.product-card__weight-calc input');
      const grams = weightInput ? parseFloat(weightInput.value) : 500;
      desiredWeight = grams + 'г';
      subtotal = Math.round(product.price * (grams / 1000));
    }

    cart.push({
      product_id: product.id,
      product_name: product.name,
      price: product.price,
      price_unit: product.price_unit,
      quantity: qty,
      desired_weight: desiredWeight,
      subtotal: subtotal,
      is_weighted: product.is_weighted,
      category_slug: product.category_slug
    });
  }

  saveCart();
  openCart();
}

function removeFromCart(index) {
  cart.splice(index, 1);
  saveCart();
  renderCartItems();
}

function changeQty(index, delta) {
  const item = cart[index];
  item.quantity = Math.max(1, item.quantity + delta);
  item.subtotal = item.is_weighted
    ? Math.round(item.price * (parseInt(item.desired_weight) / 1000))
    : item.price * item.quantity;
  saveCart();
  renderCartItems();
}

function updateCartWeight(index, grams) {
  const item = cart[index];
  item.desired_weight = grams + 'г';
  item.subtotal = Math.round(item.price * (grams / 1000));
  saveCart();
  renderCartItems();
}

function updateCartUI() {
  const count = cart.reduce((s, i) => s + (i.is_weighted ? 1 : i.quantity), 0);
  document.getElementById('cartCount').textContent = count;
  const mobileCount = document.querySelector('.mobile-cart-count');
  if (mobileCount) mobileCount.textContent = count;
}

function renderCartItems() {
  const container = document.getElementById('cartItems');
  const totalEl = document.getElementById('cartTotal');
  const approxNote = document.getElementById('cartApproxNote');

  if (!cart.length) {
    container.innerHTML = '<div class="cart-empty"><i class="bi bi-bag"></i>Корзина пуста</div>';
    totalEl.textContent = '0';
    approxNote.style.display = 'none';
    return;
  }

  let hasWeighted = false;
  let total = 0;

  container.innerHTML = cart.map((item, i) => {
    total += item.subtotal;
    if (item.is_weighted) hasWeighted = true;
    const icon = getCategoryIcon(item.category_slug);

    const qtyOrWeight = item.is_weighted
      ? `<div class="cart-item__weight-input">Вес: <input type="number" value="${parseInt(item.desired_weight)}" min="100" step="50" onchange="updateCartWeight(${i}, this.value)"> г</div>`
      : `<div class="cart-item__qty">
          <button onclick="changeQty(${i}, -1)">−</button>
          <span>${item.quantity}</span>
          <button onclick="changeQty(${i}, 1)">+</button>
        </div>`;

    return `
      <div class="cart-item">
        <div class="cart-item__image">${icon}</div>
        <div class="cart-item__info">
          <div class="cart-item__name">${item.product_name}</div>
          ${qtyOrWeight}
          <div class="cart-item__bottom">
            <span class="cart-item__price">${item.subtotal.toLocaleString('ru')} ₽</span>
            <button class="cart-item__remove" onclick="removeFromCart(${i})" aria-label="Удалить"><i class="bi bi-trash3"></i></button>
          </div>
        </div>
      </div>`;
  }).join('');

  totalEl.textContent = total.toLocaleString('ru');
  approxNote.style.display = hasWeighted ? 'block' : 'none';
  updateCartUI();
}

// ============ CART OPEN/CLOSE ============
function openCart() {
  document.getElementById('cartSidebar').classList.add('open');
  document.getElementById('cartOverlay').classList.add('open');
  renderCartItems();
}

function closeCart() {
  document.getElementById('cartSidebar').classList.remove('open');
  document.getElementById('cartOverlay').classList.remove('open');
}

// ============ QUICK ORDER ============
function quickOrder(productId, productName) {
  document.getElementById('qoProductId').value = productId || '';
  document.getElementById('qoProductName').value = productName || '';
  document.getElementById('quickOrderProduct').textContent = productName || '';
  document.getElementById('quickOrderOverlay').classList.add('open');
}

// ============ MODALS ============
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

// ============ REVIEWS ============
async function loadReviews() {
  const reviews = await api('/api/reviews');
  const grid = document.getElementById('reviewsGrid');
  if (!grid) return;
  if (!reviews.length) {
    grid.innerHTML = '<p class="text-center text-muted" style="grid-column:1/-1">Пока нет отзывов. Будьте первым!</p>';
    return;
  }
  grid.innerHTML = reviews.map(r => `
    <div class="review-card">
      <div class="review-card__header">
        <span class="review-card__author">${r.author}</span>
        <span class="review-card__stars">${'<i class="bi bi-star-fill"></i>'.repeat(r.rating)}${'<i class="bi bi-star"></i>'.repeat(5 - r.rating)}</span>
      </div>
      <div class="review-card__text">${r.text}</div>
      <div class="review-card__date">${new Date(r.created_at).toLocaleDateString('ru')}</div>
    </div>
  `).join('');
}

// ============ BLOG ============
async function loadBlog() {
  const posts = await api('/api/blog');
  const grid = document.getElementById('blogGrid');
  if (!grid || !posts.length) return;
  grid.innerHTML = posts.map(p => `
    <div class="blog-card">
      <div class="blog-card__body">
        <div class="blog-card__title">${p.title}</div>
        <div class="blog-card__excerpt">${truncate(p.content, 120)}</div>
      </div>
    </div>
  `).join('');
}

// ============ EVENTS ============
function initEvents() {
  // Cart
  document.getElementById('cartBtn').addEventListener('click', openCart);
  document.getElementById('mobileCartBtn')?.addEventListener('click', openCart);
  document.getElementById('cartClose').addEventListener('click', closeCart);
  document.getElementById('cartOverlay').addEventListener('click', closeCart);

  // Burger
  document.getElementById('burger').addEventListener('click', () => {
    document.getElementById('nav').classList.toggle('open');
  });

  // Close nav on link click
  document.querySelectorAll('.nav__link').forEach(link => {
    link.addEventListener('click', () => document.getElementById('nav').classList.remove('open'));
  });

  // Sort & Search
  document.getElementById('sortSelect').addEventListener('change', (e) => {
    const activeCat = document.querySelector('.filter-btn.active')?.dataset.cat || '';
    loadProducts({ category: activeCat, sort: e.target.value, search: document.getElementById('searchInput').value });
  });

  let searchTimeout;
  document.getElementById('searchInput').addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      const activeCat = document.querySelector('.filter-btn.active')?.dataset.cat || '';
      loadProducts({ category: activeCat, sort: document.getElementById('sortSelect').value, search: e.target.value });
    }, 300);
  });

  // Quick Order
  document.getElementById('quickOrderClose').addEventListener('click', () => closeModal('quickOrderOverlay'));
  document.getElementById('quickOrderOverlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal('quickOrderOverlay');
  });
  document.getElementById('quickOrderForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = Object.fromEntries(fd);
    await api('/api/quick-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    closeModal('quickOrderOverlay');
    e.target.reset();
    alert('Спасибо! Менеджер перезвонит вам или напишет в Telegram в течение 15 минут.');
  });

  // Checkout
  document.getElementById('checkoutBtn').addEventListener('click', () => {
    if (!cart.length) return;
    closeCart();
    openModal('checkoutOverlay');
  });
  document.getElementById('checkoutClose').addEventListener('click', () => closeModal('checkoutOverlay'));
  document.getElementById('checkoutOverlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal('checkoutOverlay');
  });

  // Delivery type toggle
  document.querySelectorAll('input[name="delivery_type"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      document.getElementById('addressGroup').style.display = e.target.value === 'delivery' ? 'block' : 'none';
    });
  });

  // Checkout form submit
  document.getElementById('checkoutForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = Object.fromEntries(fd);
    data.items = cart;

    const result = await api('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });

    if (result.success) {
      closeModal('checkoutOverlay');
      document.getElementById('successOrderNum').textContent = `Заказ ${result.order_number}`;
      openModal('successOverlay');
      cart = [];
      saveCart();
      e.target.reset();
    } else {
      alert(result.error || 'Ошибка при оформлении заказа');
    }
  });

  document.getElementById('successOverlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal('successOverlay');
  });

  // Review form
  const starRating = document.getElementById('starRating');
  let selectedRating = 5;
  if (starRating) {
    starRating.querySelectorAll('span').forEach(star => {
      star.addEventListener('click', () => {
        selectedRating = parseInt(star.dataset.v);
        starRating.querySelectorAll('span').forEach(s => {
          s.classList.toggle('active', parseInt(s.dataset.v) <= selectedRating);
        });
      });
      star.addEventListener('mouseenter', () => {
        const v = parseInt(star.dataset.v);
        starRating.querySelectorAll('span').forEach(s => {
          s.classList.toggle('active', parseInt(s.dataset.v) <= v);
        });
      });
      star.addEventListener('mouseleave', () => {
        starRating.querySelectorAll('span').forEach(s => {
          s.classList.toggle('active', parseInt(s.dataset.v) <= selectedRating);
        });
      });
    });
  }

  document.getElementById('reviewForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const data = { author: fd.get('author'), text: fd.get('text'), rating: selectedRating };
    await api('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    e.target.reset();
    selectedRating = 5;
    alert('Спасибо за отзыв! Он появится после модерации.');
  });

  // Header scroll
  window.addEventListener('scroll', () => {
    document.getElementById('header').classList.toggle('scrolled', window.scrollY > 50);
  });
}
