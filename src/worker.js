// Freshy API — Cloudflare Workers + D1
// Secrets المطلوبة (تُضاف بـ wrangler secret put): ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET

const enc = new TextEncoder();
const COOKIE = 'freshy_admin';
const DELIVERY_COOKIE = 'freshy_delivery';
const SESSION_HOURS = 12;
const UNITS = ['kg', 'half_kg', 'piece', 'box'];
const STATUSES = ['new', 'preparing', 'delivering', 'completed', 'cancelled'];
const MAX_IMG = 1_300_000; // bytes
const PUBLIC_SETTINGS = ['store_name', 'tagline', 'phone', 'address', 'hero_image_id',
  'hero_title', 'hero_subtitle', 'announcement', 'delivery_fee', 'free_delivery_over', 'min_order'];

const SEC = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), {
  status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SEC, ...h },
});
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

/* ---------- تشفير الجلسة ---------- */
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
}
async function sameSecret(input, expected) {
  if (!expected) return false;
  return safeEq(await hmac('cmp', String(input)), await hmac('cmp', expected));
}
async function makeToken(env) {
  const p = b64u(enc.encode(JSON.stringify({ exp: Date.now() + SESSION_HOURS * 3600e3 })));
  return p + '.' + b64u(await hmac(env.SESSION_SECRET, p));
}
async function authed(req, env, cookieName = COOKIE) {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) return false;
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + cookieName + '=([^;]+)'));
  if (!m) return false;
  const [p, s] = m[1].split('.');
  if (!p || !s) return false;
  const expect = b64u(await hmac(env.SESSION_SECRET, p));
  if (!safeEq(enc.encode(expect), enc.encode(s))) return false;
  try { return JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))).exp > Date.now(); } catch { return false; }
}
const cookie = (v, age, name = COOKIE) => `${name}=${v}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`;

/* ---------- أدوات ---------- */
const priceAfter = (price, d) => (d ? Math.round(price * (100 - d)) / 100 : price);
const DISCOUNT_SQL = `(SELECT MAX(o.discount_percent) FROM offers o WHERE o.product_id = p.id AND o.active = 1
  AND (o.ends_at IS NULL OR o.ends_at = '' OR o.ends_at >= date('now','+2 hours')))`;

async function getSettings(env, keys = PUBLIC_SETTINGS) {
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all();
  const out = {};
  for (const r of results) if (keys.includes(r.key)) out[r.key] = r.value;
  return out;
}
function toB64(buf) {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

/* ---------- المسارات ---------- */
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try {
      return await api(req, env, url);
    } catch (e) {
      if (e.status) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'حدث خطأ في الخادم' }, 500);
    }
  },
};

async function api(req, env, url) {
  const m = req.method, p = url.pathname;
  if (m !== 'GET' && m !== 'HEAD') {
    const o = req.headers.get('origin');
    if (o && new URL(o).host !== url.host) throw fail('forbidden', 403);
  }
  let r;
  if (p === '/api/store' && m === 'GET') return storeData(env);
  if ((r = p.match(/^\/api\/img\/(\d+)$/)) && m === 'GET') return image(env, +r[1]);
  if (p === '/api/orders' && m === 'POST') return createOrder(req, env);
  if (p === '/api/admin/login' && m === 'POST') return login(req, env);
  if (p === '/api/delivery/login' && m === 'POST') return deliveryLogin(req, env);
  if (p === '/api/delivery/logout' && m === 'POST') return json({ ok: true }, 200, { 'set-cookie': cookie('', 0, DELIVERY_COOKIE) });
  if (p.startsWith('/api/delivery/')) {
    if (!(await authed(req, env, DELIVERY_COOKIE))) throw fail('غير مصرح', 401);
    return deliveryApi(req, env, p, m);
  }
  if (p === '/api/admin/logout' && m === 'POST') return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) });
  if (p.startsWith('/api/admin/')) {
    if (!(await authed(req, env))) throw fail('غير مصرح', 401);
    return admin(req, env, url, p, m);
  }
  throw fail('غير موجود', 404);
}

/* ---------- الواجهة العامة ---------- */
async function storeData(env) {
  const [settings, cats, prods, offs] = await Promise.all([
    getSettings(env),
    env.DB.prepare('SELECT id, name, image_id FROM categories WHERE active = 1 ORDER BY sort_order, id').all(),
    env.DB.prepare(`SELECT p.id, p.category_id, p.name, p.description, p.price, p.unit, p.image_id, ${DISCOUNT_SQL} AS discount
      FROM products p LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.active = 1 AND (p.category_id IS NULL OR c.active = 1) ORDER BY p.sort_order, p.id`).all(),
    env.DB.prepare(`SELECT o.id, o.title, o.product_id, o.discount_percent FROM offers o JOIN products p ON p.id = o.product_id
      WHERE o.active = 1 AND p.active = 1 AND (o.ends_at IS NULL OR o.ends_at = '' OR o.ends_at >= date('now','+2 hours'))
      ORDER BY o.discount_percent DESC`).all(),
  ]);
  return json({ settings, categories: cats.results, products: prods.results, offers: offs.results },
    200, { 'cache-control': 'public, max-age=20' });
}

async function image(env, id) {
  const row = await env.DB.prepare('SELECT mime, data FROM images WHERE id = ?').bind(id).first();
  if (!row) return new Response('Not found', { status: 404 });
  const bin = atob(row.data);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Response(u, { headers: { 'content-type': row.mime, 'cache-control': 'public, max-age=31536000, immutable', ...SEC } });
}

async function createOrder(req, env) {
  const b = await req.json().catch(() => null);
  if (!b) throw fail('بيانات غير صالحة');
  const name = String(b.name || '').trim().slice(0, 80);
  const phone = String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 16);
  const address = String(b.address || '').trim().slice(0, 300);
  const notes = String(b.notes || '').trim().slice(0, 300);
  const latitude = b.latitude == null || b.latitude === '' ? null : Number(b.latitude);
  const longitude = b.longitude == null || b.longitude === '' ? null : Number(b.longitude);
  if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) throw fail('حدد موقع التوصيل على الخريطة أولاً');
  const locationUrl = `https://www.google.com/maps?q=${latitude},${longitude}`;
  if (name.length < 2) throw fail('اكتب الاسم');
  if (!/^\+?\d{8,15}$/.test(phone)) throw fail('رقم الهاتف غير صحيح');
  if (address.length < 5) throw fail('اكتب العنوان بالتفصيل');
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 60) throw fail('السلة فارغة');

  const recent = await env.DB.prepare(`SELECT COUNT(*) n FROM orders WHERE phone = ? AND created_at > datetime('now','-1 minute')`).bind(phone).first();
  if (recent.n >= 3) throw fail('طلبات كثيرة خلال وقت قصير، حاول بعد قليل', 429);

  const ids = [...new Set(b.items.map((i) => parseInt(i.id)).filter(Boolean))];
  if (!ids.length) throw fail('السلة فارغة');
  const { results } = await env.DB.prepare(`SELECT p.id, p.name, p.price, p.unit, ${DISCOUNT_SQL} AS discount FROM products p
    LEFT JOIN categories c ON c.id = p.category_id WHERE p.active = 1 AND (p.category_id IS NULL OR c.active = 1)
    AND p.id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  const map = new Map(results.map((r) => [r.id, r]));

  const items = [];
  let subtotal = 0;
  for (const i of b.items) {
    const pr = map.get(parseInt(i.id));
    if (!pr) throw fail('أحد المنتجات لم يعد متاحاً، حدّث الصفحة وحاول مرة أخرى', 409);
    const step = pr.unit === 'kg' ? 0.5 : 1;
    const qty = Math.round(Number(i.qty) / step) * step;
    if (!(qty >= step) || qty > 100) throw fail('كمية غير صحيحة');
    const price = priceAfter(pr.price, pr.discount);
    const line = Math.round(price * qty * 100) / 100;
    subtotal += line;
    items.push({ id: pr.id, name: pr.name, unit: pr.unit, qty, price, line });
  }
  subtotal = Math.round(subtotal * 100) / 100;

  const s = await getSettings(env);
  const minOrder = Number(s.min_order) || 0;
  if (subtotal < minOrder) throw fail(`الحد الأدنى للطلب ${minOrder} جنيه`);
  const freeOver = Number(s.free_delivery_over) || 0;
  const fee = freeOver > 0 && subtotal >= freeOver ? 0 : Number(s.delivery_fee) || 0;
  const total = Math.round((subtotal + fee) * 100) / 100;

  const res = await env.DB.prepare(`INSERT INTO orders (customer_name, phone, address, notes, items, subtotal, delivery_fee, total, latitude, longitude, location_url)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(name, phone, address, notes, JSON.stringify(items), subtotal, fee, total, latitude, longitude, locationUrl).run();
  const id = res.meta.last_row_id;
  return json({ id, order_no: 1000 + id, items, subtotal, delivery_fee: fee, total, status: 'new' }, 201);
}

/* ---------- دخول المدير ---------- */
async function login(req, env) {
  if (!env.ADMIN_USERNAME || !env.ADMIN_PASSWORD || !env.SESSION_SECRET) throw fail('لم يتم ضبط بيانات المدير على الخادم (Secrets)', 500);
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  const since = Date.now() - 15 * 60e3;
  await env.DB.prepare('DELETE FROM login_attempts WHERE at < ?').bind(since).run();
  const c = await env.DB.prepare('SELECT COUNT(*) n FROM login_attempts WHERE ip = ?').bind(ip).first();
  if (c.n >= 8) throw fail('محاولات كثيرة، حاول بعد 15 دقيقة', 429);
  const b = await req.json().catch(() => ({}));
  const okU = await sameSecret(b.username || '', env.ADMIN_USERNAME);
  const okP = await sameSecret(b.password || '', env.ADMIN_PASSWORD);
  if (!(okU && okP)) {
    await env.DB.prepare('INSERT INTO login_attempts (ip, at) VALUES (?,?)').bind(ip, Date.now()).run();
    throw fail('اسم المستخدم أو كلمة المرور غير صحيحة', 401);
  }
  await env.DB.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run();
  return json({ ok: true }, 200, { 'set-cookie': cookie(await makeToken(env), SESSION_HOURS * 3600) });
}

/* ---------- دخول ولوحة الدليفري ---------- */
async function deliveryLogin(req, env) {
  if (!env.DELIVERY_USERNAME || !env.DELIVERY_PASSWORD || !env.SESSION_SECRET) throw fail('بيانات دخول الدليفري غير مضبوطة على الخادم', 500);
  const b = await req.json().catch(() => ({}));
  const okU = await sameSecret(b.username || '', env.DELIVERY_USERNAME);
  const okP = await sameSecret(b.password || '', env.DELIVERY_PASSWORD);
  if (!(okU && okP)) throw fail('اسم المستخدم أو كلمة المرور غير صحيحة', 401);
  return json({ ok: true }, 200, { 'set-cookie': cookie(await makeToken(env), SESSION_HOURS * 3600, DELIVERY_COOKIE) });
}
async function deliveryApi(req, env, p, m) {
  if (p === '/api/delivery/me' && m === 'GET') return json({ ok: true });
  if (p === '/api/delivery/orders' && m === 'GET') {
    const { results } = await env.DB.prepare("SELECT * FROM orders WHERE driver_name != '' AND status IN ('preparing','delivering') ORDER BY id DESC LIMIT 200").all();
    return json(results.map((o) => ({ ...o, order_no: 1000 + o.id, items: JSON.parse(o.items) })));
  }
  const parts = p.split('/');
  const match = parts.length === 5 && parts[1] === 'api' && parts[2] === 'delivery' && parts[3] === 'orders' && /^[0-9]+$/.test(parts[4]) ? [p, parts[4]] : null;
  if (match && m === 'PUT') {
    const id = +match[1], b = await req.json().catch(() => ({}));
    if (!['delivering','completed'].includes(b.status)) throw fail('حالة غير صحيحة');
    const result = await env.DB.prepare("UPDATE orders SET status = ? WHERE id = ? AND driver_name != '' AND status IN ('preparing','delivering')").bind(b.status, id).run();
    if (!result.meta.changes) throw fail('الطلب غير مسند إلى الدليفري', 404);
    return json({ ok: true });
  }
  throw fail('غير موجود', 404);
}

/* ---------- لوحة التحكم ---------- */
const TABLES = {
  categories: { fields: { name: 's', image_id: 'i?', sort_order: 'n', active: 'b' }, req: ['name'], img: true },
  products: { fields: { category_id: 'i?', name: 's', description: 's', price: 'n', unit: 'u', image_id: 'i?', sort_order: 'n', active: 'b' }, req: ['name', 'price'], img: true },
  offers: { fields: { product_id: 'i', title: 's', discount_percent: 'n', ends_at: 'd?', active: 'b' }, req: ['product_id', 'discount_percent'] },
};

function clean(def, body, partial) {
  const out = {};
  for (const [k, t] of Object.entries(def.fields)) {
    if (!(k in body)) continue;
    let v = body[k];
    if (t === 's') v = String(v ?? '').trim().slice(0, 500);
    else if (t === 'd?') { v = v ? String(v).slice(0, 10) : null; if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw fail('تاريخ غير صحيح'); }
    else if (t === 'n') { v = Number(v); if (!Number.isFinite(v)) throw fail('قيمة رقمية غير صحيحة'); }
    else if (t === 'i') { v = parseInt(v); if (!v) throw fail('قيمة غير صحيحة'); }
    else if (t === 'i?') v = v ? parseInt(v) || null : null;
    else if (t === 'b') v = v ? 1 : 0;
    else if (t === 'u') { if (!UNITS.includes(v)) throw fail('وحدة بيع غير صحيحة'); }
    out[k] = v;
  }
  for (const r of def.req) if ((!partial || r in out) && (out[r] === '' || out[r] == null)) throw fail('بيانات ناقصة');
  if ('price' in out && out.price < 0) throw fail('السعر غير صحيح');
  if ('discount_percent' in out && (out.discount_percent <= 0 || out.discount_percent > 95)) throw fail('نسبة الخصم يجب أن تكون بين 1 و 95');
  return out;
}

async function admin(req, env, url, p, m) {
  let r;
  if (p === '/api/admin/me') return json({ ok: true });
  if (p === '/api/admin/stats' && m === 'GET') return stats(env);

  if (p === '/api/admin/settings') {
    if (m === 'GET') return json(await getSettings(env));
    if (m === 'PUT') {
      const b = await req.json().catch(() => ({}));
      const stmts = [];
      for (const k of PUBLIC_SETTINGS) {
        if (!(k in b)) continue;
        let v = String(b[k] ?? '').trim().slice(0, 500);
        if (['delivery_fee', 'free_delivery_over', 'min_order'].includes(k)) v = String(Math.max(0, Number(v) || 0));
        if (k === 'whatsapp') v = v.replace(/[^\d+]/g, '');
        stmts.push(env.DB.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v));
      }
      if (stmts.length) await env.DB.batch(stmts);
      return json(await getSettings(env));
    }
  }

  if (p === '/api/admin/upload' && m === 'POST') {
    const mime = (req.headers.get('content-type') || '').split(';')[0];
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw fail('الصيغة المسموحة: JPG أو PNG أو WebP');
    const buf = await req.arrayBuffer();
    if (!buf.byteLength) throw fail('ملف فارغ');
    if (buf.byteLength > MAX_IMG) throw fail('حجم الصورة كبير جداً');
    const res = await env.DB.prepare('INSERT INTO images (mime, data) VALUES (?,?)').bind(mime, toB64(buf)).run();
    return json({ id: res.meta.last_row_id }, 201);
  }

  if (p === '/api/admin/delivery' && m === 'GET') {
    const { results } = await env.DB.prepare("SELECT * FROM orders WHERE driver_name != '' AND status IN ('preparing','delivering') ORDER BY id DESC LIMIT 200").all();
    return json(results.map((o) => ({ ...o, order_no: 1000 + o.id, items: JSON.parse(o.items) })));
  }
  if (p === '/api/admin/orders' && m === 'GET') {
    const st = url.searchParams.get('status');
    const q = STATUSES.includes(st)
      ? env.DB.prepare('SELECT * FROM orders WHERE status = ? ORDER BY id DESC LIMIT 200').bind(st)
      : env.DB.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 200');
    const { results } = await q.all();
    return json(results.map((o) => ({ ...o, order_no: 1000 + o.id, items: JSON.parse(o.items) })));
  }
  if ((r = p.match(/^\/api\/admin\/orders\/(\d+)$/))) {
    const id = +r[1];
    if (m === 'PUT') {
      const b = await req.json().catch(() => ({}));
      if (b.status !== undefined && !STATUSES.includes(b.status)) throw fail('حالة غير صحيحة');
      if (b.driver_name !== undefined) {
        const driver = String(b.driver_name || '').trim().slice(0, 80);
        await env.DB.prepare('UPDATE orders SET driver_name = ?, assigned_at = ? WHERE id = ?').bind(driver, driver ? new Date().toISOString() : null, id).run();
      }
      if (b.status !== undefined) await env.DB.prepare('UPDATE orders SET status = ? WHERE id = ?').bind(b.status, id).run();
      return json({ ok: true });
    }
    if (m === 'DELETE') { await env.DB.prepare('DELETE FROM orders WHERE id = ?').bind(id).run(); return json({ ok: true }); }
  }

  if ((r = p.match(/^\/api\/admin\/(categories|products|offers)(?:\/(\d+))?$/))) {
    const t = r[1], id = r[2] ? +r[2] : null, def = TABLES[t];
    if (m === 'GET' && !id) {
      const sql = t === 'offers'
        ? 'SELECT o.*, p.name AS product_name FROM offers o JOIN products p ON p.id = o.product_id ORDER BY o.id DESC'
        : `SELECT * FROM ${t} ORDER BY sort_order, id`;
      return json((await env.DB.prepare(sql).all()).results);
    }
    if (m === 'POST' && !id) {
      const b = clean(def, await req.json().catch(() => ({})), false);
      const cols = Object.keys(b);
      const res = await env.DB.prepare(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => b[c])).run();
      return json({ id: res.meta.last_row_id }, 201);
    }
    if (m === 'PUT' && id) {
      const b = clean(def, await req.json().catch(() => ({})), true);
      const cols = Object.keys(b);
      if (!cols.length) throw fail('لا توجد تغييرات');
      await env.DB.prepare(`UPDATE ${t} SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE id = ?`).bind(...cols.map((c) => b[c]), id).run();
      return json({ ok: true });
    }
    if (m === 'DELETE' && id) {
      await env.DB.prepare(`DELETE FROM ${t} WHERE id = ?`).bind(id).run();
      return json({ ok: true });
    }
  }
  throw fail('غير موجود', 404);
}

async function stats(env) {
  const db = env.DB;
  const day = (off) => new Date(Date.now() + 2 * 3600e3 - off * 864e5).toISOString().slice(0, 10);
  const [days, cust, recent, byStatus, counts] = await Promise.all([
    db.prepare(`SELECT date(created_at,'+2 hours') d, COUNT(*) n, COALESCE(SUM(total),0) s FROM orders
      WHERE status != 'cancelled' AND created_at >= datetime('now','-9 days') GROUP BY d`).all(),
    db.prepare('SELECT COUNT(DISTINCT phone) n FROM orders').first(),
    db.prepare('SELECT id, customer_name, total, status, created_at FROM orders ORDER BY id DESC LIMIT 5').all(),
    db.prepare('SELECT status, COUNT(*) n FROM orders GROUP BY status').all(),
    db.prepare('SELECT (SELECT COUNT(*) FROM products) products, (SELECT COUNT(*) FROM categories) categories').first(),
  ]);
  const map = new Map(days.results.map((r) => [r.d, r]));
  const week = [];
  for (let i = 6; i >= 0; i--) { const d = day(i), r = map.get(d); week.push({ date: d, orders: r?.n || 0, sales: r?.s || 0 }); }
  const t = map.get(day(0)) || { n: 0, s: 0 }, y = map.get(day(1)) || { n: 0, s: 0 };
  const pct = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
  // تنظيف الصور اليتيمة (أقدم من يوم)
  await db.prepare(`DELETE FROM images WHERE created_at < datetime('now','-1 day') AND id NOT IN (
    SELECT image_id FROM products WHERE image_id IS NOT NULL UNION SELECT image_id FROM categories WHERE image_id IS NOT NULL
    UNION SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'hero_image_id' AND value != '')`).run();
  return json({
    today: { orders: t.n, sales: t.s, ordersChange: pct(t.n, y.n), salesChange: pct(t.s, y.s) },
    customers: cust.n, week, recent: recent.results.map((o) => ({ ...o, order_no: 1000 + o.id })),
    byStatus: Object.fromEntries(byStatus.results.map((r) => [r.status, r.n])), ...counts,
  });
}
