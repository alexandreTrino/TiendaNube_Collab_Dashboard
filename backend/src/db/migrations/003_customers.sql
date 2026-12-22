-- Acceso de la marca a sus clientes. Dos niveles, ambos apagados por defecto:
--   nivel 1, customers_panel:   panel e insights, sin identificar a nadie.
--   nivel 2, customers_contact: además, nombre, correo y teléfono de quienes compraron SUS productos.
-- El nivel 2 siempre incluye el 1.
ALTER TABLE brands ADD COLUMN customers_panel boolean NOT NULL DEFAULT false;
ALTER TABLE brands ADD COLUMN customers_contact boolean NOT NULL DEFAULT false;
ALTER TABLE brands ADD CONSTRAINT brands_customers_levels CHECK (customers_panel OR NOT customers_contact);

-- Identificador seudónimo del comprador (HMAC): permite saber si alguien vuelve a comprar
-- sin guardar su correo. Se calcula en backend/src/tiendanube/customer.ts.
ALTER TABLE orders ADD COLUMN customer_key text;
CREATE INDEX orders_customer ON orders (customer_key, created_at) WHERE customer_key IS NOT NULL;

-- Datos de contacto. Solo existen filas de personas con un pedido pagado que incluye productos de
-- una marca con customers_contact. Si se quita el permiso, se borran (purgeContacts en sync.ts).
-- Nunca se guarda dirección, documento de identidad, notas ni IP.
CREATE TABLE customers (
  key               text PRIMARY KEY,
  name              text,
  email             text,
  phone             text,
  accepts_marketing boolean,           -- NULL = Tienda Nube no lo informó
  updated_at        timestamptz NOT NULL DEFAULT now()
);
