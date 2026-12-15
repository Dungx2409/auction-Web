# Auction Web App (AtelierBid)

Full-stack Online Auction platform refactored from a legacy Handlebars SSR monolith into a decoupled **Express 5 JavaScript REST API** (`backend/`) and **React 19 + Vite + Tailwind CSS v4 SPA** (`frontend/`), backed by PostgreSQL (Supabase) via Knex.

## Architecture

```text
auction-Web/
├── backend/                     # Express 5 REST API (/api & /api/v1)
│   ├── package.json
│   └── src/
│       ├── app.js               # Express app, Helmet, CORS, rate limiting, /uploads, routes
│       ├── server.js            # HTTP server bootstrap, scheduler, graceful shutdown
│       ├── config/              # Environment, DB, JWT, SMTP, reCAPTCHA & scheduler config
│       ├── db/                  # Knex PostgreSQL connection pool
│       ├── middleware/          # JWT cookie auth, RBAC guards, rate limits, Multer uploads, error handler
│       ├── routes/              # meta, auth, products, orders, account, seller, admin, users
│       ├── scripts/
│       │   └── seedSampleData.js # Sample dataset seeding script
│       ├── services/            # Domain services + auction expiration scheduler + OTP + mailer
│       └── utils/               # ApiError, JWT helpers, serializers & formatting utilities
├── frontend/                    # React 19 + Vite + Tailwind CSS v4 SPA (AtelierBid)
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js           # Dev proxy for /api and /uploads -> http://localhost:3000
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
├── data.sql                     # PostgreSQL schema & seed data
├── .env.example                 # Environment variable template (copy to .env)
└── package.json                 # Root workspace helper scripts
```

## Security Highlights

- **JWT `HttpOnly` Cookie Authentication**: Signed `auction_access_token` (2h) and `auction_refresh_token` (7d, or 30d with remember-me) cookies with `HttpOnly`, `SameSite=Lax`, and `Secure` in production. Supports silent token refresh, clears legacy `userId` cookies, and blocks banned users immediately even with a valid token.
- **Role-Based Access Control & Ownership Guards**: `requireAuth` and `requireRole` middleware protect bidder, seller, and admin endpoints; seller ownership checks guard product updates, description appends, deletions, and bid-request approvals, while participant checks guard order workflows.
- **Rate Limiting & HTTP Hardening**: `helmet` (with `crossOriginResourcePolicy: 'cross-origin'` for `/uploads`), explicit credentialed `cors`, and tiered `express-rate-limit` rules (API: 240/1m, auth: 30/15m, OTP: 15/10m).
- **OTP Session Controls**: 6-digit crypto-random OTPs with 10-minute expiration, 45-second resend cooldown, and 5-attempt limit before session invalidation.
- **Safe Data Serialization & Search Sanitization**: Dedicated serializers strip sensitive fields from public payloads and mask bidder names; full-text search sanitizes input before `to_tsquery` to prevent malformed query crashes.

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
   | `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | _(derived fallback in dev)_ | Signing secrets for auth cookies. Set explicit strong values in production. |
   | `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` / `JWT_REMEMBER_REFRESH_EXPIRES_IN` | `2h` / `7d` / `30d` | Token lifetimes. |
   | `AUCTION_SCHEDULER_ENABLED` / `AUCTION_SCHEDULER_INTERVAL_MS` | `true` / `60000` | Background auction expiration job (min interval `15000` ms). |
   | `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET` | `""` | Google reCAPTCHA v2 keys. When `RECAPTCHA_SECRET` is empty, dev mode accepts token `test-pass`. |
   | `SMTP_HOST` / `PORT` / `SECURE` / `USER` / `PASS` | `""` / `587` / `false` / `""` / `""` | SMTP configuration for OTP and auction notification emails. |
   | `EMAIL_FROM_NAME` / `EMAIL_FROM_ADDRESS` | `Auction Web` / `SMTP_USER` | Sender display name and address. |

3. **Initialize the database**
   - Import `data.sql` into your PostgreSQL database to create the schema and baseline data.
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

## Documentation

- [docs/WorkFlow.md](docs/WorkFlow.md) — Original PTUDW functional requirements and auction workflow specification.

## License

ISC
