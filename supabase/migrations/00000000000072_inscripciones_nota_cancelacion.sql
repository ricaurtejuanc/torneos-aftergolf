-- Nota del organizador al cancelar una inscripción (desde Pagos o desde
-- Inscritos). El jugador la ve en /cuenta junto a la inscripción cancelada
-- y le llega en el email de cancelación (los invitados solo la ven ahí).
-- Columna nueva en una tabla existente: conserva sus grants (ver 069).
alter table public.inscripciones add column if not exists nota_cancelacion text;
