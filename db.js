const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'shop.db');
let db;

// sql.js is async, so we export a promise
const dbReady = initSqlJs().then(SQL => {
  if (fs.existsSync(DB_PATH)) {
    const buf = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buf);
  } else {
    db = new SQL.Database();
  }

  db.run('PRAGMA foreign_keys = ON');

  db.run(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      icon TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      composition TEXT DEFAULT '',
      price REAL NOT NULL,
      price_unit TEXT DEFAULT 'шт',
      weight TEXT DEFAULT '',
      image TEXT DEFAULT '',
      is_weighted INTEGER DEFAULT 0,
      storage_info TEXT DEFAULT '',
      shelf_life TEXT DEFAULT '',
      is_hit INTEGER DEFAULT 0,
      is_new INTEGER DEFAULT 0,
      in_stock INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (category_id) REFERENCES categories(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT UNIQUE NOT NULL,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      delivery_type TEXT NOT NULL DEFAULT 'delivery',
      address TEXT DEFAULT '',
      desired_date TEXT DEFAULT '',
      desired_time TEXT DEFAULT '',
      comment TEXT DEFAULT '',
      promo_code TEXT DEFAULT '',
      status TEXT DEFAULT 'new',
      total_approx REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      price REAL NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      desired_weight TEXT DEFAULT '',
      subtotal REAL NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id),
      FOREIGN KEY (product_id) REFERENCES products(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER,
      author TEXT NOT NULL,
      rating INTEGER DEFAULT 5,
      text TEXT NOT NULL,
      is_approved INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS blog_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      content TEXT NOT NULL,
      image TEXT DEFAULT '',
      is_published INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS quick_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      product_id INTEGER,
      product_name TEXT DEFAULT '',
      status TEXT DEFAULT 'new',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Seed categories
  const catCount = db.exec("SELECT COUNT(*) as c FROM categories")[0].values[0][0];
  if (catCount === 0) {
    const cats = [
      ['Премиум Стейки', 'steyki', 'Стейки с альпийских лугов Сочи', '🥩', 1],
      ['Мясные Чипсы', 'chipsy', 'Натуральный протеиновый снек без химии', '🍖', 2],
      ['Колбасы и Деликатесы', 'kolbasy', 'Сырокопчёные, варёно-копчёные, по уникальным рецептам', '🌭', 3],
      ['Подарочные наборы', 'nabory', 'Идеальный гастрономический подарок из Сочи', '🎁', 4],
      ['В дорогу', 'v-dorogu', 'Вакуумная упаковка — идеально для перевозки', '🧳', 5],
    ];
    cats.forEach(c => db.run('INSERT INTO categories (name,slug,description,icon,sort_order) VALUES (?,?,?,?,?)', c));
  }

  // Seed products
  const prodCount = db.exec("SELECT COUNT(*) as c FROM products")[0].values[0][0];
  if (prodCount === 0) {
    const prods = [
      [1,'Стейк Рибай','ribay','Мраморный стейк рибай сухого вызревания. Нежнейшее мясо с альпийских лугов.','Говядина высшего сорта',2800,'кг','300-500г',1,'Хранить при t от 0 до +4°C','5 суток',1,0,1],
      [1,'Стейк Стриплойн','striployn','Классический стейк с насыщенным мясным вкусом.','Говядина высшего сорта',2400,'кг','300-500г',1,'Хранить при t от 0 до +4°C','5 суток',0,1,2],
      [2,'Мясные чипсы Классические','chipsy-classic','Хрустящие мясные чипсы по особому рецепту. Идеальная закуска к пиву и вину.','Говядина, специи, соль',650,'шт','100г',0,'Хранить в сухом месте при t до +25°C','90 суток',1,0,1],
      [2,'Мясные чипсы Острые','chipsy-hot','Пикантные мясные чипсы с перцем чили.','Говядина, перец чили, специи, соль',650,'шт','100г',0,'Хранить в сухом месте при t до +25°C','90 суток',0,1,2],
      [3,'Колбаса сырокопчёная Альпийская','kolbasa-alpine','Копчёная колбаса по уникальному рецепту на горных травах.','Свинина, говядина, горные травы, специи',1200,'кг','300-400г',1,'Хранить при t от 0 до +12°C','30 суток',1,0,1],
      [4,'Набор «Гурман»','nabor-gurman','Стейк рибай + мясные чипсы + колбаса в подарочной упаковке.','',4500,'шт','~1кг',0,'Хранить при t от 0 до +4°C','5 суток',1,0,1],
      [5,'Набор «В дорогу»','nabor-v-dorogu','Мясные чипсы + колбаса в вакуумной упаковке. Идеально для поезда и самолёта.','',2200,'шт','~500г',0,'Без холодильника до 12 часов','15 суток в вакууме',0,1,1],
    ];
    prods.forEach(p => db.run('INSERT INTO products (category_id,name,slug,description,composition,price,price_unit,weight,is_weighted,storage_info,shelf_life,is_hit,is_new,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', p));
  }

  saveDb();
  return db;
});

function saveDb() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

// Helper wrappers to match better-sqlite3-like API
function getDb() { return db; }

function all(sql, ...params) {
  try {
    const stmt = db.prepare(sql);
    if (params.length) stmt.bind(params.flat());
    const results = [];
    while (stmt.step()) results.push(stmt.getAsObject());
    stmt.free();
    return results;
  } catch (e) { console.error('DB all error:', e.message, sql); return []; }
}

function get(sql, ...params) {
  const rows = all(sql, ...params);
  return rows[0] || null;
}

function run(sql, ...params) {
  try {
    db.run(sql, params.flat());
    saveDb();
    const lastId = db.exec("SELECT last_insert_rowid()")[0]?.values[0][0] || 0;
    return { lastInsertRowid: lastId };
  } catch (e) { console.error('DB run error:', e.message, sql); return { lastInsertRowid: 0 }; }
}

module.exports = { dbReady, getDb, all, get, run, saveDb };
