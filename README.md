# Paradise Collab Dashboard

🇧🇷 [Leia em português](README.pt-BR.md)

A private sales dashboard for the brands that sell inside the Paradise MX store. Each brand owner logs in and sees, in charts and tables, how **their own products** are selling, without asking Paradise for a report and without seeing anyone else's numbers.

![Overview screen with demo data](docs/img/resumen.png)

*The screenshots in this file use made-up data.*

**Contents:** [What this project is](#what-this-project-is) · [What a brand sees](#what-a-brand-sees) · [Privacy](#privacy-the-main-rule) · [Infrastructure](#infrastructure) · [Installation](#installation) · [Settings (.env)](#settings-env) · [Update, backup and logs](#update-backup-and-logs) · [Troubleshooting](#troubleshooting) · [Run locally](#run-locally-with-demo-data) · [Code structure](#code-structure)

## What this project is

**The context.** Paradise MX is a Mexican vegan cosmetics brand with its own online store on [Tienda Nube](https://www.tiendanube.com/mx). It also runs the operation of partner brands: it labels, advertises, sells and ships their products inside the same store.

**The problem.** All those sales land in a single Tienda Nube admin. Giving a partner brand access to it would expose the sales of every other brand and the personal data of every customer. The alternative was preparing reports by hand.

**The solution.** This dashboard reads products and orders from Tienda Nube, works out which brand each product belongs to and shows each brand only its part. The Tienda Nube account stays with Paradise.

| Who | What they do here |
|---|---|
| **Brand owner** (role `brand`) | Follows sales, products, stock, goal and, if Paradise allows it, customers. Sees only their own brand. |
| **Paradise team** (role `admin`) | Creates brands and users, decides what each brand may see, switches between brands and checks the sync. |
| **n8n** (no login, uses a key) | Asks for last week's numbers every Monday and emails them to each brand. |

**How it works, from the sale to the chart:**

1. Someone buys in the Paradise MX store. The order is created in Tienda Nube, as always.
2. Every 15 minutes the dashboard asks the Tienda Nube API for the products and orders that changed.
3. Each order line goes to a brand through the product's **Brand** field. Personal data that nobody is allowed to see is dropped before saving.
4. The brand owner opens the dashboard, picks a period and filters, and the numbers are calculated on the server, always limited to their brand.
5. Every Monday at 9:00, n8n sends the weekly summary by email.

**What it is not.** It doesn't sell, charge or change anything in the store: access to Tienda Nube is read-only. It doesn't replace the Tienda Nube admin, and the "estimated payout" is a guide for the brand, not an accounting document.

The interface for brands is in **Spanish (Mexico)**. This is the English version of the documentation.

## What a brand sees

| Screen | Content |
|---|---|
| **Resumen** (Overview) | A one-line summary of the period, net and gross sales compared with the previous period, a daily/weekly/monthly chart (sales, units or orders, as a line or as bars) with the previous period's line, an optional expenses view (see [below](#expenses-view)), KPIs (orders, units, average ticket, units per order, discounts, products sold), automatic insights ("Gua sha up 35%", "Saturday is your best day", stock alerts), the monthly goal with an end-of-month projection, estimated payout (sales minus the Paradise commission, optional per brand), order statuses, top products, Mexican states and a day × hour heat map. |
| **Productos** (Products) | Ranking with net sales, share of the brand's sales, units, change vs. the previous period and stock. Search and sorting. |
| **Detalle de producto** (Product detail) | KPIs (net sales, units, orders, average price paid), trend, variants (sales and stock), states that buy the most, products of the same brand bought together and stock coverage in days. |
| **Ventas** (Sales) | Orders that include the brand's products: order number, date, the brand's line items (SKU, quantity, price, prorated discount, net), coupon, city/state and status. CSV export. |
| **Clientes** (Customers), *optional, off by default* | New customers per period (first purchase of the brand) against returning ones, new to the whole store, repurchase rate, days to the second purchase, automatic insights ("5 customers are due to buy again"), segments (fans, repeat, first purchase, at risk, dormant), entry product, where new customers come from, share of sales from the best customers and monthly cohorts. Filters by period, state, product and group, a searchable list, CSV export and a page per customer. |
| **Inventario** (Inventory) | Stock per variant, 30-day sales pace, days of coverage and alerts (out of stock / low stock). |
| **Perfil** (Profile) | Brand details (time with Paradise, first sale, contact, goal, commission if enabled) and password change. |

Global filters: period (7/30/90 days, this month, last month, this year, 12 months, custom range), order status (paid, pending, cancelled, all) and shipping state. On phones they sit in one row that scrolls sideways.

**Paradise admin** (role `admin`): brand switcher in the sidebar, brand setup (linked through the product's *Brand* field in Tienda Nube), level of customer access per brand, whether the brand sees its expenses, platform and payment fees, weekly report recipients per brand, users with temporary passwords, and a sync screen (status, sync now; webhooks only with Option B).

![Customers screen with demo data](docs/img/clientes.png)

### Expenses view

The **Ventas / Gastos** switch on the overview card shows where the period's gross sales went: how much each type of expense took and how much is left, as a breakdown (**Por tipo**) or over time (**Por fecha**). Admins always see it. A brand sees it only if *La marca ve los gastos del período* is checked in *Admin › Marcas* (**off by default**).

| Type | Where the number comes from |
|---|---|
| **Discounts and promotions** | Tienda Nube: coupons, promotions and payment method discounts on each order. A product's promotional price is not counted as a discount. |
| **Shipping paid by the store** | Tienda Nube: what the shipping cost the store minus what the customer paid. Orders without a reported cost are counted and shown as missing, or estimated with an average you type in. |
| **Tienda Nube fee** | Calculated: order total × the rate you register. Tienda Nube doesn't charge it on Pago Nube sales or on orders typed in by hand in its admin. |
| **Payment fee** | Calculated: (order total × rate + fixed charge) + VAT. The extra cost of interest-free installments is not included. |

The API doesn't give the fees charged on each order, so they are calculated with the rates in **Admin › Gastos y comisiones**. A payment method without a rate is never counted as zero: the screen says which one is missing.

![Expenses view with demo data](docs/img/gastos.png)

## Privacy (the main rule)

- Sync uses an **allowlist** (`backend/src/tiendanube/sanitize.ts`). From each order it keeps only the number, dates, statuses, amounts, coupon, payment method (provider, type and installments, never the card), shipping **state and city**, and the product lines. Address, ID number, notes and IP are always discarded before they reach the database. Automated tests check this.
- **What a brand sees about customers is decided per brand**, in *Admin › Marcas › Clientes de la marca*. There are two levels of access, both **off by default**:
  - **Level 1, insights without personal data**: opens the *Clientes* screen with metrics, segments and suggestions. It identifies nobody: each customer appears as a code, and the code is different for every brand, so two brands can't cross their lists.
  - **Level 2, full access**: includes level 1 and also shows the name, email and phone of people who paid for an order with products of that brand, in *Clientes*, in *Ventas* and in the CSV files. The address is never shown.
- Name, email and phone are stored **only** for customers of brands with full access. Turning it off deletes them from the database right away (a customer shared with another brand that has full access stays for that brand). For everyone else, an order keeps only an irreversible code (HMAC with `JWT_SECRET`), used to know that two orders came from the same person.
- Before giving full access, make sure the store's privacy notice covers sharing it with the brand. In Mexico, transfers to third parties are ruled by articles 35 and 36 of the [LFPDPPP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf).
- Every dashboard query filters `brand_id` by the logged-in user, on the server. A brand user who passes another brand's `?brandId=` is ignored (automated test).
- A brand sees only **the lines of its own products**: never the order total or products from other brands (the "bought together" view only shows products of the same brand).

## Business rules

- **Gross sales** = price × quantity, before the order discount and **excluding shipping**. The price is the one on the order.
- **Net sales** = price × quantity − the order discount prorated across the lines, **excluding shipping**.
- **Paid sale** = an order that is not cancelled, with payment `paid`, `partially_paid` or `partially_refunded`.
- **Expenses** count paid orders only, whatever the status filter says. When an order mixes brands, its shipping and fees are split by the value of each brand's products. **What is left** = gross sales − discounts − shipping − Tienda Nube fee − payment fee; it doesn't subtract the cost of the products, advertising or the Paradise commission.
- Dates use the **America/Mexico_City** time zone and the checkout completion date (same as the Tienda Nube admin).
- Each product's brand comes from the product's **Brand** field in Tienda Nube (today: "Paradise" and "We Flow"). If a product changes brand, its history is reassigned.
- **Customer** = someone with a paid order that includes products of the brand, recognized by email, then phone, then Tienda Nube customer id. **New** = their first purchase of the brand falls within the period; **returning** = they had already bought it before.
- Segments: last purchase up to 90 days ago = first purchase, repeat (2 orders) or fan (3 or more); 91 to 180 days = at risk; more than 180 = dormant. "Due to buy again" uses the brand's own median time to the second purchase and needs at least 5 cases.
- Changing `JWT_SECRET` changes the customer codes: the app notices and reloads the order history by itself on the next sync.
- Stock: "low" when at or below the brand's threshold (default 5), or when it will last less than 14 days at the current pace.

## Infrastructure

Everything runs on **one Hostinger VPS**, with Docker, next to the n8n that Paradise already uses. It needs no paid service other than the VPS, the domain and a mailbox.

```mermaid
flowchart LR
  B["Brand owner<br/>(browser)"] -- "HTTPS 443" --> P
  TN["Tienda Nube API"]
  M["SMTP mailbox"]
  subgraph VPS["Hostinger VPS (Docker)"]
    P["HTTPS proxy<br/>Traefik or Caddy"] --> A["app<br/>Node 22: API + screens"]
    A --> D[("db<br/>PostgreSQL 16")]
    N["n8n"] -- "Mondays 9:00" --> P
  end
  A -- "every 15 min, read-only" --> TN
  N -- "weekly email" --> M
```

### What each piece does

| Piece | Where it runs | What for |
|---|---|---|
| **app** | VPS, container from this repo's `Dockerfile` | Node 22 + Express 5. Serves the screens (React) and the API in the same container, and runs the sync with Tienda Nube. |
| **db** | VPS, `postgres:16-alpine` container | Keeps products, orders, brands and users in the Docker volume `dbdata`. It has no port open to the internet or to the host. |
| **HTTPS proxy** | VPS | Receives ports 80 and 443, issues and renews the Let's Encrypt certificate and forwards to the app. It is the **Traefik** that already serves n8n or, on a VPS without a proxy, the **Caddy** included here. |
| **n8n** | VPS, its own project | Sends the weekly email. Optional: the dashboard works without it. |
| **Tienda Nube** | External | Source of products and orders. |
| **Cloudflare** | External | DNS of the domain: points `dashboard.paradisemx.shop` to the VPS. |
| **GitHub** | External | Holds this code. The VPS downloads it with `git pull`. |
| **SMTP mailbox** | External | Sends the weekly report (Google Workspace, Hostinger or any other). |

Shared web hosting is **not** used: the dashboard needs Docker, PostgreSQL and a process that is always on, and that is what the VPS is for.

### What the VPS needs

| | Minimum | Why |
|---|---|---|
| **System** | Linux with SSH and root access (Ubuntu or Debian recommended) | The commands in this guide use `apt-get`, `cron` and `nano`. |
| **Software** | Docker with the `docker compose` plugin, and `git` | Node and PostgreSQL don't need to be installed: they come in the containers. |
| **Memory** | About 2 GB free, counting swap, **while building** | The first build is the heaviest moment. If memory is short, create swap (see [Troubleshooting](#troubleshooting)). |
| **Disk** | 10 GB free recommended | Images (about 1 GB), build cache, database and backups. |
| **Ports** | 80 and 443 open to the internet | Certificate and access. Port 3000 only listens on `127.0.0.1`. |

### Network and security

- The only public entrance is the HTTPS proxy. The database is only reachable from the app, inside the Docker network.
- With Traefik, the app joins two networks: its own (to talk to the database) and Traefik's (to receive visits).
- Login with an httpOnly cookie signed with `JWT_SECRET`, passwords stored with bcrypt, 10 login attempts every 15 minutes, security headers (Helmet/CSP) and CSRF protection (changes only accept JSON).
- `/api/internal/*`, used by n8n, only answers with the `INTERNAL_API_KEY`.
- Secrets live only in the VPS `.env` file. This repository is public and **must never** contain that file, tokens or real customer data.

### How data arrives

- **First load:** 15 seconds after starting, the app brings the history since `TN_BACKFILL_FROM`, month by month.
- **After that:** every `SYNC_INTERVAL_MINUTES` it asks only for what changed.
- **Real time (optional):** with a Partner Portal app, Tienda Nube also sends `order/*` and `product/*` webhooks with a verified signature. See [Option B](#option-b-partner-portal-app-real-time).
- If the database is lost, products and orders come back from Tienda Nube. Brands, users, goals and permissions don't: that is what the [backup](#update-backup-and-logs) is for.

## Installation

Allow about one hour. You need access to the VPS (Hostinger's hPanel), the domain's DNS (Cloudflare), the Tienda Nube admin and, for the weekly email, n8n and an SMTP mailbox.

The examples use the real domain, `dashboard.paradisemx.shop`. For another one, change it in the DNS record and in `.env`. Take a VPS snapshot in hPanel before starting, so you can go back.

### 1. Point the subdomain to the VPS

In Cloudflare, open the domain and go to **DNS › Records › Add record**:

| Type | Name | IPv4 address | Proxy status | TTL |
|---|---|---|---|---|
| A | `dashboard` | the VPS IP (hPanel › VPS › Overview) | **DNS only** (grey cloud) | Auto |

The cloud must be grey because the certificate is issued on the VPS itself. Check from your computer that the answer is the VPS IP:

```bash
nslookup dashboard.paradisemx.shop 1.1.1.1
```

### 2. Prepare the VPS

Connect by SSH (`ssh root@VPS_IP`) or with hPanel's browser terminal, and check Docker, memory and what is already running:

```bash
docker --version && docker compose version
free -h
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}'
```

- If Docker is missing: `curl -fsSL https://get.docker.com | sh`. If git is missing: `apt-get update && apt-get install -y git`.
- If the list shows a container with **traefik** in its name or image, you will use path A in step 5. If nothing uses ports 80 and 443, path B.

### 3. Download the code

```bash
git clone https://github.com/alexandreTrino/TiendaNube_Collab_Dashboard.git /opt/collab-dashboard
cd /opt/collab-dashboard
```

### 4. Connect Tienda Nube and fill in `.env`

Create the file and generate the three secrets at once:

```bash
cp .env.example .env
sed -i "s/^JWT_SECRET=$/JWT_SECRET=$(openssl rand -hex 32)/; s/^POSTGRES_PASSWORD=$/POSTGRES_PASSWORD=$(openssl rand -hex 32)/; s/^INTERNAL_API_KEY=$/INTERNAL_API_KEY=$(openssl rand -hex 32)/" .env
chmod 600 .env
```

#### Option A (recommended): custom app

1. In the Tienda Nube admin, open **Aplicaciones a medida › Crear aplicación a medida** ([Tienda Nube help](https://ayuda.tiendanube.com/es_ES/aplicaciones-a-medida/como-crear-una-aplicacion-a-medida-y-acceder-al-token-en-mi-tiendanube)).
2. In *Identificación*, write "Paradise Collab Dashboard".
3. In *Perfiles de acceso*, don't use *Acceso total*. Grant read-only access to **Productos** and **Pedidos/Órdenes**. Read access to **Clientes** is optional: it adds whether each customer accepts promotions, and it helps to identify customers if the orders arrive without contact data.
4. Save, click the token, **Revelar** and copy it. It is shown in full only once: if you lose it, revoke it and create another.
5. Open the file with `nano .env` and fill in `TN_STORE_ID` and `TN_ACCESS_TOKEN`, without spaces or quotes (save with Ctrl+O and Enter, exit with Ctrl+X).

To check the store id and the token before going on (the answer must show the store's name):

```bash
curl -s -H "Authentication: bearer YOUR_TOKEN" -H "User-Agent: Paradise Collab Dashboard" \
  https://api.tiendanube.com/2025-03/YOUR_STORE_ID/store | head -c 300
```

This option has no webhooks: new sales appear at the next sync, within 15 minutes.

#### Option B: Partner Portal app (real time)

1. In the **Tienda Nube Partner Portal**, create an app with **Orders: read** and **Products: read** (**Customers: read** is optional, as in Option A) and the redirect URL `https://dashboard.paradisemx.shop/api/tiendanube/callback`.
2. Put `TN_CLIENT_ID` and `TN_CLIENT_SECRET` in `.env` and leave `TN_STORE_ID` and `TN_ACCESS_TOKEN` empty.
3. After step 6, go to **Admin › Sincronización › Conectar Tienda Nube** and authorize. The token is saved, the webhooks are registered and the history load begins.

### 5. Choose the HTTPS proxy and start

**Path A: the VPS already has Traefik** (the usual case with Hostinger's n8n). Find out which network and certificate settings n8n uses, replacing `N8N` and `TRAEFIK` with the container names from step 2:

```bash
docker inspect N8N --format '{{range $k,$v := .Config.Labels}}{{println $k "=" $v}}{{end}}' | grep -E 'certresolver|entrypoints'
docker inspect N8N --format '{{range $k,$v := .NetworkSettings.Networks}}{{println $k}}{{end}}'
docker inspect TRAEFIK --format '{{range $k,$v := .NetworkSettings.Networks}}{{println $k}}{{end}}'
```

Put the values in `.env`. The network is the one that appears in both lists. If Traefik only shows `host`, use n8n's network.

| Variable | Old Hostinger n8n template | Docker Manager's Traefik project |
|---|---|---|
| `TRAEFIK_NETWORK` | `root_default` | `traefik-proxy`, or n8n's network |
| `TRAEFIK_CERTRESOLVER` | `mytlschallenge` | `letsencrypt` |
| `TRAEFIK_ENTRYPOINT` | `websecure` | `websecure` |

Then turn on the Traefik line, which comes commented out with a `#`:

```bash
sed -i 's/^# *COMPOSE_FILE=/COMPOSE_FILE=/' .env
grep '^COMPOSE_FILE' .env
```

**Path B: the VPS has no proxy.** Turn on Caddy, which uses ports 80 and 443 and gets the certificate by itself:

```bash
sed -i 's/^# *COMPOSE_PROFILES=/COMPOSE_PROFILES=/' .env
```

**Start (both paths).** The first build takes a few minutes, and the certificate one to three more:

```bash
docker compose up -d --build
docker compose ps
curl -s https://dashboard.paradisemx.shop/api/health
```

`app` and `db` must show as *healthy* (the app takes about 30 seconds), and the last command must answer `{"ok":true}`. The database tables are created on their own.

### 6. Create the first admin

The password needs at least 10 characters, with letters and numbers. Keep the single quotes:

```bash
docker compose exec app node backend/dist/scripts/create-admin.js you@yourdomain.com "Your Name" 'YourStrongPassword1'
```

Log in at `https://dashboard.paradisemx.shop` and open **Admin › Sincronización**. The store must show as connected and the product and order counts must grow. If nothing appears after five minutes, use **Recargar todo el histórico** and look at the log.

Compare a closed month with the Tienda Nube admin: the net sales here subtract coupons and leave out shipping, so they may be a little lower.

### 7. Create the brands and their users

1. In **Admin › Marcas**, the brands found in Tienda Nube that are not set up yet appear as suggestions. Create the brand and set its goal, its commission (and whether the brand can see it), who receives the weekly report and what the brand sees about its customers (nothing, unless you check it). Each field has a help icon.
2. In **Admin › Gastos y comisiones**, fill in what each payment method and Tienda Nube charge you. Copy the rates from your plan or from an invoice.
3. In **Admin › Usuarios**, create the brand owner's login. The temporary password is shown once; send it through a different channel than the link. The owner changes it in *Perfil*.
4. Open a private window, log in as the brand and check that only its products appear.

> To add a new brand to the dashboard, fill in the **Brand** field of its products in Tienda Nube with the same name you set up here.

### 8. Weekly report with n8n (optional)

1. In n8n, import `n8n/relatorio-semanal.workflow.json` (*Import from File*, or *Import from URL* with the file's raw GitHub address).
2. In the **Datos de la semana** node, replace `PEGA_AQUI_TU_INTERNAL_API_KEY` with the `INTERNAL_API_KEY` from `.env` (recent n8n versions block `$env` by default). If your domain is different, change the URL too.
3. In the **Enviar correo** node, choose the SMTP credential. The sender must be the same address as the credential. For Google Workspace or Gmail: `smtp.gmail.com`, port 465, SSL and an app password.
4. Test it without sending: disable **Enviar correo**, run the workflow and look at the output of **Armar correo por marca**.
5. Enable the node again and activate the workflow. Every Monday at 9:00 each brand receives the week's sales vs. the previous week, orders, top products, goal progress and stock alerts.

Recipients: the emails in the **Reporte semanal** section of *Admin › Marcas* (they don't need dashboard access) and, if that option is checked, the brand's active users. Nobody gets it twice.

### 9. Final check

- [ ] The address opens with the HTTPS padlock.
- [ ] **Admin › Sincronización** shows products, orders and a recent last run.
- [ ] A closed month matches the Tienda Nube admin, minus shipping and coupons.
- [ ] The brand's login sees only its own products, and customer data only if you turned it on.
- [ ] The daily backup is scheduled (next section).

## Settings (.env)

After changing any of them, run `docker compose up -d`.

| Variable | Required | What it is |
|---|---|---|
| `DASHBOARD_DOMAIN`, `APP_URL` | Yes | Public domain, without and with `https://`. |
| `JWT_SECRET` | Yes | Signs the sessions and the customer codes. Changing it logs everyone out and reloads the order history. |
| `POSTGRES_PASSWORD` | Yes | Database password. **Don't change it after the first start**: the database was created with it. |
| `INTERNAL_API_KEY` | For n8n | Key for the weekly report, at least 24 characters. |
| `COMPOSE_FILE` or `COMPOSE_PROFILES` | One of them | Chooses Traefik or Caddy (step 5). |
| `TRAEFIK_NETWORK`, `TRAEFIK_CERTRESOLVER`, `TRAEFIK_ENTRYPOINT` | With Traefik | Copied from n8n (step 5). |
| `TN_STORE_ID`, `TN_ACCESS_TOKEN` | Option A | Store id and custom app token. |
| `TN_CLIENT_ID`, `TN_CLIENT_SECRET` | Option B | Partner Portal app credentials. |
| `TN_BACKFILL_FROM` | No | Date the order history starts from (`2024-01-01`). |
| `TN_API_VERSION`, `TN_USER_AGENT` | No | API version and the name the app introduces itself with. |
| `SYNC_INTERVAL_MINUTES` | No | Minutes between syncs (15, minimum 5). |
| `SESSION_DAYS` | No | Days a login lasts (7). |
| `REPORT_TIMEZONE` | No | Time zone for dates (`America/Mexico_City`). |

## Update, backup and logs

All commands run on the VPS, inside `/opt/collab-dashboard`.

| Task | Command |
|---|---|
| **Update to the latest version** | `git pull && docker compose up -d --build` |
| See the app log | `docker compose logs -f app --tail 100` |
| See container status | `docker compose ps` |
| Restart the app | `docker compose restart app` |
| Back up now | `mkdir -p /opt/backups && docker compose exec -T db pg_dump --clean --if-exists -U collab collab \| gzip > /opt/backups/collab-$(date +%F).sql.gz` |

Database migrations run on their own when the app starts.

**Daily backup** at 3:00, keeping 14 days. Run `mkdir -p /opt/backups`, then `crontab -e`, and add:

```cron
0 3 * * * cd /opt/collab-dashboard && docker compose exec -T db pg_dump --clean --if-exists -U collab collab | gzip > /opt/backups/collab-$(date +\%F).sql.gz
30 3 * * * find /opt/backups -name '*.sql.gz' -mtime +14 -delete
```

**Restore** (replaces the current data):

```bash
gunzip -c /opt/backups/collab-YYYY-MM-DD.sql.gz | docker compose exec -T db psql -U collab collab
```

Backups stay on the same VPS, so copy one elsewhere from time to time. If a brand has full access to its customers, backups contain customer data: protect them, and remember that a contact deleted today stays in the old backups until they expire.

## Troubleshooting

Almost every problem shows up in `docker compose logs app --tail 100`.

| Symptom | Likely cause | Fix |
|---|---|---|
| The browser says the certificate is not safe | DNS hasn't propagated or the Cloudflare cloud is orange | Make the cloud grey, check with `nslookup` and wait five minutes. |
| `404 page not found` | Traefik doesn't see the app | Check that `COMPOSE_FILE` has no `#` and that `TRAEFIK_NETWORK` is right, then `docker compose up -d`. |
| The build stops with `Killed` | Not enough memory | Create swap (below) and build again. |
| `Falta la variable de entorno` in the log | Incomplete `.env` | Fill in the variable it names and run `docker compose up -d`. |
| `Tienda Nube no está conectada` | Empty `TN_STORE_ID` or `TN_ACCESS_TOKEN` | Fill in both and run `docker compose up -d`. |
| `Tienda Nube 401` in the log | Wrong token or missing permission | Create another token (step 4). |
| Caddy doesn't start: port 80 in use | The VPS already has a proxy | Use path A in step 5. |
| `Demasiados intentos` when logging in | More than 10 attempts in 15 minutes | Wait 15 minutes. |
| n8n receives 401 | The `X-Internal-Key` differs from `.env` | Copy `INTERNAL_API_KEY` again. |
| *Gastos* says data is missing | A payment method without a rate, or orders where Tienda Nube doesn't report the shipping cost | Fill in the rate or the average cost per shipment in **Admin › Gastos y comisiones**. Right after an update, wait a few minutes: the order history reloads by itself. |
| The *Clientes* screen is empty | Orders without an identified buyer | See the count in **Admin › Sincronización**. If it stays at 0, give the custom app read access to **Clientes** and use **Recargar todo el histórico**. |

To create 2 GB of swap:

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile
mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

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

Tests: `npm test`. With `DATABASE_URL` pointing to the seeded database, it also runs the brand isolation, customer permission and expenses tests.

Prototype without a backend: `npm run build:demo -w frontend` builds `frontend/dist-demo/` with fake data computed in the browser.

## Code structure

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
  src/services/costs*.ts         expenses by type and fee rates
  src/routes/*.ts                auth, dashboard, admin, webhooks, OAuth, internal (n8n)
  src/scripts/                   create-admin, seed-demo, sync-now
  test/                          tests (privacy, customers and permissions, expenses, webhook signature, isolation, report recipients)
frontend/src/
  pages/                         Resumen, Productos, Ventas, Clientes, Inventario, Perfil, admin/*
  components/                    layout, filters, charts
  api/demo.ts                    simulated backend for the prototype
n8n/relatorio-semanal.workflow.json
deploy/                          Caddyfile and Traefik override
docker-compose.yml, Dockerfile   production containers
.env.example                     template for the settings
docs/img/                        screenshots for this file (made-up data)
```

## Suggested next steps

- Check the discount rule against a few real orders right after the first load (compare with the Tienda Nube admin).
- Visits and conversion per product (the public API doesn't provide page views; they could come from GA4 or Tienda Nube statistics).
- Password recovery by email (today the admin resets it).
- Comparison with the category (e.g. "your brand is X% of body care sales") without exposing other brands' numbers.
- Copy the daily backups outside the VPS automatically (for example, to Google Drive with n8n).
