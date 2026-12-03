'use strict';
/* Aurelia storefront: a small hash-routed single page app (no framework, no build step). */

/* ---------- helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
const fmtDate = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateTime = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const main = $('#main');

const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked: the app still works for this visit */ } },
  del(key) { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};

let session = { token: store.get('aur_token', null), user: store.get('aur_user', null) };
let wishIds = new Set();
let cart = store.get('aur_cart', []); // [{ productId, quantity }]

function toast(message, type = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${type === 'err' ? 'err' : ''}`;
  el.textContent = message;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3800);
}

class ApiError extends Error {
  constructor(status, body) { super(body?.error || 'Something went wrong. Please try again.'); this.status = status; this.fields = body?.fields || {}; }
}

async function api(method, url, body) {
  const res = await fetch(`/api${url}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(session.token ? { Authorization: `Bearer ${session.token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new ApiError(0, { error: 'You appear to be offline. Check your connection and try again.' }); });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && session.token) { signOut(false); }
    throw new ApiError(res.status, data);
  }
  return data;
}

/* ---------- session, cart, wishlist ---------- */
function setSession(token, user) {
  session = { token, user };
  store.set('aur_token', token); store.set('aur_user', user);
  renderHeader();
}
function signOut(redirect = true) {
  session = { token: null, user: null };
  store.del('aur_token'); store.del('aur_user');
  wishIds = new Set();
  renderHeader();
  if (redirect) { toast('You have been signed out.'); location.hash = '#/'; }
}
async function loadWishlist() {
  if (!session.token) { wishIds = new Set(); return; }
  try { wishIds = new Set((await api('GET', '/wishlist')).items.map((p) => p.id)); } catch { /* ignore */ }
}
const saveCart = () => { store.set('aur_cart', cart); renderHeader(); };
const cartCount = () => cart.reduce((n, l) => n + l.quantity, 0);

function addToCart(product, quantity = 1) {
  const line = cart.find((l) => l.productId === product.id);
  const have = line ? line.quantity : 0;
  const cap = Math.min(10, product.stock);
  if (have + quantity > cap) { toast(cap === 0 ? 'This item is out of stock.' : `You can add up to ${cap} of this item.`, 'err'); return false; }
  if (line) line.quantity += quantity; else cart.push({ productId: product.id, quantity });
  saveCart();
  toast(`${product.name} added to your cart.`);
  return true;
}

async function toggleWish(productId, btn) {
  if (!session.token) { toast('Sign in to save items to your wishlist.'); sessionStorage.setItem('aur_after', location.hash); location.hash = '#/login'; return; }
  const on = wishIds.has(productId);
  try {
    await api(on ? 'DELETE' : 'POST', `/wishlist/${productId}`);
    on ? wishIds.delete(productId) : wishIds.add(productId);
    $$(`[data-wish="${productId}"]`).forEach((b) => { b.setAttribute('aria-pressed', String(!on)); });
    toast(on ? 'Removed from your wishlist.' : 'Saved to your wishlist.');
    if (btn && location.hash.startsWith('#/wishlist') && on) route();
  } catch (e) { toast(e.message, 'err'); }
}

function renderHeader() {
  const n = cartCount();
  const badge = $('#cartCount');
  badge.textContent = n; badge.hidden = n === 0;
  const a = $('#accountLink');
  a.setAttribute('aria-label', session.user ? `Account of ${session.user.name}` : 'Sign in');
  a.title = session.user ? session.user.name : 'Sign in';
}

/* ---------- shared view pieces ---------- */
const heartSvg = '<svg viewBox="0 0 24 24" width="20" height="20" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/></svg>';
const img = (url, alt, extra = '') => `<img src="${esc(url)}" alt="${esc(alt)}" loading="lazy" ${extra}>`;

function productCard(p) {
  const [a, b] = p.images;
  const tag = p.stock === 0 ? '<span class="tag dark">Sold out</span>' : p.discountPct ? `<span class="tag">${p.discountPct}% off</span>` : p.stock <= 3 ? `<span class="tag">Only ${p.stock} left</span>` : '';
  const spec = [p.purity, p.weightGrams ? `${p.weightGrams} g` : ''].filter(Boolean).join(', ');
  return `<article class="card">
    <a class="ph" href="#/product/${esc(p.slug)}" tabindex="-1" aria-hidden="true">${a ? img(a.url, '') : ''}${b ? img(b.url, '') : ''}</a>
    ${tag}
    <button class="heart" data-wish="${p.id}" aria-pressed="${wishIds.has(p.id)}" aria-label="Wishlist: ${esc(p.name)}">${heartSvg}</button>
    <a class="name" href="#/product/${esc(p.slug)}">${esc(p.name)}</a>
    <span class="meta">${esc(p.category.name)}${spec ? ' | ' + esc(spec) : ''}</span>
    <span class="price">${inr(p.price)}${p.originalPrice > p.price ? `<s>${inr(p.originalPrice)}</s><span class="off">${p.discountPct}% off</span>` : ''}</span>
  </article>`;
}

function setTitle(t) { document.title = t ? `${t} | Aurelia Jewellers` : 'Aurelia Jewellers | Gold, silver and diamond jewellery'; }
function loading() { main.innerHTML = '<div class="wrap section"><div class="grid">' + '<div class="skeleton"></div>'.repeat(4) + '</div></div>'; }
function errorView(e, retry = true) {
  main.innerHTML = `<div class="wrap"><div class="empty"><h2>${e.status === 404 ? 'We could not find that' : 'Something went wrong'}</h2><p>${esc(e.message)}</p>
    ${retry && e.status !== 404 ? '<button class="btn" id="retry">Try again</button> ' : ''}<a class="btn ghost" href="#/shop">Browse jewellery</a></div></div>`;
  $('#retry')?.addEventListener('click', () => route());
}
function requireLogin() {
  if (session.token) return true;
  sessionStorage.setItem('aur_after', location.hash);
  location.hash = '#/login';
  return false;
}
function setFieldErrors(form, fields = {}) {
  $$('.field', form).forEach((f) => { f.classList.remove('bad'); $('.err', f)?.remove(); });
  let first = null;
  for (const [name, msg] of Object.entries(fields)) {
    const input = form.elements[name]; if (!input) continue;
    const wrap = input.closest('.field'); wrap.classList.add('bad');
    input.setAttribute('aria-invalid', 'true');
    const p = document.createElement('div'); p.className = 'err'; p.textContent = msg; wrap.append(p);
    first = first || input;
  }
  first?.focus();
  return !!first;
}
const field = (label, name, { type = 'text', value = '', ...attrs } = {}) =>
  `<div class="field"><label for="f_${name}">${label}</label><input id="f_${name}" name="${name}" type="${type}" value="${esc(value)}" ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}></div>`;

/* ---------- pages ---------- */
async function homePage() {
  setTitle('');
  loading();
  const [cats, feat, fresh] = await Promise.all([
    api('GET', '/categories'), api('GET', '/products?featured=true&limit=8'), api('GET', '/products?sort=newest&limit=4'),
  ]);
  const copy = { gold: 'Temple, bridal and everyday 22K', silver: 'Anklets, jhumkas and bangles in 925', diamond: 'Certified stones in 18K white and rose gold' };
  main.innerHTML = `
    <div class="hero-wrap">
      <div class="hero-intro"><h1>Jewellery for the moments you keep</h1></div>
      <div class="hero">${cats.categories.map((c) => `
        <a class="seg" href="#/shop/${c.slug}">
          <img src="/images/categories/${c.slug}.svg" alt="" fetchpriority="high">
          <div class="txt"><h2>${esc(c.name)}</h2><p>${esc(copy[c.slug] || c.description)}</p><span class="go">Shop ${c.productCount} pieces</span></div>
        </a>`).join('')}
      </div>
    </div>
    <div class="promise">
      <div><strong>BIS hallmarked</strong>Every gold piece carries the hallmark</div>
      <div><strong>IGI certified diamonds</strong>Certificate in every box</div>
      <div><strong>Insured delivery</strong>Free above ₹25,000</div>
      <div><strong>30-day returns</strong>Free resizing on rings</div>
    </div>
    <section class="section"><div class="wrap">
      <div class="section-head"><h2>Our favourites</h2><a href="#/shop">View all jewellery</a></div>
      <div class="grid">${feat.items.map(productCard).join('')}</div>
    </div></section>
    <section class="section band"><div class="wrap">
      <div class="section-head"><h2>New this season</h2><a href="#/shop?sort=newest">See what is new</a></div>
      <div class="grid">${fresh.items.map(productCard).join('')}</div>
    </div></section>`;
}

const SORT_LABELS = { featured: 'Featured', newest: 'Newest', price_asc: 'Price: low to high', price_desc: 'Price: high to low', name_asc: 'Name: A to Z' };

async function shopPage(cat, params) {
  const catData = cat ? (await api('GET', '/categories')).categories.find((c) => c.slug === cat) : null;
  if (cat && !catData) throw new ApiError(404, { error: 'That category does not exist.' });
  const q = {
    q: params.get('q') || '', sort: params.get('sort') || 'featured', page: params.get('page') || '1',
    min: params.get('min') || '', max: params.get('max') || '', purity: params.get('purity') || '', inStock: params.get('inStock') || '',
  };
  const qs = new URLSearchParams({ limit: '12', sort: q.sort, page: q.page });
  if (cat) qs.set('category', cat);
  for (const k of ['q', 'min', 'max', 'purity', 'inStock']) if (q[k]) qs.set(k, q[k]);
  const data = await api('GET', `/products?${qs}`);
  const { items, meta, facets } = data;
  const title = catData ? catData.name : q.q ? `Results for "${q.q}"` : 'All jewellery';
  setTitle(title);

  const base = cat ? `#/shop/${cat}` : '#/shop';
  const link = (over) => {
    const next = { ...q, page: '1', ...over };
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v && !(k === 'sort' && v === 'featured') && !(k === 'page' && v === '1')) s.set(k, v);
    return `${base}${s.toString() ? '?' + s : ''}`;
  };
  const picked = q.purity ? q.purity.split(',') : [];
  const chips = [
    q.q && ['Search: ' + q.q, link({ q: '' })],
    (q.min || q.max) && [`Price ${q.min ? inr(q.min) : '₹0'} to ${q.max ? inr(q.max) : 'any'}`, link({ min: '', max: '' })],
    ...picked.map((p) => [p, link({ purity: picked.filter((x) => x !== p).join(',') })]),
    q.inStock && ['In stock only', link({ inStock: '' })],
  ].filter(Boolean);

  main.innerHTML = `<div class="wrap">
    <div class="page-head">
      <div class="crumbs"><a href="#/">Home</a> / ${catData ? `<a href="#/shop">Shop</a> / ${esc(catData.name)}` : 'Shop'}</div>
      <h1>${esc(title)}</h1>${catData ? `<p>${esc(catData.description)}</p>` : ''}
    </div>
    <div class="listing">
      <form class="filters" id="filters" aria-label="Filters">
        <div><h3>Price</h3><div class="range"><input class="input" name="min" type="number" min="0" inputmode="numeric" placeholder="Min" value="${esc(q.min)}" aria-label="Minimum price"><span>to</span><input class="input" name="max" type="number" min="0" inputmode="numeric" placeholder="Max" value="${esc(q.max)}" aria-label="Maximum price"></div>
          <p class="hint" style="margin-top:6px">${meta.maxPrice ? `Items from ${inr(meta.minPrice)} to ${inr(meta.maxPrice)}` : ''}</p></div>
        ${facets.purities.length ? `<div><h3>Purity</h3>${facets.purities.map((p) => `<label class="chk"><input type="checkbox" name="purity" value="${esc(p)}" ${picked.includes(p) ? 'checked' : ''}>${esc(p)}</label>`).join('')}</div>` : ''}
        <div><label class="chk"><input type="checkbox" name="inStock" value="true" ${q.inStock ? 'checked' : ''}>In stock only</label></div>
        <button class="btn" type="submit">Apply filters</button>
      </form>
      <div>
        <div class="toolbar">
          <div style="display:flex;gap:10px;align-items:center">
            <button class="btn ghost sm filter-toggle" id="filterToggle" aria-expanded="false" type="button">Filters</button>
            <span class="hint" aria-live="polite">${meta.total} ${meta.total === 1 ? 'piece' : 'pieces'}</span>
          </div>
          <label>Sort by <select id="sort">${Object.entries(SORT_LABELS).map(([k, v]) => `<option value="${k}" ${q.sort === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        </div>
        ${chips.length ? `<div class="chips">${chips.map(([t, h]) => `<a class="chip" href="${h}">${esc(t)} <b aria-label="Remove">x</b></a>`).join('')}</div>` : ''}
        ${items.length ? `<div class="grid">${items.map(productCard).join('')}</div>` : `<div class="empty"><h3>No jewellery matches those filters</h3><p>Try a wider price range or remove a filter.</p><a class="btn ghost" href="${base}">Clear all filters</a></div>`}
        ${meta.pages > 1 ? `<nav class="pager" aria-label="Pages">
          <button ${meta.page === 1 ? 'disabled' : ''} data-go="${link({ page: String(meta.page - 1) })}">Previous</button>
          ${Array.from({ length: meta.pages }, (_, i) => `<button data-go="${link({ page: String(i + 1) })}" ${i + 1 === meta.page ? 'aria-current="page"' : ''}>${i + 1}</button>`).join('')}
          <button ${meta.page === meta.pages ? 'disabled' : ''} data-go="${link({ page: String(meta.page + 1) })}">Next</button></nav>` : ''}
      </div>
    </div></div>`;

  $('#sort').addEventListener('change', (e) => { location.hash = link({ sort: e.target.value }); });
  $('#filterToggle').addEventListener('click', (e) => { const open = $('#filters').classList.toggle('open'); e.target.setAttribute('aria-expanded', open); });
  $('#filters').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const min = f.min.value, max = f.max.value;
    if (min && max && Number(min) > Number(max)) { toast('The minimum price is higher than the maximum.', 'err'); return; }
    location.hash = link({ min, max, purity: $$('[name=purity]:checked', e.target).map((c) => c.value).join(','), inStock: f.inStock.checked ? 'true' : '' });
  });
  $$('.pager button').forEach((b) => b.addEventListener('click', () => { location.hash = b.dataset.go; window.scrollTo({ top: 0 }); }));
}

async function productPage(slug) {
  loading();
  const { product: p, related } = await api('GET', `/products/${encodeURIComponent(slug)}`);
  setTitle(p.name);
  const stock = p.stock === 0 ? '<div class="stock out">Out of stock</div>' : p.stock <= 3 ? `<div class="stock low">Only ${p.stock} left</div>` : '<div class="stock in">In stock</div>';
  const rows = [
    ['Category', p.category.name], ['Metal', p.metal], ['Purity', p.purity], ['Weight', p.weightGrams ? `${p.weightGrams} g` : ''],
    ['Stones', p.gemDetails], ['Product code', p.sku],
  ].filter(([, v]) => v);
  main.innerHTML = `<div class="wrap">
    <div class="crumbs" style="padding-top:22px"><a href="#/">Home</a> / <a href="#/shop/${p.category.slug}">${esc(p.category.name)}</a> / ${esc(p.name)}</div>
    <div class="pdp">
      <div class="gallery">
        <div class="thumbs">${p.images.map((im, i) => `<button type="button" data-img="${esc(im.url)}" aria-label="View image ${i + 1}" aria-current="${i === 0}">${img(im.url, '')}</button>`).join('')}</div>
        <div class="stage">${p.images[0] ? `<img id="stage" src="${esc(p.images[0].url)}" alt="${esc(p.name)}">` : ''}</div>
      </div>
      <div>
        <h1>${esc(p.name)}</h1>
        <div class="big">${inr(p.price)}${p.originalPrice > p.price ? `<s>${inr(p.originalPrice)}</s> <span class="off" style="font-size:15px;color:var(--ok);font-weight:500">${p.discountPct}% off</span>` : ''}</div>
        <div class="note">Inclusive of GST and making charges.</div>
        <p>${esc(p.description)}</p>
        ${stock}
        <div class="buy">
          ${p.stock ? `<div class="qty"><button type="button" id="dec" aria-label="Decrease quantity">-</button><input id="qty" type="number" value="1" min="1" max="${Math.min(10, p.stock)}" aria-label="Quantity"><button type="button" id="inc" aria-label="Increase quantity">+</button></div>` : ''}
          <button class="btn gold" id="add" style="flex:1" ${p.stock ? '' : 'disabled'}>${p.stock ? 'Add to cart' : 'Sold out'}</button>
          <button class="btn ghost" data-wish="${p.id}" aria-pressed="${wishIds.has(p.id)}" id="wishBtn"><span class="w-on">Save to wishlist</span></button>
        </div>
        <table class="specs"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>
        <div class="assure"><span>Free insured delivery above ₹25,000. Otherwise ₹499.</span><span>30-day returns. Free resizing on rings.</span><span>Hallmark and invoice supplied with every piece.</span></div>
      </div>
    </div>
    ${related.length ? `<section class="section" style="padding-top:20px"><div class="section-head"><h2>You may also like</h2></div><div class="grid">${related.map(productCard).join('')}</div></section>` : ''}
  </div>`;

  $$('.thumbs button').forEach((b) => b.addEventListener('click', () => {
    $('#stage').src = b.dataset.img;
    $$('.thumbs button').forEach((x) => x.setAttribute('aria-current', String(x === b)));
  }));
  const qty = $('#qty');
  if (qty) {
    const clamp = () => { qty.value = Math.max(1, Math.min(Number(qty.max), Math.floor(Number(qty.value)) || 1)); };
    $('#dec').addEventListener('click', () => { qty.value = Number(qty.value) - 1; clamp(); });
    $('#inc').addEventListener('click', () => { qty.value = Number(qty.value) + 1; clamp(); });
    qty.addEventListener('change', clamp);
  }
  $('#add').addEventListener('click', () => addToCart(p, qty ? Number(qty.value) : 1));
  const wb = $('#wishBtn');
  const label = () => { wb.firstElementChild.textContent = wb.getAttribute('aria-pressed') === 'true' ? 'Saved to wishlist' : 'Save to wishlist'; };
  label();
  new MutationObserver(label).observe(wb, { attributes: true, attributeFilter: ['aria-pressed'] });
}

/* cart: prices and stock always come fresh from the server */
async function cartLines() {
  if (!cart.length) return [];
  const { items } = await api('GET', `/products/by-ids?ids=${cart.map((l) => l.productId).join(',')}`);
  const byId = new Map(items.map((p) => [p.id, p]));
  const before = cart.length;
  cart = cart.filter((l) => byId.has(l.productId));
  cart.forEach((l) => { l.quantity = Math.max(1, Math.min(l.quantity, 10, byId.get(l.productId).stock || 1)); });
  if (cart.length !== before) toast('Some items in your cart are no longer available and were removed.', 'err');
  saveCart();
  return cart.map((l) => ({ ...l, product: byId.get(l.productId) }));
}

let rules = { fee: 499, freeAbove: 25000, codLimit: 50000 };
async function loadRules() { try { rules = await api('GET', '/orders/rules'); } catch { /* use defaults */ } }
const feeFor = (subtotal) => (subtotal >= rules.freeAbove ? 0 : rules.fee);

function summaryHtml(lines, extra = '') {
  const subtotal = lines.reduce((s, l) => s + l.product.price * l.quantity, 0);
  const fee = feeFor(subtotal);
  return { subtotal, fee, total: subtotal + fee, html: `<div class="sum">
    <div><span>Subtotal</span><span>${inr(subtotal)}</span></div>
    <div><span>Shipping</span><span>${fee ? inr(fee) : 'Free'}</span></div>
    ${!fee ? '' : `<p class="hint" style="margin:0">Add ${inr(rules.freeAbove - subtotal)} more for free delivery.</p>`}
    <div class="grand"><span>Total</span><span>${inr(subtotal + fee)}</span></div>${extra}</div>` };
}

async function cartPage() {
  setTitle('Your cart');
  loading();
  await loadRules();
  const lines = await cartLines();
  if (!lines.length) {
    main.innerHTML = `<div class="wrap"><div class="empty"><h2>Your cart is empty</h2><p>Browse our three collections and add something you love.</p>
      <a class="btn" href="#/shop/gold">Gold</a> <a class="btn" href="#/shop/silver">Silver</a> <a class="btn" href="#/shop/diamond">Diamond</a></div></div>`;
    return;
  }
  const s = summaryHtml(lines, '<a class="btn gold block" href="#/checkout" style="margin-top:8px">Proceed to checkout</a>');
  main.innerHTML = `<div class="wrap"><div class="page-head"><h1>Your cart</h1></div><div class="two">
    <div class="panel">${lines.map((l) => { const p = l.product; return `<div class="line">
      <a href="#/product/${esc(p.slug)}">${p.images[0] ? img(p.images[0].url, p.name) : ''}</a>
      <div><a class="nm" href="#/product/${esc(p.slug)}">${esc(p.name)}</a><div class="sub">${esc([p.purity, p.weightGrams ? p.weightGrams + ' g' : ''].filter(Boolean).join(', '))} | ${inr(p.price)} each</div>
        <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap"><div class="qty"><button type="button" data-dec="${p.id}" aria-label="Decrease quantity of ${esc(p.name)}">-</button><input readonly value="${l.quantity}" aria-label="Quantity"><button type="button" data-inc="${p.id}" aria-label="Increase quantity of ${esc(p.name)}">+</button></div>
        <button class="link" data-rm="${p.id}">Remove</button></div>
        ${p.stock <= 3 ? `<div class="hint" style="color:var(--rani);margin-top:6px">Only ${p.stock} left</div>` : ''}</div>
      <div class="tot">${inr(p.price * l.quantity)}</div></div>`; }).join('')}</div>
    <aside class="panel sticky"><h2>Order summary</h2>${s.html}</aside></div></div>`;

  const change = (id, delta) => {
    const line = cart.find((l) => l.productId === id); const p = lines.find((l) => l.productId === id).product;
    const next = line.quantity + delta;
    if (next < 1) return;
    if (next > Math.min(10, p.stock)) { toast(`You can order up to ${Math.min(10, p.stock)} of this item.`, 'err'); return; }
    line.quantity = next; saveCart(); cartPage();
  };
  $$('[data-dec]').forEach((b) => b.addEventListener('click', () => change(Number(b.dataset.dec), -1)));
  $$('[data-inc]').forEach((b) => b.addEventListener('click', () => change(Number(b.dataset.inc), 1)));
  $$('[data-rm]').forEach((b) => b.addEventListener('click', () => { cart = cart.filter((l) => l.productId !== Number(b.dataset.rm)); saveCart(); toast('Item removed.'); cartPage(); }));
}

async function checkoutPage() {
  if (!requireLogin()) return;
  setTitle('Checkout');
  loading();
  await loadRules();
  const lines = await cartLines();
  if (!lines.length) { location.hash = '#/cart'; return; }
  const last = store.get('aur_ship', {});
  const u = session.user;
  const s = summaryHtml(lines);
  const states = ['Andhra Pradesh', 'Delhi', 'Gujarat', 'Karnataka', 'Kerala', 'Maharashtra', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'West Bengal'];
  main.innerHTML = `<div class="wrap"><div class="page-head"><h1>Checkout</h1></div>
    <form id="co" class="two" novalidate>
      <div>
        <div class="panel" style="margin-bottom:22px"><h2>Delivery address</h2><div id="formError"></div>
          ${field('Full name', 'name', { value: last.name || u.name, autocomplete: 'name', required: '' })}
          <div class="row2">${field('Mobile number', 'phone', { type: 'tel', value: last.phone || u.phone, autocomplete: 'tel', inputmode: 'numeric', maxlength: 13, placeholder: '10-digit number' })}
          ${field('Pincode', 'pincode', { value: last.pincode, autocomplete: 'postal-code', inputmode: 'numeric', maxlength: 6 })}</div>
          ${field('Address', 'address', { value: last.address, autocomplete: 'street-address', placeholder: 'House number, street, area' })}
          <div class="row2">${field('City', 'city', { value: last.city, autocomplete: 'address-level2' })}
          <div class="field"><label for="f_state">State</label><select id="f_state" name="state" autocomplete="address-level1"><option value="">Select state</option>${states.map((x) => `<option ${last.state === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
          <div class="field"><label for="f_notes">Order notes (optional)</label><textarea id="f_notes" name="notes" maxlength="300" placeholder="Gift message, preferred delivery time"></textarea></div>
        </div>
        <div class="panel"><h2>Payment</h2>
          <label class="opt"><input type="radio" name="paymentMethod" value="online" checked><span><strong>Pay online (test mode)</strong><small>Card or UPI. No real money moves in this demo.</small></span></label>
          <label class="opt ${s.total > rules.codLimit ? 'off' : ''}"><input type="radio" name="paymentMethod" value="cod" ${s.total > rules.codLimit ? 'disabled' : ''}><span><strong>Cash on delivery</strong><small>${s.total > rules.codLimit ? `Available up to ${inr(rules.codLimit)}` : 'Pay when your order arrives'}</small></span></label>
        </div>
      </div>
      <aside class="panel sticky"><h2>Your order</h2>
        ${lines.map((l) => `<div class="mini">${l.product.images[0] ? img(l.product.images[0].url, '') : '<span></span>'}<span>${esc(l.product.name)}<br><span class="hint">Qty ${l.quantity}</span></span><span>${inr(l.product.price * l.quantity)}</span></div>`).join('')}
        <hr style="border:0;border-top:1px solid var(--line);margin:14px 0">${s.html}
        <button class="btn gold block" id="place" type="submit" style="margin-top:14px">Place order</button>
      </aside></form></div>`;

  const form = $('#co');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    setFieldErrors(form, {}); $('#formError').innerHTML = '';
    const v = Object.fromEntries(new FormData(form));
    const shipping = { name: v.name, phone: v.phone, address: v.address, city: v.city, state: v.state, pincode: v.pincode };
    // quick client-side checks; the server validates again
    const f = {};
    if (!shipping.name?.trim()) f.name = 'Full name is required.';
    if (!/^[6-9]\d{9}$/.test(String(shipping.phone || '').replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, ''))) f.phone = 'Enter a valid 10-digit mobile number.';
    if (!/^[1-9]\d{5}$/.test(shipping.pincode || '')) f.pincode = 'Enter a valid 6-digit pincode.';
    if ((shipping.address || '').trim().length < 8) f.address = 'Enter your full address (at least 8 characters).';
    if (!shipping.city?.trim()) f.city = 'City is required.';
    if (!shipping.state) f.state = 'Choose your state.';
    if (setFieldErrors(form, f)) return;

    const btn = $('#place'); btn.disabled = true; btn.textContent = 'Placing order...';
    try {
      const { order } = await api('POST', '/orders', { items: cart.map((l) => ({ productId: l.productId, quantity: l.quantity })), shipping, paymentMethod: v.paymentMethod, notes: v.notes });
      store.set('aur_ship', shipping);
      cart = []; saveCart();
      location.hash = order.status === 'Pending Payment' ? `#/pay/${order.id}` : `#/order/${order.id}?new=1`;
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Place order';
      if (err.fields && Object.keys(err.fields).length) setFieldErrors(form, err.fields);
      $('#formError').innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div>`;
      $('#formError').scrollIntoView({ block: 'center' });
    }
  });
}

/* payment: built-in test gateway (or Razorpay test mode when configured on the server) */
async function payPage(orderId) {
  if (!requireLogin()) return;
  setTitle('Payment');
  loading();
  const { order } = await api('GET', `/orders/${orderId}`);
  if (order.status !== 'Pending Payment') { location.hash = `#/order/${order.id}`; return; }
  const cfg = await api('GET', '/payments/config');
  let session_;
  try { session_ = await api('POST', '/payments/init', { orderId: order.id }); } catch (e) { return errorView(e); }

  const finish = async (data) => {
    const r = await api('POST', '/payments/verify', { orderId: order.id, gatewayOrderId: data.gatewayOrderId, paymentId: data.paymentId, signature: data.signature });
    location.hash = `#/order/${r.order.id}?new=1`;
  };

  if (cfg.provider === 'razorpay') {
    main.innerHTML = `<div class="pay"><div class="panel"><h2>Pay ${inr(order.total)}</h2><p>Order ${esc(order.orderNumber)}. A secure Razorpay window (test mode) will open.</p><button class="btn gold block" id="rzp">Pay now</button><p style="margin-top:14px"><a href="#/order/${order.id}">Pay later from my orders</a></p></div></div>`;
    const open = async () => {
      if (!window.Razorpay) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load the payment window.')); document.head.append(s); });
      new window.Razorpay({
        key: session_.keyId, amount: session_.amount, currency: 'INR', name: 'Aurelia Jewellers', order_id: session_.gatewayOrderId, prefill: session_.prefill,
        handler: (r) => finish({ gatewayOrderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }).catch((e) => toast(e.message, 'err')),
        modal: { ondismiss: () => api('POST', '/payments/failed', { orderId: order.id, gatewayOrderId: session_.gatewayOrderId, reason: 'Closed by customer' }).catch(() => {}) },
      }).open();
    };
    $('#rzp').addEventListener('click', () => open().catch((e) => toast(e.message, 'err')));
    return;
  }

  const t = cfg.testInfo;
  main.innerHTML = `<div class="pay"><div class="panel">
    <h2>Pay ${inr(order.total)}</h2>
    <p class="hint">Order ${esc(order.orderNumber)} | Aurelia Jewellers</p>
    <div class="testbar"><strong>Test mode.</strong> No real money is charged.<br>
      Card <code>4111 1111 1111 1111</code>, any future expiry, any CVV. UPI <code>success@upi</code>.
      <details style="margin-top:6px"><summary>More test cases</summary><ul style="margin:6px 0 0;padding-left:18px">${t.cards.map((c) => `<li><code>${c.number}</code>: ${esc(c.result)}</li>`).join('')}${t.upi.map((u) => `<li><code>${u.id}</code>: ${esc(u.result)}</li>`).join('')}</ul></details></div>
    <div id="payErr"></div>
    <div class="tabs" role="tablist"><button role="tab" id="tabCard" aria-selected="true" type="button">Card</button><button role="tab" id="tabUpi" aria-selected="false" type="button">UPI</button></div>
    <form id="payForm" novalidate>
      <div id="cardBox">
        ${field('Card number', 'number', { inputmode: 'numeric', autocomplete: 'cc-number', placeholder: '1234 5678 9012 3456', maxlength: 23, value: '4111 1111 1111 1111' })}
        <div class="row2">${field('Expiry (MM/YY)', 'expiry', { autocomplete: 'cc-exp', placeholder: 'MM/YY', maxlength: 5, value: '12/34' })}${field('CVV', 'cvv', { inputmode: 'numeric', autocomplete: 'cc-csc', maxlength: 4, placeholder: '123', value: '123' })}</div>
      </div>
      <div id="upiBox" hidden>${field('UPI ID', 'upi', { placeholder: 'success@upi', autocomplete: 'off' })}</div>
      <button class="btn gold block" id="payBtn" type="submit">Pay ${inr(order.total)}</button>
    </form>
    <div class="secure">Payment is verified on our server with a signed receipt.</div>
    <p style="text-align:center;margin:14px 0 0"><a href="#/order/${order.id}">Pay later from my orders</a></p></div></div>`;

  let method = 'card';
  const tab = (m) => {
    method = m;
    $('#tabCard').setAttribute('aria-selected', String(m === 'card')); $('#tabUpi').setAttribute('aria-selected', String(m === 'upi'));
    $('#cardBox').hidden = m !== 'card'; $('#upiBox').hidden = m !== 'upi';
  };
  $('#tabCard').addEventListener('click', () => tab('card'));
  $('#tabUpi').addEventListener('click', () => tab('upi'));
  const num = $('#f_number');
  num.addEventListener('input', () => { num.value = num.value.replace(/\D/g, '').slice(0, 19).replace(/(.{4})/g, '$1 ').trim(); });
  const exp = $('#f_expiry');
  exp.addEventListener('input', () => { let d = exp.value.replace(/\D/g, '').slice(0, 4); if (d.length > 2) d = d.slice(0, 2) + '/' + d.slice(2); exp.value = d; });

  $('#payForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target; setFieldErrors(form, {}); $('#payErr').innerHTML = '';
    const btn = $('#payBtn'); btn.disabled = true; btn.textContent = 'Processing payment...';
    try {
      const charge = await api('POST', '/mock-gateway/charge', {
        gatewayOrderId: session_.gatewayOrderId, method,
        card: { number: form.number.value, expiry: form.expiry.value, cvv: form.cvv.value }, upi: form.upi.value,
      });
      await finish(charge);
    } catch (err) {
      btn.disabled = false; btn.textContent = `Pay ${inr(order.total)}`;
      $('#payErr').innerHTML = `<div class="alert" role="alert">${esc(err.message)} You have not been charged. Try again or use a different method.</div>`;
    }
  });
}

const STEPS = ['Placed', 'Processing', 'Shipped', 'Delivered'];

function orderDetail(o) {
  const idx = STEPS.indexOf(o.status);
  const track = o.status === 'Cancelled' ? '' : o.status === 'Pending Payment' ? '' : `<ol class="track" style="padding:0">${STEPS.map((s, i) => `<li class="${i <= idx ? 'done' : ''}">${s}</li>`).join('')}</ol>`;
  const sh = o.shipping;
  return `${track}
    <div class="two" style="padding-bottom:0">
      <div>
        <div class="panel" style="margin-bottom:22px"><h3>Items</h3>${o.items.map((i) => `<div class="mini">${i.image ? img(i.image, '') : '<span></span>'}<span>${esc(i.name)}<br><span class="hint">Qty ${i.quantity} | ${inr(i.price)} each</span></span><strong>${inr(i.price * i.quantity)}</strong></div>`).join('')}</div>
        <div class="panel"><h3>Order updates</h3><ul class="timeline">${[...o.history].reverse().map((h) => `<li><strong>${esc(h.status)}</strong>${h.note ? ' | ' + esc(h.note) : ''}<small>${fmtDateTime(h.createdAt)}</small></li>`).join('')}</ul>
          ${o.trackingNumber ? `<p style="margin:14px 0 0"><strong>Tracking number:</strong> ${esc(o.trackingNumber)}</p>` : ''}</div>
      </div>
      <aside class="panel"><h3>Summary</h3><div class="sum"><div><span>Subtotal</span><span>${inr(o.subtotal)}</span></div><div><span>Shipping</span><span>${o.shippingFee ? inr(o.shippingFee) : 'Free'}</span></div><div class="grand"><span>Total</span><span>${inr(o.total)}</span></div></div>
        <p style="margin:16px 0 4px"><strong>Payment</strong></p><p style="margin:0">${o.paymentMethod === 'cod' ? 'Cash on delivery' : o.payment?.method === 'upi' ? 'UPI (test)' : o.payment?.last4 ? 'Card ending ' + esc(o.payment.last4) + ' (test)' : 'Online (test mode)'} <span class="pill ${esc(o.paymentStatus)}">${esc(o.paymentStatus)}</span></p>
        <p style="margin:16px 0 4px"><strong>Delivering to</strong></p><p style="margin:0">${esc(sh.name)}<br>${esc(sh.address)}<br>${esc(sh.city)}, ${esc(sh.state)} ${esc(sh.pincode)}<br>${esc(sh.phone)}</p></aside>
    </div>`;
}

async function orderPage(id, params) {
  if (!requireLogin()) return;
  loading();
  const { order: o } = await api('GET', `/orders/${id}`);
  setTitle(`Order ${o.orderNumber}`);
  const fresh = params.get('new') === '1' && ['Placed'].includes(o.status);
  const canCancel = ['Pending Payment', 'Placed'].includes(o.status);
  main.innerHTML = `<div class="wrap" style="padding-bottom:70px">
    ${fresh ? `<div class="done-hero"><div class="tick"><svg viewBox="0 0 24 24" width="30" height="30"><path d="M5 12.5l4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      <h1>Thank you, ${esc(session.user.name.split(' ')[0])}</h1><p>Your order <strong>${esc(o.orderNumber)}</strong> is confirmed. We will update you as it moves.</p></div>`
      : `<div class="page-head"><div class="crumbs"><a href="#/orders">Your orders</a> / ${esc(o.orderNumber)}</div><h1>Order ${esc(o.orderNumber)}</h1></div>`}
    <p style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:0 0 20px">Placed ${fmtDate(o.createdAt)} <span class="pill ${esc(o.status.replace(' ', '-'))}">${esc(o.status)}</span></p>
    ${o.status === 'Pending Payment' ? `<div class="alert info">This order is waiting for payment. Stock is held for you. <a class="btn gold sm" href="#/pay/${o.id}" style="margin-left:8px">Pay ${inr(o.total)}</a></div>` : ''}
    ${orderDetail(o)}
    <p style="margin-top:22px;display:flex;gap:12px;flex-wrap:wrap">${canCancel ? '<button class="btn ghost sm" id="cancel">Cancel order</button>' : ''}<a class="btn ghost sm" href="#/shop">Continue shopping</a></p></div>`;
  $('#cancel')?.addEventListener('click', async () => {
    if (!confirm('Cancel this order? Items will go back into stock.')) return;
    try { await api('POST', `/orders/${o.id}/cancel`); toast('Order cancelled.'); route(); } catch (e) { toast(e.message, 'err'); }
  });
}

async function ordersPage() {
  if (!requireLogin()) return;
  setTitle('Your orders');
  loading();
  const { orders } = await api('GET', '/orders');
  main.innerHTML = `<div class="wrap" style="padding-bottom:70px"><div class="page-head"><h1>Your orders</h1></div>
    ${orders.length ? orders.map((o) => `<div class="panel order"><div class="top">
      <div>Order<b>${esc(o.orderNumber)}</b></div><div>Placed<b>${fmtDate(o.createdAt)}</b></div><div>Total<b>${inr(o.total)}</b></div>
      <div>Status<b><span class="pill ${esc(o.status.replace(' ', '-'))}">${esc(o.status)}</span></b></div><div><a class="btn sm ghost" href="#/order/${o.id}">View details</a></div></div>
      <div class="body">${o.items.map((i) => `<div class="mini">${i.image ? img(i.image, '') : '<span></span>'}<span>${esc(i.name)}</span><span>Qty ${i.quantity}</span></div>`).join('')}</div></div>`).join('')
      : '<div class="empty"><h2>No orders yet</h2><p>When you place an order it will show up here.</p><a class="btn" href="#/shop">Start shopping</a></div>'}</div>`;
}

async function wishlistPage() {
  if (!requireLogin()) return;
  setTitle('Wishlist');
  loading();
  const { items } = await api('GET', '/wishlist');
  wishIds = new Set(items.map((p) => p.id));
  main.innerHTML = `<div class="wrap" style="padding-bottom:70px"><div class="page-head"><h1>Your wishlist</h1></div>
    ${items.length ? `<div class="grid">${items.map((p) => `<div>${productCard(p)}<button class="btn ghost sm block" data-move="${p.id}" style="margin-top:10px" ${p.stock ? '' : 'disabled'}>${p.stock ? 'Add to cart' : 'Sold out'}</button></div>`).join('')}</div>`
      : '<div class="empty"><h2>Nothing saved yet</h2><p>Tap the heart on any piece to keep it here.</p><a class="btn" href="#/shop">Browse jewellery</a></div>'}</div>`;
  $$('[data-move]').forEach((b) => b.addEventListener('click', () => addToCart(items.find((p) => p.id === Number(b.dataset.move)))));
}

function authPage(mode) {
  if (session.token) { location.hash = '#/account'; return; }
  const reg = mode === 'register';
  setTitle(reg ? 'Create account' : 'Sign in');
  main.innerHTML = `<div class="wrap"><div class="auth panel" style="padding:32px"><h1>${reg ? 'Create your account' : 'Welcome back'}</h1>
    <p>${reg ? 'Save your wishlist and track your orders.' : 'Sign in to check out and see your orders.'}</p>
    <div id="formError"></div>
    <form id="authForm" novalidate>
      ${reg ? field('Full name', 'name', { autocomplete: 'name' }) : ''}
      ${field('Email', 'email', { type: 'email', autocomplete: 'email' })}
      ${reg ? field('Mobile number (optional)', 'phone', { type: 'tel', autocomplete: 'tel', inputmode: 'numeric' }) : ''}
      ${field('Password', 'password', { type: 'password', autocomplete: reg ? 'new-password' : 'current-password' })}
      ${reg ? '<p class="hint" style="margin-top:-8px">At least 8 characters, with a letter and a number.</p>' : ''}
      <button class="btn gold block" type="submit">${reg ? 'Create account' : 'Sign in'}</button>
    </form>
    <p style="margin:18px 0 0">${reg ? 'Already registered? <a href="#/login">Sign in</a>' : 'New here? <a href="#/register">Create an account</a>'}</p>
    ${reg ? '' : `<div class="demo"><strong>Test login</strong><br>Customer: customer@aurelia.test / Customer@123<br><button class="btn sm ghost" id="fill" type="button">Fill test login</button></div>`}
  </div></div>`;
  $('#fill')?.addEventListener('click', () => { const f = $('#authForm'); f.email.value = 'customer@aurelia.test'; f.password.value = 'Customer@123'; });
  const form = $('#authForm');
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); $('#formError').innerHTML = '';
    const v = Object.fromEntries(new FormData(form));
    const f = {};
    if (reg && (v.name || '').trim().length < 2) f.name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email || '')) f.email = 'Enter a valid email address.';
    if (reg && v.phone && !/^[6-9]\d{9}$/.test(v.phone.replace(/[\s-]/g, '').replace(/^(\+91|91|0)(?=\d{10}$)/, ''))) f.phone = 'Enter a valid 10-digit mobile number.';
    if (!v.password) f.password = 'Enter your password.';
    else if (reg && !/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/.test(v.password)) f.password = 'Use at least 8 characters with a letter and a number.';
    if (setFieldErrors(form, f)) return;
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const data = await api('POST', reg ? '/auth/register' : '/auth/login', reg ? v : { email: v.email, password: v.password });
      setSession(data.token, data.user);
      if (data.user.role === 'admin') toast('Signed in. The admin dashboard is at /admin/.');
      await loadWishlist();
      toast(`Welcome${reg ? '' : ' back'}, ${data.user.name.split(' ')[0]}!`);
      const after = sessionStorage.getItem('aur_after'); sessionStorage.removeItem('aur_after');
      location.hash = after && after !== '#/login' && after !== '#/register' ? after : '#/';
    } catch (err) {
      btn.disabled = false;
      if (err.fields && setFieldErrors(form, err.fields)) return;
      $('#formError').innerHTML = `<div class="alert" role="alert">${esc(err.message)}</div>`;
    }
  });
}

function accountPage() {
  if (!requireLogin()) return;
  setTitle('Your account');
  const u = session.user;
  main.innerHTML = `<div class="wrap" style="padding-bottom:70px"><div class="page-head"><h1>Hello, ${esc(u.name.split(' ')[0])}</h1><p>${esc(u.email)}</p></div>
    <div class="two"><div class="panel"><h2>Profile</h2><div id="formError"></div>
      <form id="profile" novalidate>${field('Full name', 'name', { value: u.name, autocomplete: 'name' })}${field('Mobile number', 'phone', { type: 'tel', value: u.phone, inputmode: 'numeric' })}<button class="btn" type="submit">Save changes</button></form>
      <h2 style="margin-top:32px">Change password</h2><div id="pwError"></div>
      <form id="pw" novalidate>${field('Current password', 'currentPassword', { type: 'password', autocomplete: 'current-password' })}${field('New password', 'newPassword', { type: 'password', autocomplete: 'new-password' })}<button class="btn" type="submit">Update password</button></form></div>
      <aside class="panel"><h2>Quick links</h2><p><a href="#/orders">Order history</a></p><p><a href="#/wishlist">Wishlist</a></p>${u.role === 'admin' ? '<p><a href="/admin/">Admin dashboard</a></p>' : ''}<button class="btn ghost block" id="out">Sign out</button></aside></div></div>`;
  $('#out').addEventListener('click', () => signOut());
  $('#profile').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; setFieldErrors(f, {});
    try { const { user } = await api('PUT', '/auth/profile', { name: f.name.value, phone: f.phone.value }); setSession(session.token, user); toast('Profile saved.'); }
    catch (err) { if (!setFieldErrors(f, err.fields)) $('#formError').innerHTML = `<div class="alert">${esc(err.message)}</div>`; }
  });
  $('#pw').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; setFieldErrors(f, {}); $('#pwError').innerHTML = '';
    try { await api('PUT', '/auth/password', { currentPassword: f.currentPassword.value, newPassword: f.newPassword.value }); f.reset(); toast('Password updated.'); }
    catch (err) { if (!setFieldErrors(f, err.fields)) $('#pwError').innerHTML = `<div class="alert">${esc(err.message)}</div>`; }
  });
}

/* ---------- router ---------- */
let routeToken = 0;
async function route() {
  const token = ++routeToken;
  const raw = location.hash.replace(/^#/, '') || '/';
  const [pathPart, query = ''] = raw.split('?');
  const params = new URLSearchParams(query);
  const seg = pathPart.split('/').filter(Boolean);
  $$('.nav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === (seg[0] === 'shop' ? seg[1] || 'shop' : seg[0] === 'product' ? '' : '')));
  $('#nav').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false'); $('#searchForm').classList.remove('open');
  try {
    switch (seg[0]) {
      case undefined: await homePage(); break;
      case 'shop': await shopPage(seg[1], params); break;
      case 'product': await productPage(seg[1]); break;
      case 'cart': await cartPage(); break;
      case 'checkout': await checkoutPage(); break;
      case 'pay': await payPage(seg[1]); break;
      case 'order': await orderPage(seg[1], params); break;
      case 'orders': await ordersPage(); break;
      case 'wishlist': await wishlistPage(); break;
      case 'login': authPage('login'); break;
      case 'register': authPage('register'); break;
      case 'account': session.token ? accountPage() : authPage('login'); break;
      default: throw new ApiError(404, { error: 'That page does not exist.' });
    }
  } catch (e) {
    if (token === routeToken) errorView(e instanceof ApiError ? e : new ApiError(0, { error: e.message }));
    if (!(e instanceof ApiError)) console.error(e);
  }
  if (token === routeToken && !location.hash.includes('noscroll')) { window.scrollTo({ top: 0 }); main.focus({ preventScroll: true }); }
}

/* ---------- boot ---------- */
document.addEventListener('click', (e) => {
  const heart = e.target.closest('[data-wish]');
  if (heart) { e.preventDefault(); toggleWish(Number(heart.dataset.wish), heart); }
});
$('#menuBtn').addEventListener('click', () => { const open = $('#nav').classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', String(open)); });
$('#searchForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#searchInput').value.trim();
  location.hash = q ? `#/shop?q=${encodeURIComponent(q)}` : '#/shop';
  $('#searchInput').blur();
});
window.addEventListener('hashchange', route);
window.addEventListener('storage', (e) => { if (e.key === 'aur_cart') { cart = store.get('aur_cart', []); renderHeader(); } });

(async function boot() {
  renderHeader();
  if (session.token) {
    try { const { user } = await api('GET', '/auth/me'); setSession(session.token, user); await loadWishlist(); } catch { /* signOut already handled a 401 */ }
  }
  route();
})();
