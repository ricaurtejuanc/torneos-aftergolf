-- Las categorías de la clasificación son las que el organizador define en
-- cada torneo (sus categorías de premios: "Categoría Hombre" / "Categoría
-- Mujer", "Primera" / "Segunda" / "Scratch"...), no una lista fija.
--
-- `categoria` pasa del enum categoria_clasificacion_pdf a texto con el
-- nombre de la categoría del torneo. Lo ya guardado conserva su valor
-- ("primera", "segunda", "unica"...): la web lo sigue mostrando con su
-- nombre de siempre y, al editar la clasificación, lo pasa a la categoría
-- del torneo equivalente (src/lib/resultados/categorias.ts). El enum se deja
-- sin usar (no se borra: el MCP de Supabase pide confirmación para DROP).
alter table public.resultados
  alter column categoria type text using categoria::text,
  alter column categoria set default 'unica';
alter table public.resultados
  add constraint resultados_categoria_longitud check (char_length(categoria) between 1 and 120);

alter table public.resultados_pdf_uploads
  alter column categoria type text using categoria::text,
  alter column categoria set default 'unica';
alter table public.resultados_pdf_uploads
  add constraint resultados_pdf_uploads_categoria_longitud check (char_length(categoria) between 1 and 120);
