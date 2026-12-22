-- Destinatarios del reporte semanal por marca: correos extra (no necesitan acceso al panel)
-- y si se envía también a los usuarios activos de la marca.
ALTER TABLE brands ADD COLUMN report_emails text[] NOT NULL DEFAULT '{}';
ALTER TABLE brands ADD COLUMN report_to_users boolean NOT NULL DEFAULT true;
