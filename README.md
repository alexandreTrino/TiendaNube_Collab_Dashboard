# Paradise Collab Dashboard

🇧🇷 [Leia em português](README.pt-BR.md)

A dashboard with login where each partner brand sees the sales **of its own products** in the Paradise MX store (Tienda Nube). Brands never see data from other brands, and they see nothing about end customers unless Paradise turns it on for that brand.

The interface for brands is in **Spanish (Mexico)**. This is the English version of the documentation.

## What a brand sees

| Screen | Content |
|---|---|
| **Resumen** (Overview) | A one-line summary of the period, net sales compared with the previous period, a daily/weekly/monthly chart (sales, units or orders) with the previous period's line, KPIs (orders, units, average ticket, units per order, discounts, products sold), automatic insights ("Gua sha up 35%", "Saturday is your best day", stock alerts), the monthly goal with an end-of-month projection, estimated payout (sales minus the Paradise commission, optional per brand), order statuses, top products, Mexican states and a day × hour heat map. |
| **Productos** (Products) | Ranking with share, units, orders, average price paid, change vs. the previous period and stock. Search and sorting. |
| **Detalle de producto** (Product detail) | KPIs, trend, variants (sales and stock), states that buy the most, products of the same brand bought together and stock coverage in days. |
| **Ventas** (Sales) | Orders that include the brand's products: order number, date, the brand's line items (SKU, quantity, price, prorated discount, net), coupon, city/state and status. CSV export. |
| **Clientes** (Customers), *optional, off by default* | New customers per period (first purchase of the brand) against returning ones, new to the whole store, repurchase rate, days to the second purchase, automatic insights ("5 customers are due to buy again"), segments (fans, repeat, first purchase, at risk, dormant), entry product, where new customers come from, share of sales from the best customers and monthly cohorts. Filters by period, state, product and group, a searchable list, CSV export and a page per customer. |
| **Inventario** (Inventory) | Stock per variant, 30-day sales pace, days of coverage and alerts (out of stock / low stock). |
| **Perfil** (Profile) | Brand details (time with Paradise, first sale, contact, goal, commission if enabled) and password change. |

Global filters: period (7/30/90 days, this month, last month, this year, 12 months, custom range), order status (paid, pending, cancelled, all) and shipping state. On phones they sit in one row that scrolls sideways.

**Paradise admin** (role `admin`): brand switcher in the sidebar, brand setup (linked through the product's *Brand* field in Tienda Nube), customer permissions per brand, weekly report recipients per brand, users with temporary passwords, and a sync screen (status, sync now; webhooks only with Option B).

## Privacy (the main rule)

- Sync uses an **allowlist** (`backend/src/tiendanube/sanitize.ts`). From each order it keeps only the number, dates, statuses, amounts, coupon, shipping **state and city**, and the product lines. Address, ID number, notes and IP are always discarded before they reach the database. Automated tests check this.
- **What a brand sees about customers is decided per brand**, in *Admin › Marcas › Clientes de la marca*. There are two independent permissions, both **off by default**:
  - **Customer dashboard**: opens the *Clientes* screen. On its own it identifies nobody: each customer appears as a code, and the code is different for every brand, so two brands can't cross their lists.
  - **Contact data**: shows the name, email and phone of people who paid for an order with products of that brand, in *Ventas* and in *Clientes*.
- Name, email and phone are stored **only** for customers of brands with the contact permission. Turning it off deletes them from the database right away (a customer shared with another permitted brand stays for that brand). For everyone else, an order keeps only an irreversible code (HMAC with `JWT_SECRET`), used to know that two orders came from the same person.
- Before turning on contact data, make sure the store's privacy notice covers sharing it with the brand. In Mexico, transfers to third parties are ruled by articles 35 and 36 of the [LFPDPPP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf).
- Every dashboard query filters `brand_id` by the logged-in user, on the server. A brand user who passes another brand's `?brandId=` is ignored (automated test).
- A brand sees only **the lines of its own products**: never the order total or products from other brands (the "bought together" view only shows products of the same brand).

## Architecture

```
Tienda Nube ──webhooks (Option B only)──▶  Node app (Express)  ◀── brands' browser (React)
     ▲                                          │   └─ /api/internal/* ◀── n8n (weekly report)
     └──── REST API (sync every 15 min) ────────┤
                                                ▼
                                         PostgreSQL (contact data only if allowed)
```

- **backend/**: Node 22 + Express 5 + PostgreSQL (`pg`, SQL migrations). Login with an httpOnly cookie (JWT), bcrypt, login rate limit, Helmet/CSP, CSRF protection (mutations accept JSON only).
- **frontend/**: React 19 + Vite + Tailwind 4 + Recharts. Served by the backend itself (a single container).
- **Sync**: an incremental pass every 15 minutes plus an initial history load in monthly windows. With the Partner Portal app (Option B), also real-time `order/*` and `product/*` webhooks (HMAC signature verified).
- **n8n**: a weekly email for each brand (`n8n/relatorio-semanal.workflow.json`).

### Business rules

- **Net sales** = price × quantity − the order discount prorated across the lines, **excluding shipping**.
- **Paid sale** = an order that is not cancelled, with payment `paid`, `partially_paid` or `partially_refunded`.
- Dates use the **America/Mexico_City** time zone and the checkout completion date (same as the Tienda Nube admin).
- Each product's brand comes from the product's **Brand** field in Tienda Nube (today: "Paradise" and "We Flow"). If a product changes brand, its history is reassigned.
- **Customer** = someone with a paid order that includes products of the brand, recognized by email, then phone, then Tienda Nube customer id. **New** = their first purchase of the brand falls within the period; **returning** = they had already bought it before.
- Segments: last purchase up to 90 days ago = first purchase, repeat (2 orders) or fan (3 or more); 91 to 180 days = at risk; more than 180 = dormant. "Due to buy again" uses the brand's own median time to the second purchase and needs at least 5 cases.
- Changing `JWT_SECRET` changes the customer codes: the app notices and reloads the order history by itself on the next sync.
- Stock: "low" when at or below the brand's threshold (default 5), or when it will last less than 14 days at the current pace.

## Run locally (with demo data)

```bash
# Local Postgres (or docker run -e POSTGRES_PASSWORD=collab -p 5432:5432 postgres:16)
createuser collab -P   # password: collab
createdb collab -O collab

npm install
npm run seed-demo -w backend   # creates brands, products, ~2,300 fake orders and users
npm run dev:api                # API on :3000
npm run dev:web                # front end on http://localhost:5173
```

Demo users: `ceo@weflow.demo` (brand) and `admin@demo.local` (admin), password `demo12345a`.

Tests: `npm test`. With `DATABASE_URL` pointing to the seeded database, it also runs the brand isolation and customer permission tests.

Prototype without a backend: `npm run build:demo -w frontend` builds `frontend/dist-demo/` with fake data computed in the browser.

## Deploy on a Hostinger VPS

The full walkthrough is in the installation guide. Summary:

1. **DNS** (paradisemx.shop is on Cloudflare): an `A` record `dashboard` → the VPS IP, with the proxy **off** (grey cloud, "DNS only").
2. **Code on the VPS**: `git clone https://github.com/alexandreTrino/TiendaNube_Collab_Dashboard.git /opt/collab-dashboard`.
3. **Configuration**: `cp .env.example .env` and fill it in. Generate secrets with `openssl rand -hex 32` (`JWT_SECRET`, `POSTGRES_PASSWORD`, `INTERNAL_API_KEY`).
4. **Start**: in `.env`, remove the `#` from ONE line in the "Proxy HTTPS" section and run `docker compose up -d --build`.
   - VPS with **Traefik** (Hostinger's n8n template): `COMPOSE_FILE=docker-compose.yml:deploy/docker-compose.traefik.yml`, and copy into `TRAEFIK_NETWORK`, `TRAEFIK_CERTRESOLVER` and `TRAEFIK_ENTRYPOINT` the values the n8n container uses (the commands to find them are in `deploy/docker-compose.traefik.yml`).
   - VPS **without** an HTTPS proxy: `COMPOSE_PROFILES=caddy` (Caddy issues the certificate itself; ports 80/443 must be free).
5. **First admin**:
   `docker compose exec app node backend/dist/scripts/create-admin.js you@paradisemx.shop "Your Name" 'StrongPassword123'`
6. Open `https://dashboard.paradisemx.shop` and log in.

**Update to a new version:** `cd /opt/collab-dashboard && git pull && docker compose up -d --build`. Database migrations run on their own when the app starts.

## Connect Tienda Nube

**Option A (recommended): custom app.** In the Tienda Nube admin, open *Aplicaciones a medida › Crear aplicación a medida*, name it "Paradise Collab Dashboard" and grant read-only access to **Productos** and **Pedidos/Órdenes**. Save, click the token, *Revelar* and copy it (it is shown in full only once). Read access to **Clientes** is optional: it adds whether each customer accepts promotions, and it helps to identify customers if the orders arrive without contact data (*Admin › Sincronización* shows how many orders were identified). Put `TN_STORE_ID` and `TN_ACCESS_TOKEN` in `.env` and run `docker compose up -d`. The first sync starts on its own after 15 seconds and loads history since `TN_BACKFILL_FROM`; after that it runs every `SYNC_INTERVAL_MINUTES`. This option has no webhooks: to see a change right away, use *Sincronizar ahora* in **Admin › Sincronización**.

**Option B: Partner Portal app (real time).**

1. In the **Tienda Nube Partner Portal**, create an app.
   - Permissions: **Orders: read** and **Products: read**. **Customers: read** is optional, as in Option A.
   - Redirect URL: `https://dashboard.paradisemx.shop/api/tiendanube/callback`
2. Put `TN_CLIENT_ID` and `TN_CLIENT_SECRET` in `.env` (leave `TN_STORE_ID` and `TN_ACCESS_TOKEN` empty) and restart (`docker compose up -d`).
3. In the dashboard: **Admin › Sincronización › Conectar Tienda Nube** and authorize. The token is saved, the webhooks are registered and the history load begins.

Then, with either option:

1. In **Admin › Marcas**, Tienda Nube brands not yet set up appear as suggestions (e.g. "We Flow"). Create the brand and set its goal, commission (and whether the brand can see it), who receives the weekly report and what the brand sees about its customers (nothing, unless you check it). Each field has a help icon that explains what it is for.
2. In **Admin › Usuarios**, create the brand owner's login. The temporary password is shown once; the owner changes it in *Perfil*.

> To add a new brand to the dashboard, fill in the **Brand** field of its products in Tienda Nube with the same name you set up here.

## Weekly report with n8n

1. In n8n: *Import from file* → `n8n/relatorio-semanal.workflow.json`.
2. In the **Datos de la semana** node, replace the `X-Internal-Key` header value with the `INTERNAL_API_KEY` from `.env` (recent n8n versions block `$env` by default). If your domain is not `dashboard.paradisemx.shop`, change the URL too.
3. In the **Enviar correo** node, pick the SMTP credential (or switch to Gmail/Outlook). The sender must be the same address as the SMTP credential.
4. Activate it. Every Monday at 9:00 each brand receives: the week's sales vs. the previous week, orders, top products, goal progress and stock alerts.

Recipients: the emails in the **Reporte semanal** section of *Admin › Marcas* (they don't need dashboard access) and, if that option is checked, the brand's active users. Nobody gets it twice.

## Structure

```
backend/
  src/config.ts                  environment variables
  src/db/migrations/*.sql        database schema
  src/tiendanube/client.ts       API client (pagination, rate limit)
  src/tiendanube/sanitize.ts     allowlist: strips personal data
  src/tiendanube/customer.ts     customer code and, where allowed, contact data
  src/tiendanube/sync.ts         history load, incremental sync, webhooks, scheduler
  src/services/metrics.ts        sales metrics, always filtered by brand
  src/services/customers*.ts     customer metrics, segments and insights
  src/routes/*.ts                auth, dashboard, admin, webhooks, OAuth, internal (n8n)
  src/scripts/                   create-admin, seed-demo, sync-now
  test/                          tests (privacy, customers and permissions, webhook signature, isolation, report recipients)
frontend/src/
  pages/                         Resumen, Productos, Ventas, Clientes, Inventario, Perfil, admin/*
  components/                    layout, filters, charts
  api/demo.ts                    simulated backend for the prototype
n8n/relatorio-semanal.workflow.json
deploy/                          Caddyfile and Traefik override
```

## Suggested next steps

- Check the discount rule against a few real orders right after the first load (compare with the Tienda Nube admin).
- Visits and conversion per product (the public API doesn't provide page views; they could come from GA4 or Tienda Nube statistics).
- Password recovery by email (today the admin resets it).
- Comparison with the category (e.g. "your brand is X% of body care sales") without exposing other brands' numbers.
- Daily Postgres backups (`pg_dump` scheduled in n8n or cron).
