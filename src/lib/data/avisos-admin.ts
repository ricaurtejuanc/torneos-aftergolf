import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { obtenerOrganizadorIdActual } from "@/lib/data/organizador";

/**
 * Lo que está esperando al organizador: pagos por confirmar y consultas
 * sin leer. Se usa en el menú (contadores) y en el Inicio del panel.
 */
export const contarPendientesAdmin = cache(async () => {
  const supabase = await createClient();
  const organizadorId = await obtenerOrganizadorIdActual();

  // torneos!inner: filtrar por torneos.organizador_id exige unir la tabla.
  let pagos = supabase
    .from("pedidos_pago")
    .select("id, torneos!inner(organizador_id)", { count: "exact", head: true })
    .in("estado", ["pendiente_confirmacion", "marcado_pagado"]);
  let consultas = supabase
    .from("consultas_contacto")
    .select("id", { count: "exact", head: true })
    .eq("leido", false);
  if (organizadorId) {
    pagos = pagos.eq("torneos.organizador_id", organizadorId);
    consultas = consultas.eq("organizador_id", organizadorId);
  }

  const [{ count: pagosPendientes }, { count: consultasSinLeer }] = await Promise.all([pagos, consultas]);
  return { pagosPendientes: pagosPendientes ?? 0, consultasSinLeer: consultasSinLeer ?? 0 };
});
