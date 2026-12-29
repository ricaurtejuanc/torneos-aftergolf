import type { SupabaseClient } from "@supabase/supabase-js";
import { enviarEmailInscripcionCancelada } from "@/lib/email";
import { obtenerOrganizadorPorId } from "@/lib/data/organizador";

/** Longitud máxima de la nota de cancelación que escribe el organizador. */
export const MAX_NOTA_CANCELACION = 500;

export function limpiarNotaCancelacion(nota: string | null | undefined): string | null {
  const limpia = (nota ?? "").trim().slice(0, MAX_NOTA_CANCELACION);
  return limpia || null;
}

type InscripcionAvisada = {
  id: string;
  jugadores: { nombre: string; email: string | null } | null;
  torneos: { nombre: string; fecha: string; organizador_id: string | null } | null;
};

/**
 * Avisa por email a cada jugador de las inscripciones canceladas, con la
 * nota del organizador si la hay. Es la única vía por la que un invitado
 * (sin cuenta, sin /cuenta) se entera de la cancelación y de la nota.
 */
export async function avisarInscripcionesCanceladas(
  supabase: SupabaseClient,
  inscripcionIds: string[],
  nota: string | null,
): Promise<void> {
  if (inscripcionIds.length === 0) return;
  const { data } = await supabase
    .from("inscripciones")
    .select("id, jugadores(nombre, email), torneos(nombre, fecha, organizador_id)")
    .in("id", inscripcionIds);

  const inscripciones = (data ?? []) as unknown as InscripcionAvisada[];
  const organizador = await obtenerOrganizadorPorId(
    supabase,
    inscripciones[0]?.torneos?.organizador_id ?? null,
  );

  for (const insc of inscripciones) {
    if (!insc.jugadores?.email || !insc.torneos) continue;
    await enviarEmailInscripcionCancelada({
      destinatario: insc.jugadores.email,
      nombre: insc.jugadores.nombre,
      torneoNombre: insc.torneos.nombre,
      torneoFecha: insc.torneos.fecha,
      nota,
      organizador,
    });
  }
}
