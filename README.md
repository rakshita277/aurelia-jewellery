# Aurelia Jewellers: e-commerce web application

A full-stack online jewellery store for **Gold ornaments**, **Silver ornaments** and **Diamond jewellery**, with a customer storefront, an admin dashboard, a REST API, a SQLite database and a test-mode payment gateway.

- **Backend:** Node.js 18+ and Express, SQLite (`better-sqlite3`), JWT authentication, bcrypt password hashing
- **Frontend:** responsive single-page apps in plain HTML, CSS and JavaScript (no build step)
- **Payments:** a built-in test gateway that mirrors Razorpay's flow (order, charge, signed receipt, server-side verification). Razorpay test mode can be switched on with two environment variables.

---

## 1. Quick start (2 minutes)

```bash
cd aurelia-jewellery
npm install
npm start
```

Open:

| What | URL |
|---|---|
| Customer store | http://localhost:3000/ |
| Admin dashboard | http://localhost:3000/admin/ |

On the first start the database is created and filled with demo data: 3 categories, 30 products (3 images each), 6 users and about 48 sample orders.
To wipe and re-create the demo data at any time: `npm run reset`.

### Test logins

| Role | Email | Password |
|---|---|---|
| Admin | `admin@aurelia.test` | `Admin@123` |
| Customer | `customer@aurelia.test` | `Customer@123` |

(Both sign-in pages also have a "Fill test login" button.)

### Test payment details

Choose **Pay online** at checkout. No real money moves.

| Method | Value | Result |
|---|---|---|
| Card | `4111 1111 1111 1111` | Success (Visa) |
| Card | `5555 5555 5555 4444` | Success (Mastercard) |
| Card | `4000 0000 0000 0002` | Declined by bank |
| Card | `4000 0000 0000 9995` | Insufficient funds |
| UPI | `success@upi` | Success |
| UPI | `failure@upi` | Declined |

Use any future expiry (for example `12/34`) and any 3-digit CVV. A failed payment leaves the order open so the customer can retry. **Cash on delivery** is also available for orders up to ₹50,000.

---

## 2. Requirements checklist

### Customer website
| Requirement | Where |
|---|---|
| Attractive homepage with premium banners | Home page: three full-height segment panels, favourites, new arrivals |
| Three clearly visible shopping categories | Header menu, hero panels and footer: Gold, Silver, Diamond |
| Product listing with images, prices, descriptions | `#/shop`, `#/shop/gold` and so on |
| Product detail with multiple images | `#/product/<slug>` (gallery with thumbnails, specs, related items) |
| Search, filters, sorting | Header search, price range, purity, in-stock filter, 5 sort orders, pagination |
| Cart and wishlist | Cart (kept in the browser, prices re-checked by the server); wishlist saved per account |
| Registration and login | `#/register`, `#/login`, profile and password change under `#/account` |
| Checkout and order placement | `#/checkout` with address validation, online or cash on delivery |
| Payment gateway (test mode) | `#/pay/<orderId>` (see section 1) |
| Order confirmation and history | Confirmation page, `#/orders`, order detail with progress tracker and timeline |
| Mobile friendly | Tested at 390 px: collapsing menu, stacked hero, filter drawer |

### Admin dashboard (`/admin/`)
| Requirement | Where |
|---|---|
| Secure admin login | Separate login; customer accounts are rejected; all `/api/admin/*` calls require an admin token |
| Add, edit, delete products | Products page (products that appear on past orders are archived instead of deleted, so order history stays correct) |
| Manage the three categories | Categories page (add, rename, banner image, delete when empty) |
| Upload product images | Product dialog: multi-upload, set main image, remove |
| Update prices and descriptions | Product dialog |
| Manage orders, update status | Orders page: search, filter, CSV export, status workflow with tracking number |
| Customer details | Customers page: spend, order count, order list |
| Sales reports | Dashboard and Sales report page: revenue per day, by category, best sellers, status split, 7/30/90 day ranges |

### Technical
| Requirement | How |
|---|---|
| Backend with database | Express and SQLite, 9 tables, foreign keys and indexes (`server/db.js`) |
| Secure authentication | bcrypt hashes, signed JWTs, role checks on every admin route, login rate limiting |
| Product and order APIs | See section 5 |
| Form validation and error handling | Server-side validation on every route with per-field messages; the same messages appear next to the fields in the UI; uniform JSON errors |

---

## 3. Project structure

```
aurelia-jewellery/
├── server/
│   ├── index.js            Express app and start-up
│   ├── config.js           Environment settings
│   ├── db.js               SQLite schema
│   ├── seed.js, seed-data.js   Demo data
│   ├── middleware/         auth, validation, uploads, error handling
│   ├── routes/             auth, catalog, wishlist, orders, payments, admin
│   └── services/           catalog queries, order rules, payment gateway
├── public/
│   ├── index.html, css/, js/app.js      Customer store
│   ├── admin/                           Admin dashboard
│   ├── images/                          Product, category and banner artwork
│   └── uploads/                         Images uploaded by admins
├── tools/generate-images.js  Regenerates the demo artwork (npm run images)
├── tests/api.test.js         18 automated API tests (npm test)
└── .env.example              All settings
```

## 4. Database

| Table | Purpose |
|---|---|
| `users` | Customers and admins (`role`), hashed passwords |
| `categories` | The product segments |
| `products` | Name, SKU, price, original price, metal, purity, weight, stones, stock, flags |
| `product_images` | Ordered images per product (first is the main image) |
| `wishlist_items` | User and product pairs |
| `orders` | Totals, delivery address, status, payment status, tracking number |
| `order_items` | Snapshot of name, SKU, price and quantity at purchase time |
| `order_status_history` | Timeline shown to customer and admin |
| `payments` | Gateway order and payment ids, status, method, last 4 card digits |

Prices are whole rupees, GST included. Card numbers are never stored.

## 5. API summary

All responses are JSON. Errors look like `{ "error": "message", "fields": { "email": "..." } }`.

**Public**
`GET /api/categories` · `GET /api/products?category=&q=&min=&max=&purity=&inStock=&sort=&page=&limit=` · `GET /api/products/:idOrSlug` · `GET /api/orders/rules` · `GET /api/payments/config`

**Customer** (header `Authorization: Bearer <token>`)
`POST /api/auth/register` · `POST /api/auth/login` · `GET /api/auth/me` · `PUT /api/auth/profile` · `PUT /api/auth/password`
`GET|POST|DELETE /api/wishlist[/:productId]`
`POST /api/orders` · `GET /api/orders` · `GET /api/orders/:id` · `POST /api/orders/:id/cancel`
`POST /api/payments/init` · `POST /api/payments/verify` · `POST /api/mock-gateway/charge`

**Admin** (admin token required)
`POST /api/admin/login` · `GET /api/admin/dashboard` · `GET /api/admin/reports/sales?days=`
`GET|POST|PUT|DELETE /api/admin/products` (plus `/:id/images` upload, set main, delete)
`GET|POST|PUT|DELETE /api/admin/categories`
`GET /api/admin/orders` · `GET /api/admin/orders/:id` · `PUT /api/admin/orders/:id/status` · `GET /api/admin/orders/export.csv`
`GET /api/admin/customers[/:id]`

### Order flow
`Pending Payment` → `Placed` → `Processing` → `Shipped` → `Delivered`, with `Cancelled` allowed before shipping. The server rejects skipped or backwards steps. Cancelling returns stock and flags paid orders as "Refund Initiated". Cash-on-delivery orders become "Paid" when marked Delivered.

## 6. Configuration

Copy `.env.example` to `.env` (optional in development).

| Variable | Default | Notes |
|---|---|---|
| `PORT` | 3000 | |
| `JWT_SECRET` | dev value | **Required** when `NODE_ENV=production` |
| `DB_PATH` | `./data/store.db` | SQLite file |
| `UPLOAD_DIR` | `./public/uploads` | Uploaded images |
| `AUTO_SEED` | true | Create demo data when the database is empty. Set `false` for a real store. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | demo values | Used when the first admin is created. **Change for production.** |
| `PAYMENT_PROVIDER` | `mock` | `mock` or `razorpay` |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | none | Razorpay **test** keys |
| `TRUST_PROXY` | off | Set to `1` behind Nginx, Render, Railway and similar |

### Using Razorpay test mode
Create a free Razorpay account, copy the *test* keys, then set `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. The checkout opens Razorpay's own test window (test card `4111 1111 1111 1111`). The server verifies Razorpay's signature before marking the order paid.

## 7. Deployment

The app is one Node process that serves the API and both front ends, and stores data in one SQLite file plus an uploads folder. It needs a host with a **persistent disk**.

**Render / Railway / Fly.io**
1. Push the project to GitHub and create a new Web Service.
2. Build command `npm install`, start command `npm start`.
3. Environment variables: `NODE_ENV=production`, `JWT_SECRET=<long random string>`, `TRUST_PROXY=1`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optionally the Razorpay test keys.
4. Add a persistent disk (for example mounted at `/data`) and set `DB_PATH=/data/store.db` and `UPLOAD_DIR=/data/uploads`.
5. For a demo, leave `AUTO_SEED=true` to get the sample catalogue on first start.

Generate a secret with: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

**Your own server (Ubuntu)**
```bash
sudo apt install -y nodejs npm nginx
cd /srv/aurelia && npm ci --omit=dev
sudo npm i -g pm2 && NODE_ENV=production pm2 start server/index.js --name aurelia && pm2 save
```
Point Nginx at `http://127.0.0.1:3000` (set `client_max_body_size 30m;`), enable HTTPS with Certbot and set `TRUST_PROXY=1`.

Back up the SQLite file and the uploads folder regularly.

## 8. Tests

```bash
npm test
```
Runs 18 API tests against an in-memory database: registration and login, catalogue search/filter/sort, wishlist, the full checkout and payment flow (including a declined card and a forged payment signature), stock rules, cancellation, admin permissions, product CRUD with image upload (including a fake image being rejected), the order status workflow, reports and customers.

## 9. Security notes

- Passwords hashed with bcrypt; login responses do not reveal whether an email exists; login and payment attempts are rate limited.
- The server recalculates all prices, delivery fees and stock from the database. Totals sent by the browser are ignored.
- Payments are only marked paid after the gateway signature is verified on the server (HMAC-SHA256, constant-time comparison).
- Uploads: only JPG, PNG and WebP, 5 MB limit, file signature checked, random file names.
- Security headers and a Content Security Policy (Helmet); all user text is HTML-escaped in the UI; SQL uses parameterised queries; CSV export neutralises spreadsheet formulas.
- Orders are only visible to their owner. Admin routes check the admin role on every request.

## 10. Known limits

- Product artwork is generated SVG illustration so the project runs without external files. Admins can replace it with real photos through the upload feature.
- SQLite suits a single server. For several servers, move to PostgreSQL or MySQL.
- Order e-mails and SMS are not included; the order timeline in the account and admin screens carries the updates.
- Gold prices are fixed per product, not tied to a live gold rate.
