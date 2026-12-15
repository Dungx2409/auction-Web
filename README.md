# Auction Web App (AtelierBid)

Full-stack Online Auction platform refactored from a legacy Handlebars SSR monolith into a decoupled **Express 5 JavaScript REST API** (`backend/`) and **React 19 + Vite + Tailwind CSS v4 SPA** (`frontend/`), backed by PostgreSQL (Supabase) via Knex.

## Architecture

```text
auction-Web/
├── backend/                     # Express 5 REST API (/api & /api/v1)
│   ├── package.json
│   ├── tests/                   # Isolated feature unit tests (node:test)
│   └── src/
│       ├── app.js               # Express app, Helmet, CORS, CSRF guard, rate limiting, protected /uploads
│       ├── server.js            # HTTP server bootstrap, scheduler, graceful shutdown
│       ├── config/              # Environment, DB, JWT, SMTP, reCAPTCHA & scheduler config
│       ├── db/                  # Knex PostgreSQL connection pool
│       ├── middleware/          # JWT cookie auth, RBAC guards, rate limits, magic-byte uploads, error handler
│       ├── routes/              # meta, auth, products, orders, account, seller, admin, users
│       ├── scripts/
│       │   └── seedSampleData.js # Sample dataset seeding script
│       ├── services/            # Domain services + auction expiration scheduler + OTP + mailer
│       └── utils/               # ApiError, JWT helpers, serializers & sanitize-html utilities
├── frontend/                    # React 19 + Vite + Tailwind CSS v4 SPA (AtelierBid)
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js           # Dev proxy (/api, /uploads -> :3000) & Vitest jsdom config
│   ├── tests/                   # Frontend unit tests (Vitest + jsdom)
│   └── src/
│       ├── App.jsx              # Client-side routes (storefront, auth, account, admin)
│       ├── components/          # Shared UI (Navbar, Footer, ProductCard, QuillEditor, Modals, etc.)
│       ├── context/             # AuthContext & ToastContext
│       ├── lib/                 # API client & format helpers
│       └── pages/
│           ├── storefront/      # Home, Catalog/Search, Product Detail, Order Fulfillment, User Ratings
│           ├── auth/            # Login, Register (reCAPTCHA + OTP), Forgot/Reset Password
│           ├── account/         # Profile, Security, Watchlist, Bidding/Wins, Seller Console
│           └── admin/           # Dedicated back-office Admin Layout, Console & Account
├── uploads/                     # Uploaded product, invoice, and shipment proof images
├── docs/
│   └── WorkFlow.md              # Original PTUDW functional requirements & workflow spec
├── .env.example                 # Environment variable template (copy to .env)
└── package.json                 # Root workspace helper scripts
```

## Security Highlights

- **JWT `HttpOnly` Cookie Authentication**: Signed `auction_access_token` (2h) and `auction_refresh_token` (7d, or 30d with remember-me) cookies with `HttpOnly`, `SameSite=Lax`, and `Secure` in production. Supports silent token refresh, clears legacy `userId` cookies, blocks banned users immediately, and fails fast on startup in `NODE_ENV=production` if `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET` is missing.
- **CSRF & HTTP Hardening**: `helmet`, explicit credentialed `cors`, a `csrfOriginGuard` verifying `Origin`/`Referer` on all mutating `/api` requests (`POST`/`PUT`/`PATCH`/`DELETE`), `X-Requested-With` header from the SPA client, and tiered `express-rate-limit` rules (API: 240/1m, auth: 30/15m, OTP: 15/10m).
- **Defense-in-Depth XSS Protection**: Rich-text descriptions and seller addendums are sanitized on both input and output with `sanitize-html` (strict tag/attribute/CSS/scheme allowlist, `rel="noopener noreferrer"`) and again on the client with `DOMPurify`; shipment `invoiceUrl` links are restricted to `http://`/`https://`.
- **Upload Magic-Byte Validation & Private Invoice Access Control**: Uploaded images are checked for MIME type, extension allowlist, and actual binary magic bytes (JPEG/PNG/GIF/WebP), served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. Private order invoices/shipment proofs under `/uploads/invoices/*` require authentication and restrict access to order participants and admins.
- **Role-Based Access Control, Ownership & Business Logic Guards**: `requireAuth` and `requireRole` protect bidder, seller, and admin endpoints; draft listings are hidden from non-owners/non-admins; Buy Now enforces `current_price < buy_now_price` inside a `FOR UPDATE` transaction; password lengths are capped (`<= 128`) and search queries are length/token-bounded.
- **OTP & Audit Log Hygiene**: 6-digit crypto-random OTPs with 10-minute expiration, 45-second resend cooldown, and 5-attempt limit; sensitive OTP and password-reset email bodies are redacted before writing to `email_logs` and never printed to production logs.
- **Safe Data Serialization & Search Sanitization**: Dedicated serializers strip sensitive fields (`passwordHash`, private emails) and mask bidder names; full-text search sanitizes input before `to_tsquery` to prevent malformed query crashes.

## Key Features

- **Auction Catalog & Discovery**: 2-level categories, homepage top-5 lists (ending soon, most bids, highest price), full-text search with filters/sorting/pagination, and product details with gallery, bid history, Q&A, and related items.
- **Bidding & Auto-Extend**: Manual bids, automatic proxy bidding (`/auto-bid`), Buy Now, bidder rejection/unrejection and bid-request approval workflows, and automatic end-time extension when late bids arrive within the configured window.
- **Append-Only Product Descriptions**: Sellers can append timestamped description addendums to active listings (`POST /api/seller/products/:id/descriptions`) using a Quill rich-text editor, with email notifications to watchers and bidders.
- **Auction Expiration Scheduler**: Background job (`auctionScheduler`) plus on-demand finalization closes expired auctions, creates winning orders, and notifies winners and sellers.
- **Account & Auth Flows**: reCAPTCHA-protected registration with OTP verification, forgot-password OTP reset, profile and password management, watchlist, active bids/wins tracking, seller upgrade requests, and public user ratings.
- **Post-Auction Order Fulfillment**: 4-step workflow covering payment invoice/address submission, seller confirmation & shipment proof, buyer delivery confirmation, cancellation with automatic `-1` rating, order chat, and mutual ratings.
- **Dedicated Admin Console (`/admin`)**: Separate back-office dashboard for overview metrics, categories, products (remove/restore), users (ban/unban, password reset, product inspection), seller upgrade requests, and global auction settings.

## API Overview

All API routes are mounted at both `/api` and `/api/v1`:

| Prefix | Responsibility |
| --- | --- |
| `/api/health` | Service and PostgreSQL health check |
| `/api/meta`, `/api/home` | Categories/metadata and homepage top-5 auction lists |
| `/api/auth` | Session (`me`), `login`, `logout`, `register`, `verify-otp`, `resend-otp`, `forgot-password`, `reset-password` |
| `/api/products` | Listing/search, detail, `bids`, `auto-bid`, `buy-now`, `bid-requests`, `watchlist`, `questions`/`answers`, `reject-bidder`/`unreject-bidder` |
| `/api/orders` | Lookup by order/product, payment/shipping proof uploads, delivery confirmation, cancel, feedback, chat |
| `/api/account` | Overview, profile/password updates, watchlist, bidding/wins, seller upgrade requests |
| `/api/seller` | Seller dashboard, product CRUD, append-only descriptions, bid-request moderation |
| `/api/admin` | Overview, categories, products, users, upgrade requests, global settings |
| `/api/users` | Public user rating history (`/:id/ratings`) |

## Frontend Routes

- **Storefront**: `/`, `/search`, `/products`, `/products/category/:categoryId`, `/products/:id`, `/orders/:orderId`, `/orders/product/:productId`, `/users/:id/ratings`
- **Auth**: `/login`, `/register`, `/forgot-password` (plus `/auth/*` aliases)
- **Account Workspace**: `/account/profile`, `/account/security`, `/account/watchlist`, `/account/bidding`, `/account/seller`
- **Admin Back-Office**: `/admin/overview`, `/admin/categories`, `/admin/products`, `/admin/users`, `/admin/upgrades`, `/admin/settings`, `/admin/account`

## Quick Start

1. **Install all dependencies**
   ```bash
   npm run install:all
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` at the repository root (`.env` is gitignored):
   ```bash
   cp .env.example .env
   ```

   | Variable | Default | Description |
   | --- | --- | --- |
   | `NODE_ENV` | `development` | Runtime mode (`production` enables `Secure` cookies). |
   | `PORT` | `3000` | Backend HTTP port. |
   | `FRONTEND_URL` | `http://localhost:5173` | Frontend base URL used in email links. |
   | `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000` | Comma-separated allowed CORS origins. |
   | `DATABASE_HOST` / `PORT` / `NAME` / `USER` / `PASSWORD` | `localhost` / `5432` / `postgres` / `postgres` / `""` | PostgreSQL connection settings. |
   | `DATABASE_PASSWORD_FILE` | _(optional)_ | Path to a file containing the DB password. |
   | `DATABASE_SSL` | `true` | Enables SSL for PostgreSQL connections (recommended for Supabase). |
   | `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | _(dev fallback; required in prod)_ | Signing secrets for auth cookies. Required in `NODE_ENV=production` (recommended >= 32 chars). |
   | `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` / `JWT_REMEMBER_REFRESH_EXPIRES_IN` | `2h` / `7d` / `30d` | Token lifetimes. |
   | `AUCTION_SCHEDULER_ENABLED` / `AUCTION_SCHEDULER_INTERVAL_MS` | `true` / `60000` | Background auction expiration job (min interval `15000` ms). |
   | `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET` | `""` | Google reCAPTCHA v2 keys. When `RECAPTCHA_SECRET` is empty, dev mode accepts token `test-pass`. |
   | `SMTP_HOST` / `PORT` / `SECURE` / `USER` / `PASS` | `""` / `587` / `false` / `""` / `""` | SMTP configuration for OTP and auction notification emails. |
   | `EMAIL_FROM_NAME` / `EMAIL_FROM_ADDRESS` | `Auction Web` / `SMTP_USER` | Sender display name and address. |

3. **Initialize the database**
   - Ensure your PostgreSQL database has the `auction` schema and tables initialized (local `*.sql` dump/schema files are gitignored).
   - Optionally run the sample dataset seeder:
     ```bash
     npm run seed
     ```

4. **Run development servers**
   - Both backend & frontend together:
     ```bash
     npm run dev
     ```
   - Backend API only (`http://localhost:3000/api`):
     ```bash
     npm run dev:backend
     ```
   - Frontend SPA only (`http://localhost:5173`, proxying `/api` and `/uploads` to port `3000`):
     ```bash
     npm run dev:frontend
     ```

5. **Production commands**
   - Build frontend: `npm run build:frontend`
   - Start backend: `npm run start:backend`

## Testing

Unit tests are isolated per feature (no live PostgreSQL database required) using Node's built-in test runner (`node:test`) for the backend and **Vitest + jsdom** for the frontend.

```bash
# Run all backend & frontend unit tests
npm test

# Run backend unit tests only (42 tests)
npm run test:backend

# Run frontend unit tests only (10 tests)
npm run test:frontend
```

| Test File | Coverage |
| --- | --- |
| `backend/tests/utils.test.js` | Formatting, `sanitizeHtml` XSS defenses, `sanitizeSafeHttpUrl`, and PII-stripping serializers |
| `backend/tests/auth-otp.test.js` | JWT cookies, OTP lifecycle/cooldown/attempts, reCAPTCHA fallback, auth/RBAC middleware, and `/api/auth` flows |
| `backend/tests/bidding-products.test.js` | Auction states, >=80% rating & approval rules, Buy Now guards, draft hiding, bidding/Q&A/watchlist routes |
| `backend/tests/orders.test.js` | 4-step order workflow, participant guards, `invoiceUrl` XSS rejection, cancel/feedback/chat validation |
| `backend/tests/account-seller-admin.test.js` | Mass-assignment prevention, password validation, seller ownership, admin guards/settings, public ratings |
| `backend/tests/security-uploads.test.js` | Magic-byte image verification, CSRF Origin/Referer guard, private `/uploads/invoices/*` access control, error handler |
| `frontend/tests/format.test.js` | Currency/date/countdown/rating helpers, `getSafeHttpUrl`, `resolveImageUrl`, and `DOMPurify` rich-HTML sanitization |
| `frontend/tests/api.test.js` | Query building, credentialed requests, `X-Requested-With`, FormData uploads, and `ApiClientError` handling |

## Documentation

- [docs/WorkFlow.md](docs/WorkFlow.md) — Original PTUDW functional requirements and auction workflow specification.

## License

ISC
