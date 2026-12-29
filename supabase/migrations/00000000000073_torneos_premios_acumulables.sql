-- Opción de la clasificación: si un jugador puede ganar varios premios del
-- cuadro de honor (por defecto sí, como hasta ahora) o solo uno, pasando el
-- siguiente premio al siguiente clasificado.
--
-- premios_auto_claves: qué premios del cuadro de honor rellenó la
-- plataforma sola (claves de premios_ganadores) frente a los que eligió el
-- organizador a mano. Al volver a publicar la clasificación (o cambiar la
-- opción) solo se recalculan los automáticos; los elegidos a mano no se
-- tocan nunca.
-- Columnas nuevas en una tabla existente: conservan sus grants (ver 069).
alter table public.torneos add column if not exists premios_acumulables boolean not null default true;
alter table public.torneos add column if not exists premios_auto_claves text[] not null default '{}';
