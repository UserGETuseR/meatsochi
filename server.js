require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const multer = require('multer');
const fs = require('fs');
const { dbReady, all, get, run } = require('./db');
const { notifyNewOrder, notifyQuickOrder } = require('./bot/notify');

const app = express();
const PORT = process.env.PORT || 3000;

// Multer for image uploads
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir);
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname)
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadsDir));
app.use(session({
  secret: process.env.SESSION_SECRET || 'secret',
  resave: false, saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

// ============ PUBLIC API ============
app.get('/api/categories', (req, res) => {
  res.json(all('SELECT * FROM categories ORDER BY sort_order'));
});

app.get('/api/products', (req, res) => {
  let sql = `SELECT p.*, c.name as category_name, c.slug as category_slug 
             FROM products p JOIN categories c ON p.category_id = c.id WHERE p.in_stock = 1`;
  const params = [];
  if (req.query.category) { sql += ' AND c.slug = ?'; params.push(req.query.category); }
  if (req.query.search) { sql += ' AND (p.name LIKE ? OR p.description LIKE ?)'; params.push(`%${req.query.search}%`, `%${req.query.search}%`); }
  if (req.query.hit === '1') sql += ' AND p.is_hit = 1';
  const sort = req.query.sort;
  if (sort === 'price_asc') sql += ' ORDER BY p.price ASC';
  else if (sort === 'price_desc') sql += ' ORDER BY p.price DESC';
  else if (sort === 'new') sql += ' ORDER BY p.is_new DESC, p.created_at DESC';
  else sql += ' ORDER BY p.sort_order, p.created_at DESC';
  res.json(all(sql, params));
});

app.get('/api/products/:slug', (req, res) => {
  const p = get(`SELECT p.*, c.name as category_name, c.slug as category_slug 
    FROM products p JOIN categories c ON p.category_id = c.id WHERE p.slug = ?`, [req.params.slug]);
  if (!p) return res.status(404).json({ error: 'Товар не найден' });
  res.json(p);
});

app.post('/api/orders', (req, res) => {
  const { name, phone, email, delivery_type, address, desired_date, desired_time, comment, promo_code, items } = req.body;
  if (!name || !phone || !items || !items.length) return res.status(400).json({ error: 'Заполните обязательные поля' });

  const orderNumber = 'AL-' + Date.now().toString(36).toUpperCase();
  let totalApprox = 0;
  items.forEach(i => { totalApprox += i.subtotal || 0; });

  const result = run('INSERT INTO orders (order_number,customer_name,phone,email,delivery_type,address,desired_date,desired_time,comment,promo_code,total_approx) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [orderNumber, name, phone, email||'', delivery_type||'delivery', address||'', desired_date||'', desired_time||'', comment||'', promo_code||'', totalApprox]);

  items.forEach(i => {
    run('INSERT INTO order_items (order_id,product_id,product_name,price,quantity,desired_weight,subtotal) VALUES (?,?,?,?,?,?,?)',
      [result.lastInsertRowid, i.product_id, i.product_name, i.price, i.quantity, i.desired_weight||'', i.subtotal]);
  });

  const order = get('SELECT * FROM orders WHERE id = ?', [result.lastInsertRowid]);
  notifyNewOrder(order, items);
  res.json({ success: true, order_number: orderNumber });
});

app.post('/api/quick-order', (req, res) => {
  const { name, phone, product_id, product_name } = req.body;
  if (!name || !phone) return res.status(400).json({ error: 'Заполните имя и телефон' });
  run('INSERT INTO quick_orders (customer_name,phone,product_id,product_name) VALUES (?,?,?,?)', [name, phone, product_id||null, product_name||'']);
  notifyQuickOrder(name, phone, product_name);
  res.json({ success: true });
});

app.post('/api/reviews', (req, res) => {
  const { product_id, author, rating, text } = req.body;
  if (!author || !text) return res.status(400).json({ error: 'Заполните все поля' });
  run('INSERT INTO reviews (product_id,author,rating,text) VALUES (?,?,?,?)', [product_id||null, author, rating||5, text]);
  res.json({ success: true, message: 'Отзыв отправлен на модерацию' });
});

app.get('/api/reviews', (req, res) => {
  let sql = 'SELECT * FROM reviews WHERE is_approved = 1';
  const params = [];
  if (req.query.product_id) { sql += ' AND product_id = ?'; params.push(req.query.product_id); }
  sql += ' ORDER BY created_at DESC LIMIT 20';
  res.json(all(sql, params));
});

app.get('/api/blog', (req, res) => {
  res.json(all('SELECT * FROM blog_posts WHERE is_published = 1 ORDER BY created_at DESC'));
});

app.get('/api/blog/:slug', (req, res) => {
  const post = get('SELECT * FROM blog_posts WHERE slug = ? AND is_published = 1', [req.params.slug]);
  if (!post) return res.status(404).json({ error: 'Статья не найдена' });
  res.json(post);
});

// ============ ADMIN AUTH ============
function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) return next();
  if (req.headers.accept && req.headers.accept.includes('text/html')) return res.redirect('/admin/login.html');
  res.status(401).json({ error: 'Unauthorized' });
}

app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  if (username === process.env.ADMIN_USER && password === process.env.ADMIN_PASS) {
    req.session.isAdmin = true;
    return res.json({ success: true });
  }
  res.status(401).json({ error: 'Неверный логин или пароль' });
});

app.post('/api/admin/logout', (req, res) => { req.session.destroy(); res.json({ success: true }); });

// ============ ADMIN API ============
app.get('/api/admin/products', requireAdmin, (req, res) => {
  res.json(all('SELECT p.*, c.name as category_name FROM products p JOIN categories c ON p.category_id = c.id ORDER BY p.sort_order'));
});

app.post('/api/admin/products', requireAdmin, upload.single('image'), (req, res) => {
  const b = req.body;
  const image = req.file ? '/uploads/' + req.file.filename : '';
  const slug = b.slug || b.name.toLowerCase().replace(/[^a-zа-яё0-9]+/gi, '-').replace(/-+/g, '-');
  run('INSERT INTO products (category_id,name,slug,description,composition,price,price_unit,weight,image,is_weighted,storage_info,shelf_life,is_hit,is_new,in_stock,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [b.category_id, b.name, slug, b.description||'', b.composition||'', b.price, b.price_unit||'шт', b.weight||'', image, b.is_weighted?1:0, b.storage_info||'', b.shelf_life||'', b.is_hit?1:0, b.is_new?1:0, b.in_stock!=='0'?1:0, b.sort_order||0]);
  res.json({ success: true });
});

app.put('/api/admin/products/:id', requireAdmin, upload.single('image'), (req, res) => {
  const b = req.body;
  if (req.file) {
    run('UPDATE products SET category_id=?,name=?,description=?,composition=?,price=?,price_unit=?,weight=?,image=?,is_weighted=?,storage_info=?,shelf_life=?,is_hit=?,is_new=?,in_stock=?,sort_order=? WHERE id=?',
      [b.category_id, b.name, b.description||'', b.composition||'', b.price, b.price_unit||'шт', b.weight||'', '/uploads/'+req.file.filename, b.is_weighted?1:0, b.storage_info||'', b.shelf_life||'', b.is_hit?1:0, b.is_new?1:0, b.in_stock!=='0'?1:0, b.sort_order||0, req.params.id]);
  } else {
    run('UPDATE products SET category_id=?,name=?,description=?,composition=?,price=?,price_unit=?,weight=?,is_weighted=?,storage_info=?,shelf_life=?,is_hit=?,is_new=?,in_stock=?,sort_order=? WHERE id=?',
      [b.category_id, b.name, b.description||'', b.composition||'', b.price, b.price_unit||'шт', b.weight||'', b.is_weighted?1:0, b.storage_info||'', b.shelf_life||'', b.is_hit?1:0, b.is_new?1:0, b.in_stock!=='0'?1:0, b.sort_order||0, req.params.id]);
  }
  res.json({ success: true });
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  run('DELETE FROM products WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.get('/api/admin/categories', requireAdmin, (req, res) => {
  res.json(all('SELECT * FROM categories ORDER BY sort_order'));
});

app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const { name, slug, description, icon, sort_order } = req.body;
  run('INSERT INTO categories (name,slug,description,icon,sort_order) VALUES (?,?,?,?,?)', [name, slug, description||'', icon||'', sort_order||0]);
  res.json({ success: true });
});

app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const { name, description, icon, sort_order } = req.body;
  run('UPDATE categories SET name=?,description=?,icon=?,sort_order=? WHERE id=?', [name, description||'', icon||'', sort_order||0, req.params.id]);
  res.json({ success: true });
});

app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  run('DELETE FROM categories WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const orders = all('SELECT * FROM orders ORDER BY created_at DESC');
  orders.forEach(o => { o.items = all('SELECT * FROM order_items WHERE order_id = ?', [o.id]); });
  res.json(orders);
});

app.put('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
  run('UPDATE orders SET status = ? WHERE id = ?', [req.body.status, req.params.id]);
  res.json({ success: true });
});

app.get('/api/admin/quick-orders', requireAdmin, (req, res) => {
  res.json(all('SELECT * FROM quick_orders ORDER BY created_at DESC'));
});

app.get('/api/admin/reviews', requireAdmin, (req, res) => {
  res.json(all('SELECT * FROM reviews ORDER BY created_at DESC'));
});

app.put('/api/admin/reviews/:id/approve', requireAdmin, (req, res) => {
  run('UPDATE reviews SET is_approved = 1 WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.delete('/api/admin/reviews/:id', requireAdmin, (req, res) => {
  run('DELETE FROM reviews WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.get('/api/admin/blog', requireAdmin, (req, res) => {
  res.json(all('SELECT * FROM blog_posts ORDER BY created_at DESC'));
});

app.post('/api/admin/blog', requireAdmin, (req, res) => {
  const { title, slug, content, is_published } = req.body;
  run('INSERT INTO blog_posts (title,slug,content,is_published) VALUES (?,?,?,?)', [title, slug, content, is_published !== false ? 1 : 0]);
  res.json({ success: true });
});

app.put('/api/admin/blog/:id', requireAdmin, (req, res) => {
  const { title, content, is_published } = req.body;
  run('UPDATE blog_posts SET title=?,content=?,is_published=? WHERE id=?', [title, content, is_published?1:0, req.params.id]);
  res.json({ success: true });
});

app.delete('/api/admin/blog/:id', requireAdmin, (req, res) => {
  run('DELETE FROM blog_posts WHERE id = ?', [req.params.id]);
  res.json({ success: true });
});

app.get('/api/admin/stats', requireAdmin, (req, res) => {
  const totalOrders = get('SELECT COUNT(*) as c FROM orders')?.c || 0;
  const todayOrders = get("SELECT COUNT(*) as c FROM orders WHERE date(created_at) = date('now')")?.c || 0;
  const totalRevenue = get('SELECT COALESCE(SUM(total_approx),0) as s FROM orders')?.s || 0;
  const totalProducts = get('SELECT COUNT(*) as c FROM products')?.c || 0;
  const pendingReviews = get('SELECT COUNT(*) as c FROM reviews WHERE is_approved = 0')?.c || 0;
  const newQuickOrders = get("SELECT COUNT(*) as c FROM quick_orders WHERE status = 'new'")?.c || 0;
  res.json({ totalOrders, todayOrders, totalRevenue, totalProducts, pendingReviews, newQuickOrders });
});

// SPA fallback
app.get('*', (req, res) => {
  if (req.path.startsWith('/admin')) return res.sendFile(path.join(__dirname, 'public', 'admin', 'index.html'));
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Wait for DB then start
dbReady.then(() => {
  app.listen(PORT, () => {
    console.log(`🥩 Альпийский Луг — сервер запущен: http://localhost:${PORT}`);
    console.log(`📋 Админка: http://localhost:${PORT}/admin/login.html`);
  });
}).catch(err => {
  console.error('DB init error:', err);
  process.exit(1);
});
