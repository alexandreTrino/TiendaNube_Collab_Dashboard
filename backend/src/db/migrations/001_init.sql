-- Esquema inicial del Collab Dashboard.
-- Regla de oro: aquí NO se guardan datos personales del cliente final
-- (nombre, email, teléfono, dirección, documento). Solo estado/ciudad de envío.

CREATE TABLE brands (
  id                  serial PRIMARY KEY,
  name                text NOT NULL,
  slug                text NOT NULL UNIQUE,
  -- Valor del campo "Marca" del producto en Tienda Nube (se compara en minúsculas).
  tn_brand_name       text NOT NULL,
  logo_url            text,
  description         text,
  contact_name        text,
  contact_email       text,
  -- Comisión de Paradise sobre la venta neta (0.30 = 30%). NULL = no aplica.
  commission_rate     numeric(5,4) CHECK (commission_rate IS NULL OR (commission_rate >= 0 AND commission_rate <= 1)),
  show_payout         boolean NOT NULL DEFAULT false,
  monthly_goal        numeric(14,2),
  low_stock_threshold int NOT NULL DEFAULT 5,
  active              boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX brands_tn_brand_name_lower ON brands (lower(tn_brand_name));

CREATE TABLE users (
  id                   serial PRIMARY KEY,
  email                text NOT NULL,
  name                 text NOT NULL,
  password_hash        text NOT NULL,
  role                 text NOT NULL CHECK (role IN ('admin', 'brand')),
  brand_id             int REFERENCES brands(id) ON DELETE CASCADE,
  active               boolean NOT NULL DEFAULT true,
  must_change_password boolean NOT NULL DEFAULT false,
  last_login_at        timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (role = 'admin' OR brand_id IS NOT NULL)
);
CREATE UNIQUE INDEX users_email_lower ON users (lower(email));

CREATE TABLE products (
  id            bigint PRIMARY KEY,           -- id del producto en Tienda Nube
  name          text NOT NULL,
  brand_raw     text,
  brand_id      int REFERENCES brands(id) ON DELETE SET NULL,
  handle        text,
  image_url     text,
  published     boolean,
  deleted       boolean NOT NULL DEFAULT false,
  tn_created_at timestamptz,
  tn_updated_at timestamptz,
  synced_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_brand ON products (brand_id);

CREATE TABLE variants (
  id                bigint PRIMARY KEY,
  product_id        bigint NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  label             text,                     -- "Aroma: Mango · Tamaño: 60ml"
  sku               text,
  price             numeric(14,2),
  promotional_price numeric(14,2),
  stock             int,                      -- NULL = stock infinito
  synced_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX variants_product ON variants (product_id);

CREATE TABLE orders (
  id                bigint PRIMARY KEY,       -- id del pedido en Tienda Nube
  number            int NOT NULL,
  status            text NOT NULL,            -- open | closed | cancelled
  payment_status    text NOT NULL,            -- pending | authorized | paid | partially_paid | refunded | partially_refunded | voided | abandoned
  currency          text NOT NULL DEFAULT 'MXN',
  created_at        timestamptz NOT NULL,
  paid_at           timestamptz,
  cancelled_at      timestamptz,
  subtotal          numeric(14,2) NOT NULL DEFAULT 0,
  discount_total    numeric(14,2) NOT NULL DEFAULT 0,
  shipping_customer numeric(14,2),
  total             numeric(14,2) NOT NULL DEFAULT 0,
  shipping_province text,
  shipping_city     text,
  storefront        text,
  coupon_codes      text[],
  tn_updated_at     timestamptz,
  synced_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_created ON orders (created_at);

CREATE TABLE order_items (
  id            bigint PRIMARY KEY,           -- id de la línea en Tienda Nube
  order_id      bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id    bigint,
  variant_id    bigint,
  brand_id      int REFERENCES brands(id) ON DELETE SET NULL,
  name          text NOT NULL,
  variant_label text,
  sku           text,
  unit_price    numeric(14,2) NOT NULL,
  quantity      int NOT NULL,
  gross         numeric(14,2) NOT NULL,       -- unit_price * quantity
  discount      numeric(14,2) NOT NULL DEFAULT 0, -- prorrateo del descuento del pedido
  net           numeric(14,2) NOT NULL        -- gross - discount
);
CREATE INDEX order_items_brand_order ON order_items (brand_id, order_id);
CREATE INDEX order_items_product ON order_items (product_id);

CREATE TABLE sync_state (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE webhook_events (
  id           bigserial PRIMARY KEY,
  event        text NOT NULL,
  resource_id  bigint,
  received_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  error        text
);
CREATE INDEX webhook_events_pending ON webhook_events (processed_at) WHERE processed_at IS NULL;

-- Credenciales obtenidas por el flujo OAuth de la app de Tienda Nube.
CREATE TABLE tn_credentials (
  id           int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  store_id     text NOT NULL,
  access_token text NOT NULL,
  scope        text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id         bigserial PRIMARY KEY,
  user_id    int REFERENCES users(id) ON DELETE SET NULL,
  action     text NOT NULL,
  meta       jsonb,
  ip         text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_user ON audit_log (user_id, created_at DESC);
