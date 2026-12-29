-- Gastos del período: descuentos, envíos, costo por transacción de Tienda Nube y comisión del medio de pago.

-- La marca solo ve los gastos si un admin lo activa.
ALTER TABLE brands ADD COLUMN show_costs boolean NOT NULL DEFAULT false;

ALTER TABLE orders ADD COLUMN shipping_owner numeric(14,2);      -- costo del envío para la tienda; NULL = Tienda Nube no lo informó
ALTER TABLE orders ADD COLUMN pickup boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN payment_provider text;             -- "Pago Nube", "Kueski Pay"… o "Pago manual"
ALTER TABLE orders ADD COLUMN payment_method text;               -- credit_card, debit_card…
ALTER TABLE orders ADD COLUMN installments int;

-- Tienda Nube no entrega las comisiones cobradas en cada pedido: se calculan con estas tarifas, que registra un admin.
CREATE TABLE fee_rates (
  provider      text NOT NULL,
  method        text NOT NULL DEFAULT '',
  payment_rate  numeric(6,5) CHECK (payment_rate >= 0 AND payment_rate <= 1),   -- 0.0339 = 3.39%; NULL = sin registrar
  payment_fixed numeric(10,2) CHECK (payment_fixed >= 0),                       -- cargo fijo por pedido
  platform_rate numeric(6,5) CHECK (platform_rate >= 0 AND platform_rate <= 1), -- costo por transacción de Tienda Nube
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, method)
);

CREATE TABLE cost_settings (
  id                int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  vat_rate          numeric(5,4) NOT NULL DEFAULT 0.16 CHECK (vat_rate >= 0 AND vat_rate <= 1), -- IVA sobre la comisión del medio de pago
  shipping_fallback numeric(10,2) CHECK (shipping_fallback >= 0), -- costo por envío cuando Tienda Nube no lo informa; NULL = no se estima
  updated_at        timestamptz NOT NULL DEFAULT now()
);
INSERT INTO cost_settings (id) VALUES (1);
