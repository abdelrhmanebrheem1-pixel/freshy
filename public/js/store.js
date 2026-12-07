(() => {
  const UNIT = { kg: 'كيلو', half_kg: 'نصف كيلو', piece: 'قطعة', box: 'صندوق' };
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 });
  const money = (n) => nf.format(n) + ' ج.م';
  const stepOf = (u) => (u === 'kg' ? 0.5 : 1);
  const priceOf = (p) => (p.discount ? Math.round(p.price * (100 - p.discount)) / 100 : p.price);
  const LEAF = '<svg class="lf" viewBox="0 0 64 52" fill="#C62320" stroke="none"><path d="M32 3c11 10 13 25 0 43C19 28 21 13 32 3z"/><path d="M29 48C14 48 5 39 3 22c15 0 25 9 26 26z"/><path d="M35 48c15 0 24-9 26-26-15 0-25 9-26 26z"/></svg>';
  const I = {
    all: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    tag: '<svg viewBox="0 0 24 24"><path d="M20 12 12 20 4 12V4h8z"/><circle cx="8.5" cy="8.5" r="1.2"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
    wa: '<svg viewBox="0 0 24 24"><path d="M3 21l1.7-5A8.5 8.5 0 1 1 8 19.3z"/><path d="M9 9c0 3 3 6 6 6l1.2-1.4-2-1-1 .6c-.8-.4-1.8-1.4-2.2-2.2l.6-1-1-2z"/></svg>',
  };

  let S = { settings: {}, categories: [], products: [], offers: [] };
  let filter = 'all', term = '';
  let cart = {};
  try { cart = JSON.parse(localStorage.getItem('freshy_cart') || '{}') || {}; } catch { cart = {}; }
  const draft = {};
  const saveCart = () => { try { localStorage.setItem('freshy_cart', JSON.stringify(cart)); } catch {} };
  const byId = (id) => S.products.find((p) => p.id === +id);

  /* ---------- أدوات واجهة ---------- */
  let toastT;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2200);
  }
  const img = (id, alt, w = 400) => (id ? `<img src="/api/img/${id}" alt="${esc(alt)}" loading="lazy" decoding="async">` : LEAF);

  /* ---------- الهيرو ---------- */
  function renderHero() {
    const s = S.settings, el = $('#hero');
    if (s.hero_image_id) {
      el.innerHTML = `<img class="hero-img" src="/api/img/${esc(s.hero_image_id)}" alt="${esc(s.hero_title || 'عروض فريشي')}" fetchpriority="high">` +
        (s.hero_title || s.hero_subtitle ? `<div class="hero-text">${s.hero_title ? `<h1>${esc(s.hero_title)}</h1>` : ''}${s.hero_subtitle ? `<p>${esc(s.hero_subtitle)}</p>` : ''}</div>` : '');
    } else {
      el.innerHTML = `<div class="hero-brand"><img src="/logo.svg" alt="" width="170" height="140"><div><h1>${esc(s.hero_title || 'طازة لباب بيتك')}</h1><p>${esc(s.hero_subtitle || 'خضروات وفواكه طازجة كل يوم')}</p></div></div>`;
    }
    if (s.announcement) { const a = $('#announce'); a.textContent = s.announcement; a.hidden = false; }
    document.title = `${s.store_name || 'فريشي'} | ${s.tagline || 'خضروات وفواكه طازجة'}`;
    $('#footTag').textContent = s.tagline || '';
    const info = [];
    if (s.phone) info.push(`<a href="tel:${esc(s.phone)}">📞 ${esc(s.phone)}</a>`);
    if (s.address) info.push(`<span>📍 ${esc(s.address)}</span>`);
    $('#footInfo').innerHTML = info.join('');
  }

  /* ---------- الأقسام ---------- */
  function renderCats() {
    const offCount = S.products.filter((p) => p.discount).length;
    const tiles = [{ k: 'all', name: 'الكل', ic: I.all }];
    S.categories.forEach((c) => tiles.push({ k: String(c.id), name: c.name, image: c.image_id }));
    if (offCount) tiles.push({ k: 'offers', name: 'العروض', ic: I.tag, off: true, n: offCount });
    $('#cats').innerHTML = tiles.map((t) => `<button class="cat${t.off ? ' off' : ''}" role="tab" data-cat="${t.k}" aria-selected="${filter === t.k}">
      ${t.n ? `<span class="pill">${nf.format(t.n)} عرض</span>` : ''}
      <div class="ph">${t.image ? img(t.image, t.name) : t.ic || LEAF}</div><b>${esc(t.name)}</b></button>`).join('');
  }

  /* ---------- المنتجات ---------- */
  function card(p) {
    const step = stepOf(p.unit), q = draft[p.id] || step, price = priceOf(p);
    return `<article class="card" data-id="${p.id}">
      ${p.discount ? `<span class="badge">خصم ${nf.format(p.discount)}٪</span>` : ''}
      <div class="ph">${img(p.image_id, p.name)}</div>
      <div class="bd">
        <h3>${esc(p.name)}</h3>
        ${p.description ? `<p class="desc">${esc(p.description)}</p>` : ''}
        <div class="price"><b>${money(price)}</b>${p.discount ? `<s>${money(p.price)}</s>` : ''}<small>/ ${UNIT[p.unit]}</small></div>
        <div class="buy">
          <div class="step"><button data-act="inc" aria-label="زيادة الكمية">+</button><span class="q">${nf.format(q)} ${UNIT[p.unit]}</span><button data-act="dec" aria-label="تقليل الكمية">−</button></div>
          <button class="add" data-act="add">${I.plus} أضف للسلة</button>
        </div></div></article>`;
  }
  function renderGrid() {
    let list = S.products;
    const t = term.trim();
    if (filter === 'offers') list = list.filter((p) => p.discount);
    else if (filter !== 'all') list = list.filter((p) => String(p.category_id) === filter);
    if (t) list = list.filter((p) => (p.name + ' ' + p.description).includes(t));
    const cat = S.categories.find((c) => String(c.id) === filter);
    $('#shopTitle').textContent = t ? `نتائج البحث عن "${t}"` : filter === 'all' ? 'كل المنتجات' : filter === 'offers' ? 'العروض' : cat ? cat.name : '';
    $('#count').textContent = list.length ? `${nf.format(list.length)} منتج` : '';
    $('#grid').innerHTML = list.length ? list.map(card).join('') :
      `<div class="empty">لا توجد منتجات مطابقة.${filter !== 'all' || t ? '<br><button data-reset>عرض كل المنتجات</button>' : ''}</div>`;
  }
  function renderOffers() {
    const list = S.products.filter((p) => p.discount).sort((a, b) => b.discount - a.discount);
    $('#offersSec').hidden = !list.length;
    $('#offGrid').innerHTML = list.map(card).join('');
  }
  const renderAll = () => { renderHero(); renderCats(); renderGrid(); renderOffers(); renderCart(); };

  /* ---------- السلة ---------- */
  function cartLines() {
    const lines = [];
    for (const [id, qty] of Object.entries(cart)) {
      const p = byId(id);
      if (!p) { delete cart[id]; continue; }
      lines.push({ p, qty, price: priceOf(p), line: Math.round(priceOf(p) * qty * 100) / 100 });
    }
    return lines;
  }
  function totals(lines) {
    const s = S.settings, sub = Math.round(lines.reduce((a, l) => a + l.line, 0) * 100) / 100;
    const free = Number(s.free_delivery_over) || 0;
    const fee = lines.length && !(free > 0 && sub >= free) ? Number(s.delivery_fee) || 0 : 0;
    return { sub, fee, total: sub + fee, min: Number(s.min_order) || 0, free };
  }
  function renderCart() {
    const lines = cartLines(); saveCart();
    const n = lines.length;
    for (const id of ['#cartCount', '#cartCount2']) { const b = $(id); b.textContent = nf.format(n); b.hidden = !n; }
    const body = $('#cartBody'), foot = $('#cartFoot');
    if (!n) {
      body.innerHTML = '<div class="empty" style="padding:60px 10px">سلتك فارغة.<br>اختر من المنتجات وأضفها هنا.</div>';
      foot.innerHTML = '<button class="btn" data-close>تصفح المنتجات</button>';
      return;
    }
    body.innerHTML = lines.map(({ p, qty, line }) => `<div class="line" data-id="${p.id}">
      <div class="ph">${img(p.image_id, p.name)}</div>
      <div><h4>${esc(p.name)}</h4><div class="sub">${money(priceOf(p))} / ${UNIT[p.unit]}</div>
        <div class="step"><button data-act="cinc" aria-label="زيادة">+</button><span>${nf.format(qty)} ${UNIT[p.unit]}</span><button data-act="cdec" aria-label="تقليل">−</button></div></div>
      <div><button class="rm" data-act="crm" aria-label="حذف ${esc(p.name)}">${I.trash}</button><div class="tot">${money(line)}</div></div></div>`).join('');
    const t = totals(lines);
    const short = t.min && t.sub < t.min;
    foot.innerHTML = `${short ? `<div class="note">الحد الأدنى للطلب ${money(t.min)} — ناقص ${money(t.min - t.sub)}</div>` : ''}
      ${!short && t.free && t.fee ? `<div class="note">أضف ${money(t.free - t.sub)} لتحصل على توصيل مجاني</div>` : ''}
      <div class="sum"><div><span>المجموع</span><span>${money(t.sub)}</span></div>
      <div><span>التوصيل</span><span>${t.fee ? money(t.fee) : 'مجاني'}</span></div>
      <div class="grand"><span>الإجمالي</span><span>${money(t.total)}</span></div></div>
      <button class="btn" data-act="checkout" ${short ? 'disabled' : ''}>إتمام الطلب</button>`;
  }

  function openDrawer() { $('#scrim').hidden = false; const d = $('#drawer'); d.classList.add('open'); d.setAttribute('aria-hidden', 'false'); }
  function closeAll() {
    $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true');
    $('#modal').hidden = true; $('#scrim').hidden = true;
  }

  /* ---------- إتمام الطلب ---------- */
  const saved = () => { try { return JSON.parse(localStorage.getItem('freshy_cust') || '{}'); } catch { return {}; } };
  const latin = (s) => s.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  function openCheckout() {
    const lines = cartLines(); if (!lines.length) return;
    const t = totals(lines), sv = saved();
    $('#mT').textContent = 'إتمام الطلب';
    $('#modalBody').innerHTML = `<form id="ck" novalidate>
      <div class="fld"><label for="cn">الاسم</label><input id="cn" name="name" autocomplete="name" required value="${esc(sv.name || '')}"></div>
      <div class="fld"><label for="cp">رقم الهاتف</label><input id="cp" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="01xxxxxxxxx" required value="${esc(sv.phone || '')}"></div>
      <div class="fld"><label for="ca">العنوان بالتفصيل</label><textarea id="ca" name="address" autocomplete="street-address" placeholder="المنطقة، الشارع، رقم العمارة والدور" required>${esc(sv.address || '')}</textarea></div>
      <div class="fld location-picker"><label>حدد موقع التوصيل على الخريطة <span class="muted">(مطلوب)</span></label><div class="map-actions"><button class="btn y sm" type="button" id="locateMe">تحديد موقعي الحالي</button><span id="locationStatus" class="help">اضغط على الخريطة لوضع دبوس مكانك</span></div><div id="deliveryMap" role="application" aria-label="خريطة تحديد عنوان التوصيل"><div class="map-center-pin" aria-hidden="true">●</div></div><button class="btn map-confirm" type="button" id="confirmMapCenter">تأكيد عنوان المكان المحدد على الخريطة</button><input type="hidden" id="deliveryLat"><input type="hidden" id="deliveryLng"><div class="selected-location" id="selectedLocation">لم يتم تحديد الموقع بعد</div></div>
      <div class="fld"><label for="cx">ملاحظات التوصيل (اختياري)</label><input id="cx" name="notes" placeholder="مثال: الاتصال قبل الوصول"></div>
      <div class="sum"><div><span>المجموع</span><span>${money(t.sub)}</span></div><div><span>التوصيل</span><span>${t.fee ? money(t.fee) : 'مجاني'}</span></div><div class="grand"><span>الإجمالي</span><span>${money(t.total)}</span></div></div>
      <div class="err" id="ckErr"></div>
      <button class="btn" type="submit">تأكيد الطلب</button></form>`;
    $('#modal').hidden = false; $('#drawer').classList.remove('open');
    setTimeout(() => { $('#cn').focus(); initDeliveryMap(); }, 80);
  }
  let deliveryMap = null, deliveryMarker = null;
  function initDeliveryMap() {
    const el = $('#deliveryMap');
    if (!el || !window.L) { $('#locationStatus').textContent = 'تعذر تحميل الخريطة؛ تأكد من الإنترنت ثم حدّث الصفحة'; return; }
    if (deliveryMap) { deliveryMap.remove(); deliveryMap = null; deliveryMarker = null; }
    deliveryMap = L.map(el, { zoomControl: true }).setView([29.3084, 30.8428], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, attribution: '&copy; OpenStreetMap' }).addTo(deliveryMap);
    let accuracyCircle = null, reverseTimer = null;
    const reverseAddress = async (p) => {
      $('#locationStatus').textContent = 'جاري تحديد اسم الشارع والمنطقة من الخريطة…';
      try {
        const u = new URL('https://nominatim.openstreetmap.org/reverse');
        u.search = new URLSearchParams({ format: 'jsonv2', lat: p.lat, lon: p.lng, zoom: '18', addressdetails: '1' });
        const response = await fetch(u, { headers: { accept: 'application/json' } });
        if (!response.ok) throw new Error('geocode');
        const data = await response.json();
        const label = String(data.display_name || '').split(',').slice(0, 5).join('، ');
        if (label) {
          $('#selectedLocation').textContent = 'العنوان على الخريطة: ' + label;
          $('#locationStatus').textContent = 'تم تحديد العنوان من بيانات الخريطة. راجع الدبوس وتأكد أنه على مدخل منزلك.';
          $('#deliveryMap').dataset.locationLabel = label;
        } else throw new Error('empty');
      } catch {
        $('#locationStatus').textContent = 'تم حفظ الإحداثيات، لكن تعذر جلب اسم الشارع الآن. اكتب العنوان بالتفصيل يدويًا.';
        $('#deliveryMap').dataset.locationLabel = '';
      }
    };
    const putPin = (p, accuracy, geocode = true) => {
      if (deliveryMarker) deliveryMarker.setLatLng(p);
      else {
        deliveryMarker = L.marker(p, { draggable: true, autoPan: true }).addTo(deliveryMap);
        deliveryMarker.on('dragend', () => {
          const pos = deliveryMarker.getLatLng();
          putPin(pos, null, true);
        });
      }
      $('#deliveryLat').value = p.lat.toFixed(7);
      $('#deliveryLng').value = p.lng.toFixed(7);
      $('#deliveryMap').dataset.locationLabel = '';
      $('#selectedLocation').textContent = accuracy
        ? 'تم التقاط موقع GPS بهامش خطأ تقريبي ' + Math.round(accuracy) + ' متر. انتظر عنوان المنطقة وراجع الدبوس.'
        : 'تم اختيار النقطة. جاري معرفة الشارع والمنطقة…';
      if (accuracy && accuracyCircle) { accuracyCircle.setLatLng(p); accuracyCircle.setRadius(accuracy); }
      else if (accuracy) accuracyCircle = L.circle(p, { radius: accuracy, color: '#c62320', fillOpacity: 0.12 }).addTo(deliveryMap);
      if (!accuracy && accuracyCircle) { deliveryMap.removeLayer(accuracyCircle); accuracyCircle = null; }
      if (geocode) {
        clearTimeout(reverseTimer);
        reverseTimer = setTimeout(() => reverseAddress(p), 500);
      }
    };
    const locate = () => {
      if (!navigator.geolocation) { $('#locationStatus').textContent = 'جهازك لا يدعم تحديد الموقع. حدد الدبوس يدويًا على الخريطة.'; return; }
      $('#locationStatus').textContent = 'جاري البحث عن أدق قراءة GPS… اترك الصفحة مفتوحة وفعّل الموقع الدقيق.';
      let watch = null, best = null, done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (watch !== null) navigator.geolocation.clearWatch(watch);
        if (!best) {
          $('#locationStatus').textContent = 'لم تصل قراءة GPS. تأكد من إذن الموقع الدقيق والإنترنت ثم حاول مجددًا، أو اختر النقطة يدويًا.';
          return;
        }
        const p = { lat: best.coords.latitude, lng: best.coords.longitude };
        const accuracy = best.coords.accuracy || 9999;
        if (accuracy > 100) {
          $('#locationStatus').textContent = 'إشارة GPS ضعيفة (هامش الخطأ نحو ' + Math.round(accuracy) + ' متر). لا تعتمد على هذا الموقع؛ جرّب من مكان مفتوح أو اختر مدخل المنزل يدويًا.';
          $('#selectedLocation').textContent = 'لم يتم اعتماد موقع GPS لضعف الدقة.';
          return;
        }
        deliveryMap.setView(p, accuracy <= 25 ? 19 : 18, { animate: true });
        putPin(p, accuracy, true);
        if (accuracy > 50) $('#locationStatus').textContent = 'الدقة متوسطة (' + Math.round(accuracy) + ' متر). انتظر أو اسحب الدبوس بدقة إلى مدخل المنزل.';
      };
      try {
        watch = navigator.geolocation.watchPosition(pos => {
          if (!best || pos.coords.accuracy < best.coords.accuracy) best = pos;
          if (pos.coords.accuracy <= 25) finish();
        }, err => {
          if (best && err.code !== 1) { finish(); return; }
          if (watch !== null) navigator.geolocation.clearWatch(watch);
          done = true;
          $('#locationStatus').textContent = err.code === 1
            ? 'إذن الموقع مرفوض. فعّل الموقع الدقيق للمتصفح من إعدادات الجهاز ثم أعد المحاولة.'
            : 'لم تصل قراءة GPS صالحة. فعّل خدمات الموقع وجرّب من مكان مفتوح أو حدد الدبوس يدويًا.';
        }, { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 });
        setTimeout(finish, 22000);
      } catch {
        $('#locationStatus').textContent = 'تعذر تشغيل GPS. يمكنك تحديد المكان يدويًا على الخريطة.';
      }
    };
    deliveryMap.on('click', e => {
      deliveryMap.setView(e.latlng, Math.max(deliveryMap.getZoom(), 18));
      putPin(e.latlng, null, true);
    });
    $('#confirmMapCenter').onclick = () => {
      if (!deliveryMarker) return toast('حدد موقعك بزر GPS أو اضغط على الخريطة أولاً');
      const p = deliveryMarker.getLatLng();
      putPin(p, null, true);
      toast('جاري تأكيد عنوان النقطة المحددة');
    };
    $('#locateMe').onclick = locate;
    setTimeout(() => deliveryMap.invalidateSize(true), 350);
    setTimeout(() => deliveryMap.invalidateSize(true), 900);
    locate();
  }
  async function submitOrder(e) {
    e.preventDefault();
    const f = e.target, err = $('#ckErr'), btn = f.querySelector('button[type=submit]');
    const locationLabel = $('#deliveryMap')?.dataset.locationLabel || '';
    const typedAddress = f.address.value.trim();
    const c = { name: f.name.value.trim(), phone: latin(f.phone.value.trim()), address: locationLabel ? typedAddress + ' — العنوان المحدد على الخريطة: ' + locationLabel : typedAddress, notes: f.notes.value.trim() };
    if (c.name.length < 2) return (err.textContent = 'اكتب الاسم');
    if (!/^\+?\d{8,15}$/.test(c.phone.replace(/[\s-]/g, ''))) return (err.textContent = 'رقم الهاتف غير صحيح');
    if (c.address.length < 5) return (err.textContent = 'اكتب العنوان بالتفصيل');
    const latitude = Number($('#deliveryLat').value), longitude = Number($('#deliveryLng').value);
    if (!$('#deliveryLat').value || !$('#deliveryLng').value || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return (err.textContent = 'حدد موقع التوصيل على الخريطة أولاً');
    err.textContent = ''; btn.disabled = true; btn.textContent = 'جاري إرسال الطلب...';
    try {
      const res = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...c, latitude, longitude, items: Object.entries(cart).map(([id, qty]) => ({ id: +id, qty })) }) });
      const o = await res.json();
      if (!res.ok) { if (res.status === 409) load(); throw new Error(o.error || 'تعذر إرسال الطلب'); }
      try { localStorage.setItem('freshy_cust', JSON.stringify({ name: c.name, phone: c.phone, address: c.address })); } catch {}
      cart = {}; renderCart();
      showDone(o);
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; btn.textContent = 'تأكيد الطلب'; }
  }
  function showDone(o) {
    $('#mT').textContent = 'تم استلام طلبك';
    $('#modalBody').innerHTML = `<div class="pad center"><div class="ok-ic">${I.check}</div>
      <h3 class="h3">رقم طلبك #${nf.format(o.order_no)}</h3>
      <p>تم تسجيل طلبك بنجاح، وسيتم مراجعته وتجهيزه للتوصيل.</p>
      <p class="muted">الإجمالي: ${money(o.total)}</p>
      <button class="btn ghost" data-close>متابعة التسوق</button></div>`;
  }

  /* ---------- الأحداث ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button,a,[data-cat]'); if (!t) { return; }
    if (t.dataset.cat) { filter = t.dataset.cat; term = ''; $('#q').value = ''; renderCats(); renderGrid(); $('#shop').scrollIntoView({ behavior: 'smooth' }); return; }
    if (t.hasAttribute('data-reset')) { filter = 'all'; term = ''; $('#q').value = ''; renderCats(); renderGrid(); return; }
    if (t.hasAttribute('data-close')) return closeAll();
    if (t.id === 'cartBtn') return openDrawer();
    if (t.dataset.go) {
      const g = t.dataset.go;
      if (g === 'cart') openDrawer();
      else if (g === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
      else if (g === 'cats') $('#catsT').scrollIntoView({ behavior: 'smooth' });
      else if (g === 'offers') { if (!$('#offersSec').hidden) $('#offersSec').scrollIntoView({ behavior: 'smooth' }); else toast('لا توجد عروض حالياً'); }
      return;
    }
    const act = t.dataset.act; if (!act) return;
    const host = t.closest('[data-id]'); const id = host && +host.dataset.id; const p = id && byId(id);
    if (act === 'checkout') return openCheckout();
    if (!p) return;
    const step = stepOf(p.unit);
    if (act === 'inc' || act === 'dec') {
      const cur = draft[id] || step, n = Math.min(100, Math.max(step, cur + (act === 'inc' ? step : -step)));
      draft[id] = n;
      document.querySelectorAll(`.card[data-id="${id}"] .q`).forEach((el) => (el.textContent = `${nf.format(n)} ${UNIT[p.unit]}`));
    } else if (act === 'add') {
      const q = draft[id] || step; cart[id] = Math.min(100, (cart[id] || 0) + q); delete draft[id];
      document.querySelectorAll(`.card[data-id="${id}"] .q`).forEach((el) => (el.textContent = `${nf.format(step)} ${UNIT[p.unit]}`));
      renderCart(); toast(`تمت إضافة ${p.name} إلى السلة`);
    } else if (act === 'cinc' || act === 'cdec') {
      const n = (cart[id] || 0) + (act === 'cinc' ? step : -step);
      if (n < step) delete cart[id]; else cart[id] = Math.min(100, n);
      renderCart();
    } else if (act === 'crm') { delete cart[id]; renderCart(); }
  });
  document.addEventListener('submit', (e) => { if (e.target.id === 'ck') submitOrder(e); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });
  $('#scrim').addEventListener('click', closeAll);
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeAll(); });
  let qt;
  $('#q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { term = e.target.value; if (term) filter = 'all'; renderCats(); renderGrid(); }, 150); });

  /* ---------- تحميل البيانات ---------- */
  async function load() {
    try {
      const r = await fetch('/api/store'); if (!r.ok) throw 0;
      S = await r.json(); renderAll();
    } catch {
      $('#grid').innerHTML = '<div class="empty">تعذر تحميل المنتجات.<br><button onclick="location.reload()">إعادة المحاولة</button></div>';
    }
  }
  $('#grid').innerHTML = '<div class="skel"></div>'.repeat(6);
  renderCart();
  load();
})();
