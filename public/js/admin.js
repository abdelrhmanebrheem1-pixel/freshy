(() => {
  const UNIT = { kg: 'كيلو', half_kg: 'نصف كيلو', piece: 'قطعة', box: 'صندوق' };
  const ST = { new: 'طلب جديد', preparing: 'قيد التجهيز', delivering: 'خرج للتوصيل', completed: 'تم التسليم', cancelled: 'ملغي' };
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 });
  const money = (n) => nf.format(n) + ' ج.م';
  const ic = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
  const NAV = [
    ['dash', 'الرئيسية', ic('<path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>')],
    ['orders', 'الطلبات', ic('<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.3a2 2 0 0 0 2-1.5L20.5 8H6.2"/><circle cx="10" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>')],
    ['products', 'المنتجات', ic('<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>')],
    ['categories', 'الأقسام', ic('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')],
    ['offers', 'العروض', ic('<path d="M20 12 12 20 4 12V4h8z"/><circle cx="8.5" cy="8.5" r="1.2"/>')],
    ['settings', 'الإعدادات', ic('<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2L10 21h4l.6-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>')],
  ];
  let view = 'dash', cache = {}, liveTimer = null;

  /* ---------- شبكة ---------- */
  async function api(path, method = 'GET', body, raw) {
    const opt = { method, credentials: 'same-origin', headers: {} };
    if (raw) { opt.body = raw; opt.headers['content-type'] = raw.type; }
    else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['content-type'] = 'application/json'; }
    const r = await fetch('/api/admin' + path, opt);
    if (r.status === 401 && path !== '/login') { showLogin(); throw new Error('انتهت الجلسة'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'حدث خطأ');
    return d;
  }
  let tt;
  function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 2400); }
  const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message); } };

  /* ---------- دخول ---------- */
  function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }
  $('#lf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target, err = $('#lerr'); err.textContent = '';
    try { await api('/login', 'POST', { username: f.username.value, password: f.password.value }); f.password.value = ''; start(); }
    catch (ex) { err.textContent = ex.message; }
  });
  $('#logout').addEventListener('click', async () => { await fetch('/api/admin/logout', { method: 'POST' }); showLogin(); });
  async function start() {
    try { await api('/me'); } catch { return showLogin(); }
    $('#login').hidden = true; $('#app').hidden = false;
    if ('Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch {} }
    renderNav(); go(view);
  }
  function renderNav() {
    const h = NAV.map(([k, n, i]) => `<button class="nv${k === view ? ' on' : ''}" data-v="${k}">${i}<span>${n}</span></button>`).join('');
    const delivery = '<a class="nv" href="/delivery/">🚚<span>لوحة الدليفري</span></a>';
    $('#nav').innerHTML = h + delivery; $('#tabs').innerHTML = h;
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) go(b.dataset.v); });
  function go(v) { view = v; if (liveTimer) clearInterval(liveTimer); liveTimer = null; renderNav(); $('#main').innerHTML = '<p>جاري التحميل...</p>'; guard(VIEWS[v])(); window.scrollTo(0, 0); if (v === 'orders') liveTimer = setInterval(() => { if (!document.hidden && view === 'orders') guard(() => orders(true))(); }, 15000); else if (v === 'dash') liveTimer = setInterval(() => { if (!document.hidden && view === 'dash') guard(dash)(); }, 30000); }

  /* ---------- نافذة ---------- */
  function dialog(title, html) { $('#dT').textContent = title; $('#dB').innerHTML = html; $('#dlg').hidden = false; }
  const closeDlg = () => ($('#dlg').hidden = true);
  $('#dX').addEventListener('click', closeDlg);
  $('#dlg').addEventListener('click', (e) => { if (e.target.id === 'dlg') closeDlg(); });

  /* ---------- ضغط ورفع الصور ---------- */
  async function compress(file, max) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    for (let q = 0.86; q > 0.3; q -= 0.12) {
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
      if (b.size < 1_100_000) return b;
    }
    throw new Error('الصورة كبيرة جداً، اختر صورة أصغر');
  }
  // حقل صورة: يحدّث vals[key] بمعرّف الصورة
  function imageField(key, vals, label, max) {
    const id = 'img_' + key;
    setTimeout(() => {
      const box = $('#' + id), render = () => {
        box.querySelector('.pv').innerHTML = vals[key] ? `<img src="/api/img/${vals[key]}" alt="">` : 'لا توجد صورة';
        box.querySelector('[data-rm]').hidden = !vals[key];
      };
      render();
      box.querySelector('input').addEventListener('change', guard(async (e) => {
        const f = e.target.files[0]; if (!f) return;
        toast('جاري رفع الصورة...');
        const blob = await compress(f, max);
        vals[key] = (await api('/upload', 'POST', undefined, blob)).id; render(); toast('تم رفع الصورة');
      }));
      box.querySelector('[data-rm]').addEventListener('click', () => { vals[key] = null; render(); });
    });
    return `<div id="${id}"><label>${label}</label><div class="imgf"><div class="pv"></div>
      <div><label class="btn g sm" style="cursor:pointer">اختيار صورة<input type="file" accept="image/*" hidden></label>
      <button type="button" class="btn g sm" data-rm>حذف الصورة</button></div></div></div>`;
  }

  /* ---------- لوحة الإحصائيات ---------- */
  const chg = (v) => (v == null ? '' : `<small class="${v >= 0 ? 'up' : 'dn'}">${v >= 0 ? '↑' : '↓'} ${nf.format(Math.abs(v))}٪</small>`);
  const days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  async function dash() {
    const s = await api('/stats');
    const ms = Math.max(1, ...s.week.map((d) => d.sales)), mo = Math.max(1, ...s.week.map((d) => d.orders));
    $('#main').innerHTML = `<div class="bar"><h1 class="t">لوحة التحكم</h1><a class="btn y sm" href="/" target="_blank">فتح المتجر</a></div>
      <div class="kpis">
        <div class="kpi r"><span>مبيعات اليوم</span><b>${money(s.today.sales)}</b>${chg(s.today.salesChange)}</div>
        <div class="kpi"><span>طلبات اليوم</span><b>${nf.format(s.today.orders)}</b>${chg(s.today.ordersChange)}</div>
        <div class="kpi"><span>العملاء</span><b>${nf.format(s.customers)}</b></div>
        <div class="kpi"><span>طلبات جديدة</span><b>${nf.format(s.byStatus.new || 0)}</b></div>
        <div class="kpi"><span>المنتجات</span><b>${nf.format(s.products)}</b></div></div>
      <div class="box"><h2>مبيعات الأسبوع</h2><div class="chart">${s.week.map((d) => `<div><em>${d.sales ? nf.format(Math.round(d.sales)) : ''}</em>
        <div class="bars"><i class="s" style="height:${(d.sales / ms) * 100}%"></i><i class="o" style="height:${(d.orders / mo) * 100}%"></i></div>
        <small>${days[new Date(d.date + 'T12:00:00').getDay()]}</small></div>`).join('')}</div>
        <div class="legend"><span><i style="background:var(--red)"></i>المبيعات</span><span><i style="background:var(--yellow)"></i>عدد الطلبات</span></div></div>
      <div class="box"><h2>آخر الطلبات</h2>${s.recent.length ? s.recent.map((o) => `<div class="row"><div><b>#${nf.format(o.order_no)}</b> <span class="st ${o.status}">${ST[o.status]}</span><div class="help">${esc(o.customer_name)}</div></div><b>${money(o.total)}</b></div>`).join('') : '<p class="help">لا توجد طلبات بعد.</p>'}
        <button class="btn sm" data-v="orders" style="margin-top:10px">كل الطلبات</button></div>`;
  }

  /* ---------- الطلبات ---------- */
  let ordFilter = '';
  async function orders(silent = false) {
    const list = await api('/orders' + (ordFilter ? '?status=' + ordFilter : ''));
    const hadOrdersSnapshot = Array.isArray(cache.orders);\n    const previousNewest = cache.orders?.[0]?.id || 0;
    cache.orders = list;
    if (silent && hadOrdersSnapshot && list[0]?.id > previousNewest) {
      toast('وصل طلب جديد إلى المتجر');
      if ('Notification' in window && Notification.permission === 'granted') { try { new Notification('Freshy — طلب جديد', { body: 'وصل طلب جديد رقم ' + (list[0].order_no || list[0].id), icon: '/logo.svg' }); } catch {} }
      try { const C = window.AudioContext || window.webkitAudioContext; if (C) { const ctx = new C(), osc = ctx.createOscillator(), gain = ctx.createGain(); osc.connect(gain); gain.connect(ctx.destination); osc.frequency.value = 880; gain.gain.value = 0.12; osc.start(); osc.stop(ctx.currentTime + 0.22); osc.onended = () => ctx.close(); } } catch {}
    }
    $('#main').innerHTML = `<div class="bar"><div><h1 class="t">الطلبات</h1><div class="help">تتحدث الطلبات تلقائياً كل 15 ثانية</div></div><div class="row-actions"><button class="btn y sm" data-refresh-orders>تحديث الآن ↻</button><button class="btn g sm" data-enable-notifications>تفعيل الإشعارات</button></div></div>
      <div class="chips"><button class="chip${!ordFilter ? ' on' : ''}" data-f="">الكل</button>${Object.entries(ST).map(([k, v]) => `<button class="chip${ordFilter === k ? ' on' : ''}" data-f="${k}">${v}</button>`).join('')}</div>
      ${list.length ? list.map((o) => `<div class="ord" data-id="${o.id}"><div class="h"><b>#${nf.format(o.order_no)}</b>
        <select data-st aria-label="حالة الطلب">${Object.entries(ST).map(([k, v]) => `<option value="${k}"${o.status === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="meta"><span>👤 ${esc(o.customer_name)} — <a href="tel:${esc(o.phone)}">${esc(o.phone)}</a></span><span>📍 ${esc(o.address)}</span>${o.notes ? `<span>📝 ${esc(o.notes)}</span>` : ''}
        <span class="help">${esc(o.created_at)} (UTC)</span></div>
        <ul>${o.items.map((i) => `<li>${esc(i.name)} — ${nf.format(i.qty)} ${UNIT[i.unit] || ''} × ${nf.format(i.price)} = ${nf.format(i.line)}</li>`).join('')}</ul>
        <div class="row"><span>توصيل: ${o.delivery_fee ? money(o.delivery_fee) : 'مجاني'}</span><b>الإجمالي ${money(o.total)}</b></div>
        <div class="assign"><label>مندوب التوصيل<input data-driver value="${esc(o.driver_name || '')}" placeholder="اكتب اسم المندوب"></label><button class="btn y sm" data-assign-driver>إسناد للمندوب</button></div>
        <button class="btn g sm" data-del-order>حذف الطلب</button></div>`).join('') : '<p class="help">لا توجد طلبات.</p>'}`;
  }
  document.addEventListener('click', guard(async (e) => {
    if (e.target.closest('[data-enable-notifications]')) { if (!('Notification' in window)) return toast('المتصفح لا يدعم إشعارات الويب'); const permission = await Notification.requestPermission(); toast(permission === 'granted' ? 'تم تفعيل إشعارات الطلبات' : 'لم يتم السماح بالإشعارات من المتصفح'); return; }
    if (e.target.closest('[data-refresh-orders]')) return orders();
    const assign = e.target.closest('[data-assign-driver]');
    if (assign) { const card = assign.closest('.ord'), name = card.querySelector('[data-driver]').value.trim(); if (!name) return toast('اكتب اسم مندوب التوصيل'); const status = card.querySelector('[data-st]').value; await api('/orders/' + card.dataset.id, 'PUT', { driver_name: name, status: status === 'new' ? 'preparing' : status }); toast('تم إسناد الطلب إلى ' + name); return orders(); }
    const f = e.target.closest('[data-f]'); if (f) { ordFilter = f.dataset.f; return orders(); }
    const d = e.target.closest('[data-del-order]');
    if (d && confirm('حذف هذا الطلب نهائياً؟')) { await api('/orders/' + d.closest('.ord').dataset.id, 'DELETE'); orders(); }
  }));
  document.addEventListener('change', guard(async (e) => {
    if (!e.target.matches('[data-st]')) return;
    await api('/orders/' + e.target.closest('.ord').dataset.id, 'PUT', { status: e.target.value }); toast('تم تحديث حالة الطلب');
  }));

  /* ---------- نموذج عام ---------- */
  function formHtml(fields, vals) {
    return fields.map((f) => {
      if (f.t === 'image') return imageField(f.k, vals, f.l, f.max || 900);
      if (f.t === 'check') return `<label class="chk"><input type="checkbox" name="${f.k}" ${vals[f.k] ? 'checked' : ''}>${f.l}</label>`;
      if (f.t === 'select') return `<label>${f.l}<select name="${f.k}">${f.o.map(([v, n]) => `<option value="${esc(v)}"${String(vals[f.k] ?? '') === String(v) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
      if (f.t === 'area') return `<label>${f.l}<textarea name="${f.k}">${esc(vals[f.k] ?? '')}</textarea></label>`;
      return `<label>${f.l}<input name="${f.k}" type="${f.t || 'text'}" ${f.t === 'number' ? 'step="any" min="0"' : ''} value="${esc(vals[f.k] ?? '')}" ${f.r ? 'required' : ''}>${f.h ? `<span class="help">${f.h}</span>` : ''}</label>`;
    }).join('');
  }
  function openForm(title, fields, vals, onSave) {
    dialog(title, `<form id="gf" style="display:grid;gap:12px" novalidate>${formHtml(fields, vals)}<div class="err" id="gerr"></div><button class="btn" type="submit">حفظ</button></form>`);
    $('#gf').addEventListener('submit', async (e) => {
      e.preventDefault();
      const out = { ...vals };
      for (const f of fields) {
        if (f.t === 'image') continue;
        const el = e.target.elements[f.k];
        out[f.k] = f.t === 'check' ? el.checked : f.t === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
      }
      try { await onSave(out); closeDlg(); toast('تم الحفظ'); } catch (ex) { $('#gerr').textContent = ex.message; }
    });
  }
  const save = (t, id, body) => api(`/${t}${id ? '/' + id : ''}`, id ? 'PUT' : 'POST', body);
  const del = guard(async (t, id, msg, refresh) => { if (confirm(msg)) { await api(`/${t}/${id}`, 'DELETE'); toast('تم الحذف'); refresh(); } });
  const thumb = (id) => (id ? `<img src="/api/img/${id}" alt="" loading="lazy">` : '🌿');

  /* ---------- المنتجات ---------- */
  async function products() {
    const [ps, cs, os] = await Promise.all([api('/products'), api('/categories'), api('/offers')]);
    cache.products = ps; cache.categories = cs;
    const cn = Object.fromEntries(cs.map((c) => [c.id, c.name]));
    const disc = {}; os.filter((o) => o.active).forEach((o) => (disc[o.product_id] = Math.max(disc[o.product_id] || 0, o.discount_percent)));
    $('#main').innerHTML = `<div class="bar"><h1 class="t">المنتجات</h1><button class="btn" data-new="p">+ منتج جديد</button></div>
      ${ps.length ? `<div class="tbl">${ps.map((p) => `<div class="it${p.active ? '' : ' off'}" data-id="${p.id}"><div class="ph">${thumb(p.image_id)}</div>
        <div><h3>${esc(p.name)}</h3><div class="m">${esc(cn[p.category_id] || 'بدون قسم')} • ${money(p.price)} / ${UNIT[p.unit]}${disc[p.id] ? ` • خصم ${nf.format(disc[p.id])}٪` : ''}</div>
        <div class="m">${p.active ? 'ظاهر في المتجر' : 'مخفي'}</div></div>
        <div class="ac"><button class="btn y sm" data-edit="p">تعديل</button><button class="btn g sm" data-tog="products">${p.active ? 'إخفاء' : 'تفعيل'}</button><button class="btn g sm" data-rm="products">حذف</button></div></div>`).join('')}</div>` : '<p class="help">لم تضف أي منتجات بعد.</p>'}`;
  }
  function productForm(p) {
    const cs = cache.categories || [];
    openForm(p.id ? 'تعديل منتج' : 'منتج جديد', [
      { k: 'name', l: 'اسم المنتج', r: 1 }, { k: 'category_id', l: 'القسم', t: 'select', o: [['', 'بدون قسم'], ...cs.map((c) => [c.id, c.name])] },
      { k: 'price', l: 'السعر بالجنيه المصري', t: 'number', r: 1 }, { k: 'unit', l: 'وحدة البيع', t: 'select', o: Object.entries(UNIT) },
      { k: 'description', l: 'وصف قصير (اختياري)', t: 'area' }, { k: 'image_id', t: 'image', l: 'صورة المنتج', max: 900 },
      { k: 'sort_order', l: 'الترتيب', t: 'number', h: 'الأصغر يظهر أولاً' }, { k: 'active', t: 'check', l: 'ظاهر في المتجر' },
    ], { unit: 'kg', active: 1, sort_order: 0, ...p }, async (v) => { await save('products', p.id, v); products(); });
  }

  /* ---------- الأقسام ---------- */
  async function categories() {
    const cs = await api('/categories'); cache.categories = cs;
    $('#main').innerHTML = `<div class="bar"><h1 class="t">الأقسام</h1><button class="btn" data-new="c">+ قسم جديد</button></div>
      <p class="help" style="margin-bottom:10px">قسما "الكل" و"العروض" يظهران تلقائياً في المتجر.</p>
      ${cs.length ? `<div class="tbl">${cs.map((c) => `<div class="it${c.active ? '' : ' off'}" data-id="${c.id}"><div class="ph">${thumb(c.image_id)}</div>
        <div><h3>${esc(c.name)}</h3><div class="m">${c.active ? 'ظاهر' : 'مخفي'}</div></div>
        <div class="ac"><button class="btn y sm" data-edit="c">تعديل</button><button class="btn g sm" data-tog="categories">${c.active ? 'إخفاء' : 'تفعيل'}</button><button class="btn g sm" data-rm="categories">حذف</button></div></div>`).join('')}</div>` : '<p class="help">لا توجد أقسام.</p>'}`;
  }
  const catForm = (c) => openForm(c.id ? 'تعديل قسم' : 'قسم جديد', [
    { k: 'name', l: 'اسم القسم', r: 1 }, { k: 'image_id', t: 'image', l: 'صورة القسم (مربعة يفضل)', max: 700 },
    { k: 'sort_order', l: 'الترتيب', t: 'number' }, { k: 'active', t: 'check', l: 'ظاهر في المتجر' },
  ], { active: 1, sort_order: 0, ...c }, async (v) => { await save('categories', c.id, v); categories(); });

  /* ---------- العروض ---------- */
  async function offers() {
    const [os, ps] = await Promise.all([api('/offers'), api('/products')]);
    cache.offers = os; cache.products = ps;
    const pm = Object.fromEntries(ps.map((p) => [p.id, p]));
    const today = new Date().toISOString().slice(0, 10);
    $('#main').innerHTML = `<div class="bar"><h1 class="t">العروض والخصومات</h1><button class="btn" data-new="o">+ عرض جديد</button></div>
      ${os.length ? `<div class="tbl">${os.map((o) => { const p = pm[o.product_id]; const ex = o.ends_at && o.ends_at < today; return `<div class="it${o.active && !ex ? '' : ' off'}" data-id="${o.id}"><div class="ph">${thumb(p?.image_id)}</div>
        <div><h3>${esc(o.title || o.product_name)}</h3><div class="m">${esc(o.product_name)} • خصم ${nf.format(o.discount_percent)}٪</div>
        ${p ? `<div class="m">${money(p.price)} ← <b>${money(Math.round(p.price * (100 - o.discount_percent)) / 100)}</b></div>` : ''}
        <div class="m">${ex ? 'منتهي' : o.ends_at ? 'ينتهي ' + esc(o.ends_at) : 'بدون تاريخ انتهاء'} • ${o.active ? 'مفعّل' : 'متوقف'}</div></div>
        <div class="ac"><button class="btn y sm" data-edit="o">تعديل</button><button class="btn g sm" data-tog="offers">${o.active ? 'إيقاف' : 'تفعيل'}</button><button class="btn g sm" data-rm="offers">حذف</button></div></div>`; }).join('')}</div>` : '<p class="help">لا توجد عروض. أضف عرضاً ليظهر قسم العروض في المتجر.</p>'}`;
  }
  function offerForm(o) {
    const ps = cache.products || [];
    if (!ps.length) return toast('أضف منتجات أولاً');
    openForm(o.id ? 'تعديل عرض' : 'عرض جديد', [
      { k: 'title', l: 'عنوان العرض (اختياري)' }, { k: 'product_id', l: 'المنتج', t: 'select', o: ps.map((p) => [p.id, `${p.name} — ${nf.format(p.price)} ج.م`]) },
      { k: 'discount_percent', l: 'نسبة الخصم ٪', t: 'number', r: 1, h: 'من 1 إلى 95' },
      { k: 'ends_at', l: 'تاريخ الانتهاء (اختياري)', t: 'date' }, { k: 'active', t: 'check', l: 'مفعّل' },
    ], { active: 1, product_id: ps[0].id, ...o, ends_at: o.ends_at || '' }, async (v) => { await save('offers', o.id, v); offers(); });
  }

  /* ---------- الإعدادات ---------- */
  async function settings() {
    const s = await api('/settings'), vals = { ...s, hero_image_id: s.hero_image_id ? +s.hero_image_id : null };
    $('#main').innerHTML = `<div class="bar"><h1 class="t">إعدادات المتجر</h1></div>
      <form id="sf" class="box" style="display:grid;gap:12px" novalidate>
        <h2>الصورة الرئيسية (Hero)</h2>
        ${imageField('hero_image_id', vals, 'صورة الإعلان — عريضة، مقاس مقترح 1600×600', 1800)}
        <div class="g2"><label>عنوان فوق الصورة (اختياري)<input name="hero_title" value="${esc(s.hero_title)}"></label><label>نص فرعي (اختياري)<input name="hero_subtitle" value="${esc(s.hero_subtitle)}"></label></div>
        <h2>بيانات المتجر</h2>
        <div class="g2"><label>اسم المتجر<input name="store_name" value="${esc(s.store_name)}"></label><label>الشعار النصي<input name="tagline" value="${esc(s.tagline)}"></label></div>
        <label>رقم واتساب لاستقبال الطلبات<input name="whatsapp" inputmode="tel" placeholder="01xxxxxxxxx أو 201xxxxxxxxx" value="${esc(s.whatsapp)}"><span class="help">الأرقام التي تبدأ بـ 0 تُحوَّل تلقائياً لكود مصر 20.</span></label>
        <div class="g2"><label>هاتف الاتصال<input name="phone" value="${esc(s.phone)}"></label><label>العنوان<input name="address" value="${esc(s.address)}"></label></div>
        <label>شريط إعلان أعلى الموقع (اختياري)<input name="announcement" value="${esc(s.announcement)}"></label>
        <h2>التوصيل</h2>
        <div class="g2"><label>رسوم التوصيل (ج.م)<input name="delivery_fee" type="number" min="0" step="any" value="${esc(s.delivery_fee)}"></label>
        <label>توصيل مجاني فوق (0 = غير مفعّل)<input name="free_delivery_over" type="number" min="0" step="any" value="${esc(s.free_delivery_over)}"></label></div>
        <label>الحد الأدنى للطلب (0 = بدون حد)<input name="min_order" type="number" min="0" step="any" value="${esc(s.min_order)}"></label>
        <button class="btn" type="submit">حفظ الإعدادات</button></form>`;
    $('#sf').addEventListener('submit', guard(async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(e.target)); body.hero_image_id = vals.hero_image_id || '';
      await api('/settings', 'PUT', body); toast('تم حفظ الإعدادات');
    }));
  }

  /* ---------- أحداث القوائم ---------- */
  const find = (list, el) => (cache[list] || []).find((x) => x.id === +el.closest('[data-id]').dataset.id);
  const REFRESH = { products, categories, offers };
  document.addEventListener('click', guard(async (e) => {
    const b = e.target.closest('[data-new],[data-edit],[data-tog],[data-rm]'); if (!b) return;
    const map = { p: ['products', productForm], c: ['categories', catForm], o: ['offers', offerForm] };
    if (b.dataset.new) { if (b.dataset.new === 'p' && !cache.categories) cache.categories = await api('/categories'); if (b.dataset.new === 'o' && !cache.products) cache.products = await api('/products'); return map[b.dataset.new][1]({}); }
    if (b.dataset.edit) { const [l, f] = map[b.dataset.edit]; return f(find(l, b)); }
    if (b.dataset.tog) { const t = b.dataset.tog, row = find(t, b); await api(`/${t}/${row.id}`, 'PUT', { active: !row.active }); return REFRESH[t](); }
    if (b.dataset.rm && b.closest('[data-id]') && REFRESH[b.dataset.rm]) {
      const t = b.dataset.rm, row = find(t, b);
      return del(t, row.id, t === 'products' ? 'حذف المنتج وعروضه نهائياً؟' : t === 'categories' ? 'حذف القسم؟ ستبقى منتجاته بدون قسم.' : 'حذف العرض؟', REFRESH[t]);
    }
  }));

  const VIEWS = { dash, orders, products, categories, offers, settings };
  start();
})();
