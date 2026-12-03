'use strict';
/* Aurelia admin dashboard: hash-routed single page app. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
const date = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTime = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const cls = (s) => String(s).replace(/\s+/g, '-');
const app = $('#app');

let token = null; let me = null;
try { token = localStorage.getItem('aur_admin_token'); me = JSON.parse(localStorage.getItem('aur_admin_user') || 'null'); } catch { /* storage blocked */ }

function toast(msg, type) {
  const t = document.createElement('div'); t.className = `toast ${type === 'err' ? 'err' : ''}`; t.textContent = msg;
  $('#toasts').append(t); setTimeout(() => t.remove(), 4000);
}
class ApiError extends Error { constructor(status, body) { super(body?.error || 'Something went wrong. Please try again.'); this.status = status; this.fields = body?.fields || {}; } }

async function api(method, url, body, isForm) {
  const res = await fetch(`/api/admin${url}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  }).catch(() => { throw new ApiError(0, { error: 'Could not reach the server. Check your connection.' }); });
  let data = null; try { data = await res.json(); } catch { /* none */ }
  if (!res.ok) {
    if ((res.status === 401 || res.status === 403) && token && !url.startsWith('/login')) { logout(); }
    throw new ApiError(res.status, data);
  }
  return data;
}
function logout() {
  token = null; me = null;
  try { localStorage.removeItem('aur_admin_token'); localStorage.removeItem('aur_admin_user'); } catch { /* ignore */ }
  location.hash = '#/login'; render();
}

function setErrors(form, fields = {}) {
  $$('.field', form).forEach((f) => { f.classList.remove('bad'); $('.err', f)?.remove(); });
  let first = null;
  for (const [k, msg] of Object.entries(fields)) {
    const el = form.elements[k]; if (!el) continue;
    const w = el.closest('.field'); w.classList.add('bad');
    const p = document.createElement('div'); p.className = 'err'; p.textContent = msg; w.append(p); first = first || el;
  }
  first?.focus(); return !!first;
}
const fld = (label, name, { value = '', type = 'text', full = false, hint = '', tag = 'input', options, ...attrs } = {}) => {
  const a = Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ');
  let control;
  if (tag === 'select') control = `<select id="f_${name}" name="${name}" ${a}>${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  else if (tag === 'textarea') control = `<textarea id="f_${name}" name="${name}" ${a}>${esc(value)}</textarea>`;
  else control = `<input id="f_${name}" name="${name}" type="${type}" value="${esc(value)}" ${a}>`;
  return `<div class="field ${full ? 'full' : ''}"><label for="f_${name}">${label}</label>${control}${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
};

/* ----- dialogs ----- */
function openDialog(title, bodyHtml, footHtml = '') {
  const d = document.createElement('dialog');
  d.innerHTML = `<div class="dhead"><h2>${esc(title)}</h2><button class="x" type="button" aria-label="Close">&times;</button></div><div class="dbody">${bodyHtml}</div>${footHtml ? `<div class="dfoot">${footHtml}</div>` : ''}`;
  document.body.append(d);
  $('.x', d).addEventListener('click', () => d.close());
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

/* ----- login ----- */
function loginView() {
  document.title = 'Sign in | Aurelia Admin';
  app.innerHTML = `<div class="login"><div class="card"><h1>Aurelia</h1><p>Administrator sign in</p><div id="err"></div>
    <form id="lf" novalidate>
      ${fld('Email', 'email', { type: 'email', autocomplete: 'username' })}
      ${fld('Password', 'password', { type: 'password', autocomplete: 'current-password' })}
      <button class="btn" style="width:100%" type="submit">Sign in</button>
    </form>
    <div class="demo"><strong>Test admin login</strong><br>admin@aurelia.test / Admin@123<br><button class="btn ghost sm" id="fill" type="button" style="margin-top:6px">Fill test login</button></div>
    <p style="margin:16px 0 0;font-size:13px"><a href="/">Back to the store</a></p></div></div>`;
  $('#fill').addEventListener('click', () => { const f = $('#lf'); f.email.value = 'admin@aurelia.test'; f.password.value = 'Admin@123'; });
  $('#lf').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; $('#err').innerHTML = ''; setErrors(f, {});
    const errs = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.value.trim())) errs.email = 'Enter a valid email address.';
    if (!f.password.value) errs.password = 'Enter your password.';
    if (setErrors(f, errs)) return;
    const btn = $('button[type=submit]', f); btn.disabled = true;
    try {
      const r = await api('POST', '/login', { email: f.email.value, password: f.password.value });
      token = r.token; me = r.user;
      try { localStorage.setItem('aur_admin_token', token); localStorage.setItem('aur_admin_user', JSON.stringify(me)); } catch { /* ignore */ }
      location.hash = '#/'; render();
    } catch (err) { btn.disabled = false; $('#err').innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div>`; }
  });
}

/* ----- shell ----- */
const NAV = [['', 'Dashboard'], ['products', 'Products'], ['categories', 'Categories'], ['orders', 'Orders'], ['customers', 'Customers'], ['reports', 'Sales report']];
function shell(active, title, actionsHtml, inner) {
  document.title = `${title} | Aurelia Admin`;
  app.innerHTML = `<div class="shell"><aside class="side"><div class="brand">Aurelia</div><div class="brand-sub">Store admin</div>
    <nav aria-label="Admin" style="display:contents">${NAV.map(([h, l]) => `<a href="#/${h}" class="${h === active ? 'on' : ''}" ${h === active ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
    <div class="grow"></div><a href="/" target="_blank" rel="noopener">View store</a>
    <div class="who">${esc(me?.name || 'Admin')}<br>${esc(me?.email || '')}<button class="btn ghost sm" id="out">Sign out</button></div></aside>
    <main class="content"><div class="top"><h1>${esc(title)}</h1><div>${actionsHtml || ''}</div></div><div id="view">${inner || ''}</div></main></div>`;
  $('#out').addEventListener('click', logout);
}
const loadingView = (active, title) => shell(active, title, '', '<div class="empty">Loading...</div>');

/* ----- charts ----- */
function revenueChart(series) {
  const W = 760, H = 240, L = 54, R = 10, T = 14, B = 28;
  const max = Math.max(1, ...series.map((s) => s.revenue));
  const nice = (() => { const p = 10 ** Math.floor(Math.log10(max)); return Math.ceil(max / p) * p; })();
  const bw = (W - L - R) / series.length;
  const short = (v) => (v >= 1e7 ? `${v / 1e7}Cr` : v >= 1e5 ? `${v / 1e5}L` : v >= 1e3 ? `${v / 1e3}k` : v);
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const y = T + (H - T - B) * (1 - i / 4);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" stroke="#e3e4de"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">₹${short(nice * i / 4)}</text>`;
  }
  const bars = series.map((s, i) => {
    const h = (H - T - B) * (s.revenue / nice); const x = L + i * bw + bw * 0.15;
    return `<rect x="${x.toFixed(1)}" y="${(H - B - h).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${Math.max(h, s.revenue ? 1.5 : 0).toFixed(1)}" rx="2" fill="#0f4d47"><title>${date(s.day)}: ${inr(s.revenue)} from ${s.orders} order${s.orders === 1 ? '' : 's'}</title></rect>`;
  }).join('');
  const every = Math.ceil(series.length / 7);
  const labels = series.map((s, i) => (i % every === 0 ? `<text x="${L + i * bw + bw / 2}" y="${H - 8}" text-anchor="middle">${new Date(s.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</text>` : '')).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily revenue bar chart">${g}${bars}${labels}</svg>`;
}
const barRows = (rows, labelKey, valKey, fmt = inr) => {
  const max = Math.max(1, ...rows.map((r) => r[valKey]));
  return rows.length ? rows.map((r) => `<div class="bar"><span>${esc(r[labelKey])}</span><span class="track"><span class="fill" style="width:${(r[valKey] / max) * 100}%"></span></span><span class="val">${fmt(r[valKey])}</span></div>`).join('') : '<p class="hint">No sales in this period.</p>';
};
const kpis = (s) => `<div class="grid kpis">
  <div class="card kpi"><div class="l">Revenue</div><div class="v">${inr(s.revenue)}</div>${s.revenueChangePct == null ? '' : `<div class="d ${s.revenueChangePct >= 0 ? 'up' : 'down'}">${s.revenueChangePct >= 0 ? 'Up' : 'Down'} ${Math.abs(s.revenueChangePct)}% on the previous period</div>`}</div>
  <div class="card kpi"><div class="l">Orders</div><div class="v">${s.orders}</div></div>
  <div class="card kpi"><div class="l">Items sold</div><div class="v">${s.units}</div></div>
  <div class="card kpi"><div class="l">Average order</div><div class="v">${inr(s.averageOrder)}</div></div>
  <div class="card kpi"><div class="l">Customers who ordered</div><div class="v">${s.customers}</div></div></div>`;

/* ----- dashboard ----- */
async function dashboard() {
  loadingView('', 'Dashboard');
  const d = await api('GET', '/dashboard');
  const r = d.report;
  shell('', 'Dashboard', '<a class="btn ghost" href="#/reports">Full sales report</a>', `
    ${kpis(r.summary)}<p class="hint" style="margin:-6px 0 18px">Last 30 days. Cancelled and unpaid orders are not counted as sales.</p>
    <div class="grid cols">
      <div class="card"><h2>Revenue per day</h2>${revenueChart(r.series)}</div>
      <div class="card"><h2>At a glance</h2><dl class="kv"><dt>Orders to process</dt><dd><a href="#/orders?status=Placed"><strong>${d.counts.toProcess}</strong></a></dd><dt>All orders</dt><dd>${d.counts.orders}</dd><dt>Customers</dt><dd>${d.counts.customers}</dd><dt>Live products</dt><dd>${d.counts.products}</dd></dl>
        <h2 style="margin:20px 0 8px">Low stock</h2>${d.lowStock.length ? d.lowStock.map((p) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0"><a href="#/products?q=${encodeURIComponent(p.sku)}">${esc(p.name)}</a><span class="low">${p.stock} left</span></div>`).join('') : '<p class="hint">Everything is well stocked.</p>'}</div>
    </div>
    <div class="card" style="margin-top:18px"><h2>Recent orders</h2><div class="tablewrap" style="border:0">${ordersTable(d.recentOrders)}</div></div>`);
  wireOrderRows();
}

/* ----- products ----- */
const PRODUCT_STATE = { q: '', categoryId: '', status: '', page: 1 };
async function products(params) {
  for (const k of ['q', 'categoryId', 'status']) if (params.has(k)) PRODUCT_STATE[k] = params.get(k);
  if (params.has('q')) PRODUCT_STATE.page = 1;
  loadingView('products', 'Products');
  const qs = new URLSearchParams({ page: PRODUCT_STATE.page, limit: 12 });
  for (const k of ['q', 'categoryId', 'status']) if (PRODUCT_STATE[k]) qs.set(k, PRODUCT_STATE[k]);
  const [{ items, meta }, { categories }] = await Promise.all([api('GET', `/products?${qs}`), api('GET', '/categories')]);
  shell('products', 'Products', '<button class="btn gold" id="addP">Add product</button>', `
    <form class="filters" id="pf"><label class="sr" for="pq">Search</label><input id="pq" type="search" placeholder="Search name, SKU, purity" value="${esc(PRODUCT_STATE.q)}">
      <select id="pc" aria-label="Category"><option value="">All categories</option>${categories.map((c) => `<option value="${c.id}" ${String(c.id) === String(PRODUCT_STATE.categoryId) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <select id="ps" aria-label="Status">${[['', 'All statuses'], ['active', 'Active'], ['archived', 'Archived'], ['low', 'Low stock (3 or fewer)']].map(([v, l]) => `<option value="${v}" ${v === PRODUCT_STATE.status ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="btn ghost" type="submit">Search</button></form>
    <div class="tablewrap"><table><thead><tr><th>Product</th><th>Category</th><th class="num">Price</th><th class="num">Stock</th><th>Status</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
    ${items.length ? items.map((p) => `<tr><td><div class="pname">${p.images[0] ? `<img class="thumb" src="${esc(p.images[0].url)}" alt="">` : '<span class="thumb"></span>'}<div>${esc(p.name)}<small>${esc(p.sku)}${p.purity ? ' | ' + esc(p.purity) : ''}</small></div></div></td>
      <td>${esc(p.category.name)}</td><td class="num">${inr(p.price)}</td><td class="num ${p.stock <= 3 ? 'low' : ''}">${p.stock}</td>
      <td><span class="pill ${p.isActive ? 'Active' : 'Archived'}">${p.isActive ? 'Active' : 'Archived'}</span></td>
      <td><div class="actions"><button class="btn ghost sm" data-edit="${p.id}">Edit</button><button class="btn danger sm" data-del="${p.id}" data-name="${esc(p.name)}">Delete</button></div></td></tr>`).join('')
      : '<tr><td colspan="6" class="empty">No products match your search.</td></tr>'}</tbody></table></div>
    <div class="pager"><span>${meta.total} products | Page ${meta.page} of ${meta.pages}</span><button class="btn ghost sm" id="prev" ${meta.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn ghost sm" id="next" ${meta.page >= meta.pages ? 'disabled' : ''}>Next</button></div>`);
  $('#pf').addEventListener('submit', (e) => { e.preventDefault(); PRODUCT_STATE.q = $('#pq').value.trim(); PRODUCT_STATE.categoryId = $('#pc').value; PRODUCT_STATE.status = $('#ps').value; PRODUCT_STATE.page = 1; products(new URLSearchParams()); });
  $('#pc').addEventListener('change', () => $('#pf').requestSubmit()); $('#ps').addEventListener('change', () => $('#pf').requestSubmit());
  $('#prev').addEventListener('click', () => { PRODUCT_STATE.page--; products(new URLSearchParams()); });
  $('#next').addEventListener('click', () => { PRODUCT_STATE.page++; products(new URLSearchParams()); });
  $('#addP').addEventListener('click', () => productDialog(null, categories));
  $$('[data-edit]').forEach((b) => b.addEventListener('click', async () => { try { productDialog((await api('GET', `/products/${b.dataset.edit}`)).product, categories); } catch (e) { toast(e.message, 'err'); } }));
  $$('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`Delete "${b.dataset.name}"?\n\nIf it appears on past orders it will be archived instead, so order history stays intact.`)) return;
    try { const r = await api('DELETE', `/products/${b.dataset.del}`); toast(r.archived ? 'Product archived (it is on past orders).' : 'Product deleted.'); products(new URLSearchParams()); } catch (e) { toast(e.message, 'err'); }
  }));
}

function productDialog(p, categories) {
  let product = p;
  const d = openDialog(p ? `Edit product` : 'Add product', '', '');
  const body = $('.dbody', d);
  const draw = () => {
    const v = product || { name: '', categoryId: '', sku: '', description: '', price: '', originalPrice: '', metal: '', purity: '', weightGrams: '', gemDetails: '', stock: 1, isFeatured: false, isActive: true, category: { id: '' }, images: [] };
    body.innerHTML = `<div id="ferr"></div><form class="form" id="pform" novalidate>
      ${fld('Name', 'name', { value: v.name, full: true, maxlength: 120 })}
      ${fld('Category', 'categoryId', { tag: 'select', value: v.category.id, options: [['', 'Choose category'], ...categories.map((c) => [c.id, c.name])] })}
      ${fld('SKU', 'sku', { value: v.sku, hint: 'Leave empty to generate one.', maxlength: 40 })}
      ${fld('Selling price (₹)', 'price', { value: v.price, type: 'number', min: 1, step: 1, inputmode: 'numeric' })}
      ${fld('Original price (₹)', 'originalPrice', { value: v.originalPrice ?? '', type: 'number', min: 1, step: 1, hint: 'Optional. Shows a strike-through and discount.' })}
      ${fld('Metal', 'metal', { value: v.metal, placeholder: 'Gold, Silver, White gold' })}
      ${fld('Purity', 'purity', { value: v.purity, placeholder: '22K, 18K, 925' })}
      ${fld('Weight (grams)', 'weightGrams', { value: v.weightGrams ?? '', type: 'number', min: 0, step: '0.01' })}
      ${fld('Stock', 'stock', { value: v.stock, type: 'number', min: 0, step: 1 })}
      ${fld('Stone details', 'gemDetails', { value: v.gemDetails, full: true, placeholder: 'e.g. 0.50 ct round brilliant, VS1, F colour' })}
      ${fld('Description', 'description', { value: v.description, tag: 'textarea', full: true, maxlength: 2000 })}
      <div class="checks"><label><input type="checkbox" name="isFeatured" ${v.isFeatured ? 'checked' : ''}> Featured on homepage</label><label><input type="checkbox" name="isActive" ${v.isActive ? 'checked' : ''}> Visible in store</label></div>
      <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:10px"><button class="btn ghost" type="button" id="cancelP">Close</button><button class="btn" type="submit">${product ? 'Save changes' : 'Create product'}</button></div>
    </form>
    <h3 style="margin:22px 0 6px;font-size:15px">Images</h3>
    ${product ? `<div class="imgs">${product.images.map((im, i) => `<figure><img src="${esc(im.url)}" alt=""><figcaption>${i === 0 ? '<span class="main">Main</span>' : `<button class="btn ghost sm" data-main="${im.id}" type="button">Set main</button>`}<button class="btn danger sm" data-rmimg="${im.id}" type="button">Remove</button></figcaption></figure>`).join('') || '<p class="hint">No images yet.</p>'}</div>
      <div class="upload"><label for="up" style="font-weight:600;font-size:13px">Upload images</label><br><input id="up" type="file" accept="image/jpeg,image/png,image/webp" multiple><div class="hint" style="margin:6px 0">JPG, PNG or WebP, up to 5 MB each, 8 images per product.</div><button class="btn sm" id="upBtn" type="button">Upload</button></div>`
      : '<p class="hint">Create the product first, then you can upload images.</p>'}`;
    wire();
  };
  const wire = () => {
    $('#cancelP').addEventListener('click', () => d.close());
    $('#pform').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; setErrors(f, {}); $('#ferr').innerHTML = '';
      const val = (n) => f.elements[n].value.trim();
      const errs = {};
      if (val('name').length < 2) errs.name = 'Enter a product name.';
      if (!val('categoryId')) errs.categoryId = 'Choose a category.';
      if (!(Number(val('price')) >= 1)) errs.price = 'Enter a price of at least ₹1.';
      if (val('originalPrice') && Number(val('originalPrice')) < Number(val('price'))) errs.originalPrice = 'Original price must be at least the selling price.';
      if (!/^\d+$/.test(val('stock'))) errs.stock = 'Enter the stock as a whole number.';
      if (setErrors(f, errs)) return;
      const body_ = {
        name: val('name'), categoryId: val('categoryId'), sku: val('sku'), description: val('description'), price: val('price'), originalPrice: val('originalPrice'),
        metal: val('metal'), purity: val('purity'), weightGrams: val('weightGrams'), gemDetails: val('gemDetails'), stock: val('stock'),
        isFeatured: f.elements.isFeatured.checked, isActive: f.elements.isActive.checked,
      };
      try {
        const r = await api(product ? 'PUT' : 'POST', product ? `/products/${product.id}` : '/products', body_);
        const wasNew = !product; product = r.product;
        toast(wasNew ? 'Product created. You can now add images.' : 'Changes saved.');
        d.querySelector('h2').textContent = 'Edit product'; draw();
      } catch (err) {
        if (err.fields && setErrors(f, err.fields)) return;
        $('#ferr').innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div>`;
      }
    });
    if (!product) return;
    $('#upBtn').addEventListener('click', async () => {
      const files = $('#up').files;
      if (!files.length) { toast('Choose at least one image first.', 'err'); return; }
      const big = [...files].find((f) => f.size > 5 * 1024 * 1024);
      if (big) { toast(`${big.name} is larger than 5 MB.`, 'err'); return; }
      const fd = new FormData(); [...files].forEach((f) => fd.append('images', f));
      const btn = $('#upBtn'); btn.disabled = true; btn.textContent = 'Uploading...';
      try { product = (await api('POST', `/products/${product.id}/images`, fd, true)).product; toast('Images uploaded.'); draw(); }
      catch (err) { toast(err.message, 'err'); btn.disabled = false; btn.textContent = 'Upload'; }
    });
    $$('[data-main]').forEach((b) => b.addEventListener('click', async () => { try { product = (await api('PUT', `/products/${product.id}/images/${b.dataset.main}/primary`)).product; draw(); } catch (e) { toast(e.message, 'err'); } }));
    $$('[data-rmimg]').forEach((b) => b.addEventListener('click', async () => { if (!confirm('Remove this image?')) return; try { product = (await api('DELETE', `/products/${product.id}/images/${b.dataset.rmimg}`)).product; draw(); } catch (e) { toast(e.message, 'err'); } }));
  };
  d.addEventListener('close', () => { if (location.hash.startsWith('#/products')) products(new URLSearchParams()); });
  draw();
}

/* ----- categories ----- */
async function categories() {
  loadingView('categories', 'Categories');
  const { categories: cats } = await api('GET', '/categories');
  shell('categories', 'Categories', '<button class="btn gold" id="addC">Add category</button>', `
    <p class="hint" style="margin-bottom:14px">The store is built around three main segments. You can add more categories; they appear under "All jewellery".</p>
    <div class="tablewrap"><table><thead><tr><th>Category</th><th>Description</th><th class="num">Products</th><th><span class="sr">Actions</span></th></tr></thead><tbody>
    ${cats.map((c) => `<tr><td><div class="pname">${c.image ? `<img class="thumb" src="${esc(c.image)}" alt="">` : '<span class="thumb"></span>'}<div>${esc(c.name)}<small>/${esc(c.slug)}</small></div></div></td><td>${esc(c.description)}</td><td class="num">${c.productCount}</td>
    <td><div class="actions"><button class="btn ghost sm" data-ec="${c.id}">Edit</button><button class="btn danger sm" data-dc="${c.id}" data-name="${esc(c.name)}">Delete</button></div></td></tr>`).join('')}</tbody></table></div>`);
  const edit = (c) => {
    const d = openDialog(c ? 'Edit category' : 'Add category', `<div id="ferr"></div><form id="cf" novalidate>${fld('Name', 'name', { value: c?.name, maxlength: 60 })}${fld('Description', 'description', { value: c?.description, tag: 'textarea', maxlength: 300 })}
      ${c ? `<div class="upload"><label for="cimg" style="font-weight:600;font-size:13px">Banner image</label><br><input id="cimg" type="file" accept="image/jpeg,image/png,image/webp"><div class="hint" style="margin-top:6px">Replaces the current image when you save.</div></div>` : ''}
      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px"><button class="btn ghost" type="button" id="cc">Cancel</button><button class="btn" type="submit">Save</button></div></form>`);
    $('#cc', d).addEventListener('click', () => d.close());
    $('#cf', d).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target; setErrors(f, {});
      if (f.name.value.trim().length < 2) { setErrors(f, { name: 'Enter a category name.' }); return; }
      try {
        const r = await api(c ? 'PUT' : 'POST', c ? `/categories/${c.id}` : '/categories', { name: f.name.value, description: f.description.value });
        const file = $('#cimg', d)?.files[0];
        if (c && file) { const fd = new FormData(); fd.append('image', file); await api('POST', `/categories/${c.id}/image`, fd, true); }
        toast('Category saved.'); d.close(); categories_();
      } catch (err) { if (!(err.fields && setErrors(f, err.fields))) $('#ferr', d).innerHTML = `<div class="alert">${esc(err.message)}</div>`; }
    });
  };
  const categories_ = categories;
  $('#addC').addEventListener('click', () => edit(null));
  $$('[data-ec]').forEach((b) => b.addEventListener('click', () => edit(cats.find((c) => c.id === Number(b.dataset.ec)))));
  $$('[data-dc]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`Delete the category "${b.dataset.name}"?`)) return;
    try { await api('DELETE', `/categories/${b.dataset.dc}`); toast('Category deleted.'); categories(); } catch (e) { toast(e.message, 'err'); }
  }));
}

/* ----- orders ----- */
const STATUSES = ['Pending Payment', 'Placed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
function ordersTable(rows) {
  if (!rows.length) return '<div class="empty">No orders found.</div>';
  return `<table><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th class="num">Total</th><th>Payment</th><th>Status</th></tr></thead><tbody>
    ${rows.map((o) => `<tr style="cursor:pointer" data-order="${o.id}" tabindex="0" role="link" aria-label="Open order ${esc(o.orderNumber)}"><td><strong>${esc(o.orderNumber)}</strong></td><td>${date(o.createdAt)}</td><td>${esc(o.customer.name)}<br><span class="hint">${esc(o.customer.email)}</span></td>
    <td>${o.items.reduce((n, i) => n + i.quantity, 0)}</td><td class="num">${inr(o.total)}</td><td><span class="pill ${cls(o.paymentStatus)}">${esc(o.paymentStatus)}</span></td><td><span class="pill ${cls(o.status)}">${esc(o.status)}</span></td></tr>`).join('')}</tbody></table>`;
}
function wireOrderRows() {
  $$('[data-order]').forEach((r) => {
    const open = () => orderDialog(Number(r.dataset.order));
    r.addEventListener('click', open); r.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
  });
}
const ORDER_STATE = { status: '', q: '', page: 1 };
async function orders(params) {
  if (params.has('status')) { ORDER_STATE.status = params.get('status'); ORDER_STATE.page = 1; }
  loadingView('orders', 'Orders');
  const qs = new URLSearchParams({ page: ORDER_STATE.page, limit: 12 });
  if (ORDER_STATE.status) qs.set('status', ORDER_STATE.status); if (ORDER_STATE.q) qs.set('q', ORDER_STATE.q);
  const { orders: rows, meta } = await api('GET', `/orders?${qs}`);
  shell('orders', 'Orders', '<button class="btn ghost" id="csv">Export CSV</button>', `
    <form class="filters" id="of"><label class="sr" for="oq">Search</label><input id="oq" type="search" placeholder="Order number, name or email" value="${esc(ORDER_STATE.q)}">
      <select id="os" aria-label="Status"><option value="">All statuses</option>${STATUSES.map((s) => `<option ${s === ORDER_STATE.status ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn ghost" type="submit">Search</button></form>
    <div class="tablewrap">${ordersTable(rows)}</div>
    <div class="pager"><span>${meta.total} orders | Page ${meta.page} of ${meta.pages}</span><button class="btn ghost sm" id="prev" ${meta.page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn ghost sm" id="next" ${meta.page >= meta.pages ? 'disabled' : ''}>Next</button></div>`);
  $('#of').addEventListener('submit', (e) => { e.preventDefault(); ORDER_STATE.q = $('#oq').value.trim(); ORDER_STATE.status = $('#os').value; ORDER_STATE.page = 1; orders(new URLSearchParams()); });
  $('#os').addEventListener('change', () => $('#of').requestSubmit());
  $('#prev').addEventListener('click', () => { ORDER_STATE.page--; orders(new URLSearchParams()); });
  $('#next').addEventListener('click', () => { ORDER_STATE.page++; orders(new URLSearchParams()); });
  $('#csv').addEventListener('click', async () => {
    try {
      const q = new URLSearchParams(); if (ORDER_STATE.status) q.set('status', ORDER_STATE.status); if (ORDER_STATE.q) q.set('q', ORDER_STATE.q);
      const res = await fetch(`/api/admin/orders/export.csv?${q}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('The export failed. Please try again.');
      const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = 'orders.csv'; a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { toast(e.message, 'err'); }
  });
  wireOrderRows();
}

async function orderDialog(id) {
  let data;
  try { data = await api('GET', `/orders/${id}`); } catch (e) { toast(e.message, 'err'); return; }
  const d = openDialog('Order', '');
  const draw = () => {
    const o = data.order; const sh = o.shipping;
    $('h2', d).textContent = `Order ${o.orderNumber}`;
    $('.dbody', d).innerHTML = `<div class="grid cols2">
      <div><h3 style="font-size:15px;margin-bottom:8px">Customer</h3><dl class="kv"><dt>Name</dt><dd>${esc(o.customer.name)}</dd><dt>Email</dt><dd>${esc(o.customer.email)}</dd><dt>Phone</dt><dd>${esc(o.customer.phone || sh.phone)}</dd></dl>
        <h3 style="font-size:15px;margin:18px 0 8px">Ship to</h3><p style="margin:0">${esc(sh.name)}<br>${esc(sh.address)}<br>${esc(sh.city)}, ${esc(sh.state)} ${esc(sh.pincode)}<br>${esc(sh.phone)}</p>${o.notes ? `<p class="hint" style="margin-top:8px">Note: ${esc(o.notes)}</p>` : ''}</div>
      <div><h3 style="font-size:15px;margin-bottom:8px">Payment</h3><dl class="kv"><dt>Method</dt><dd>${o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Online (test mode)'}</dd><dt>Status</dt><dd><span class="pill ${cls(o.paymentStatus)}">${esc(o.paymentStatus)}</span></dd>${o.payment ? `<dt>Gateway</dt><dd>${esc(o.payment.provider)} ${o.payment.last4 ? '| card ' + esc(o.payment.last4) : o.payment.method ? '| ' + esc(o.payment.method) : ''}</dd>` : ''}<dt>Placed</dt><dd>${dateTime(o.createdAt)}</dd><dt>Status</dt><dd><span class="pill ${cls(o.status)}">${esc(o.status)}</span></dd></dl></div></div>
      <div class="tablewrap" style="margin:18px 0"><table><thead><tr><th>Item</th><th class="num">Price</th><th class="num">Qty</th><th class="num">Total</th></tr></thead><tbody>
      ${o.items.map((i) => `<tr><td><div class="pname">${i.image ? `<img class="thumb" src="${esc(i.image)}" alt="">` : ''}<div>${esc(i.name)}<small>${esc(i.sku)}</small></div></div></td><td class="num">${inr(i.price)}</td><td class="num">${i.quantity}</td><td class="num">${inr(i.price * i.quantity)}</td></tr>`).join('')}
      <tr><td colspan="3" class="num">Shipping</td><td class="num">${o.shippingFee ? inr(o.shippingFee) : 'Free'}</td></tr><tr><td colspan="3" class="num"><strong>Total</strong></td><td class="num"><strong>${inr(o.total)}</strong></td></tr></tbody></table></div>
      <div class="grid cols2"><div><h3 style="font-size:15px;margin-bottom:8px">Update status</h3><div id="serr"></div>
        ${data.allowedStatuses.length ? `<form id="sf" novalidate>${fld('New status', 'status', { tag: 'select', options: data.allowedStatuses.map((s) => [s, s]) })}
          <div id="trk">${fld('Tracking number', 'trackingNumber', { value: o.trackingNumber, hint: 'Shown to the customer when shipped.', maxlength: 60 })}</div>${fld('Note (optional)', 'note', { maxlength: 200 })}<button class="btn" type="submit">Update status</button></form>`
        : `<p class="hint">This order is ${esc(o.status.toLowerCase())}, so its status can't be changed any more.</p>`}</div>
        <div><h3 style="font-size:15px;margin-bottom:8px">History</h3><ul class="tl">${[...o.history].reverse().map((h) => `<li><strong>${esc(h.status)}</strong>${h.note ? ' | ' + esc(h.note) : ''}<small>${dateTime(h.createdAt)}</small></li>`).join('')}</ul>${o.trackingNumber ? `<p style="margin-top:10px"><strong>Tracking:</strong> ${esc(o.trackingNumber)}</p>` : ''}</div></div>`;
    const sf = $('#sf', d);
    if (sf) {
      const sync = () => { $('#trk', d).hidden = sf.status.value !== 'Shipped'; }; sync(); sf.status.addEventListener('change', sync);
      sf.addEventListener('submit', async (e) => {
        e.preventDefault(); $('#serr', d).innerHTML = '';
        const status = sf.status.value;
        if (status === 'Cancelled' && !confirm('Cancel this order? Stock will be returned' + (data.order.paymentStatus === 'Paid' ? ' and a refund will be flagged.' : '.'))) return;
        if (status === 'Shipped' && !sf.trackingNumber.value.trim()) { setErrors(sf, { trackingNumber: 'Add a tracking number before marking as shipped.' }); return; }
        try {
          data = await api('PUT', `/orders/${id}/status`, { status, note: sf.note.value, trackingNumber: sf.trackingNumber.value.trim() || undefined });
          toast(`Order marked as ${status.toLowerCase()}.`); draw();
        } catch (err) { $('#serr', d).innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div>`; }
      });
    }
  };
  d.addEventListener('close', () => { if (location.hash.startsWith('#/orders') || location.hash === '#/' || location.hash === '') route(); });
  draw();
}

/* ----- customers ----- */
async function customers(params) {
  const q = params.get('q') || ''; const page = Number(params.get('page') || 1);
  loadingView('customers', 'Customers');
  const { customers: rows, meta } = await api('GET', `/customers?${new URLSearchParams({ q, page, limit: 12 })}`);
  shell('customers', 'Customers', '', `
    <form class="filters" id="cf"><label class="sr" for="cq">Search</label><input id="cq" type="search" placeholder="Name or email" value="${esc(q)}"><button class="btn ghost" type="submit">Search</button></form>
    <div class="tablewrap"><table><thead><tr><th>Customer</th><th>Phone</th><th>Joined</th><th class="num">Orders</th><th class="num">Total spent</th><th>Last order</th><th><span class="sr">Details</span></th></tr></thead><tbody>
    ${rows.length ? rows.map((c) => `<tr><td>${esc(c.name)}<br><span class="hint">${esc(c.email)}</span></td><td>${esc(c.phone) || '-'}</td><td>${date(c.createdAt)}</td><td class="num">${c.orderCount}</td><td class="num">${inr(c.totalSpent)}</td><td>${c.lastOrderAt ? date(c.lastOrderAt) : '-'}</td><td><button class="btn ghost sm" data-c="${c.id}">View</button></td></tr>`).join('') : '<tr><td colspan="7" class="empty">No customers found.</td></tr>'}</tbody></table></div>
    <div class="pager"><span>${meta.total} customers | Page ${meta.page} of ${meta.pages}</span><button class="btn ghost sm" id="prev" ${page <= 1 ? 'disabled' : ''}>Previous</button><button class="btn ghost sm" id="next" ${page >= meta.pages ? 'disabled' : ''}>Next</button></div>`);
  $('#cf').addEventListener('submit', (e) => { e.preventDefault(); location.hash = `#/customers?q=${encodeURIComponent($('#cq').value.trim())}`; });
  $('#prev').addEventListener('click', () => { location.hash = `#/customers?q=${encodeURIComponent(q)}&page=${page - 1}`; });
  $('#next').addEventListener('click', () => { location.hash = `#/customers?q=${encodeURIComponent(q)}&page=${page + 1}`; });
  $$('[data-c]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const r = await api('GET', `/customers/${b.dataset.c}`);
      const d = openDialog(r.customer.name, `<dl class="kv"><dt>Email</dt><dd>${esc(r.customer.email)}</dd><dt>Phone</dt><dd>${esc(r.customer.phone) || '-'}</dd><dt>Joined</dt><dd>${date(r.customer.createdAt)}</dd><dt>Total spent</dt><dd><strong>${inr(r.customer.totalSpent)}</strong></dd></dl>
        <h3 style="font-size:15px;margin:20px 0 8px">Orders (${r.orders.length})</h3>${r.orders.length ? `<div class="tablewrap"><table><thead><tr><th>Order</th><th>Date</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>${r.orders.map((o) => `<tr><td>${esc(o.orderNumber)}</td><td>${date(o.createdAt)}</td><td class="num">${inr(o.total)}</td><td><span class="pill ${cls(o.status)}">${esc(o.status)}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">No orders yet.</p>'}`);
      void d;
    } catch (e) { toast(e.message, 'err'); }
  }));
}

/* ----- sales report ----- */
async function reports(params) {
  const days = [7, 30, 90].includes(Number(params.get('days'))) ? Number(params.get('days')) : 30;
  loadingView('reports', 'Sales report');
  const r = await api('GET', `/reports/sales?days=${days}`);
  shell('reports', 'Sales report', `<div class="seg" role="group" aria-label="Period">${[7, 30, 90].map((n) => `<button aria-pressed="${n === days}" data-d="${n}">${n} days</button>`).join('')}</div>`, `
    ${kpis(r.summary)}
    <div class="card" style="margin-bottom:18px"><h2>Revenue per day, last ${days} days</h2>${revenueChart(r.series)}</div>
    <div class="grid cols2"><div class="card"><h2>Revenue by category</h2>${barRows(r.byCategory, 'name', 'revenue')}</div>
      <div class="card"><h2>Best sellers</h2>${barRows(r.topProducts, 'name', 'revenue')}</div></div>
    <div class="card" style="margin-top:18px"><h2>Orders by status</h2>${barRows(r.byStatus, 'status', 'n', (v) => v)}</div>`);
  $$('[data-d]').forEach((b) => b.addEventListener('click', () => { location.hash = `#/reports?days=${b.dataset.d}`; }));
}

/* ----- router ----- */
async function route() {
  if (!token) { if (location.hash !== '#/login') history.replaceState(null, '', '#/login'); return loginView(); }
  if (location.hash === '#/login') history.replaceState(null, '', '#/');
  const [path, query = ''] = (location.hash.replace(/^#\/?/, '') || '').split('?');
  const params = new URLSearchParams(query);
  try {
    switch (path) {
      case '': return await dashboard();
      case 'products': return await products(params);
      case 'categories': return await categories();
      case 'orders': return await orders(params);
      case 'customers': return await customers(params);
      case 'reports': return await reports(params);
      default: location.hash = '#/';
    }
  } catch (e) {
    if (!token) return;
    shell('', 'Something went wrong', '', `<div class="card"><div class="alert" role="alert">${esc(e.message)}</div><button class="btn" id="retry">Try again</button></div>`);
    $('#retry').addEventListener('click', route);
  }
}
window.addEventListener('hashchange', route);
route();
