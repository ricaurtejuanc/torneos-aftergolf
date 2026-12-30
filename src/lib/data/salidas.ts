import { createClient } from "@/lib/supabase/server";
import { detectarConflictos, type JugadorParaSalida } from "@/lib/salidas/generar";

interface InscripcionConJugadorRaw {
  id: string;
  licencia_federativa: string | null;
  handicap_snapshot: number | null;
  juega_con_licencias: string[];
  jugador_id: string;
  jugadores: {
    nombre: string;
    apellidos: string;
    handicap: number | null;
    sexo: string | null;
    licencia_federativa: string | null;
  } | null;
}

export async function obtenerJugadoresConfirmados(
  torneoId: string,
): Promise<JugadorParaSalida[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("inscripciones")
    .select(
      "id, licencia_federativa, handicap_snapshot, juega_con_licencias, jugador_id, jugadores(nombre, apellidos, handicap, sexo, licencia_federativa)",
    )
    .eq("torneo_id", torneoId)
    .eq("estado", "confirmada");

  const filas = (data ?? []) as unknown as InscripcionConJugadorRaw[];

  return filas.map((insc) => {
    const jugador = insc.jugadores;
    return {
      inscripcionId: insc.id,
      jugadorId: insc.jugador_id,
      nombre: jugador ? `${jugador.nombre} ${jugador.apellidos}`.trim() : "Jugador",
      handicap: insc.handicap_snapshot ?? jugador?.handicap ?? null,
      sexo: jugador?.sexo ?? null,
      licenciaFederativa: insc.licencia_federativa ?? jugador?.licencia_federativa ?? null,
      juegaConLicencias: insc.juega_con_licencias ?? [],
    };
  });
}

/**
 * Recalcula los avisos de "jugar con" de todo el cuadro de un torneo tras
 * un cambio a mano (mover jugadores, corregir una licencia...). Solo
 * escribe las filas cuyo aviso cambia, y en paralelo: antes se reescribía
 * cada jugador uno detrás de otro y mover a alguien tardaba varios segundos.
 */
export async function recalcularConflictosTorneo(torneoId: string): Promise<void> {
  const supabase = await createClient();
  const { data: salidaRaw } = await supabase
    .from("salidas")
    .select("id, grupos_salida(id, grupo_salida_jugadores(id, inscripcion_id, conflicto_juega_con, conflicto_detalle))")
    .eq("torneo_id", torneoId)
    .maybeSingle();
  const salida = salidaRaw as unknown as { grupos_salida: unknown[] | null } | null;
  if (!salida) return;

  const grupos = (salida.grupos_salida ?? []) as {
    id: string;
    grupo_salida_jugadores: {
      id: string;
      inscripcion_id: string;
      conflicto_juega_con: boolean;
      conflicto_detalle: string | null;
    }[];
  }[];
  const confirmados = await obtenerJugadoresConfirmados(torneoId);
  const porInscripcion = new Map(confirmados.map((j) => [j.inscripcionId, j]));

  const asignados = new Set<string>();
  const gruposJugadores: JugadorParaSalida[][] = grupos.map((g) =>
    (g.grupo_salida_jugadores ?? []).flatMap((gj) => {
      const j = porInscripcion.get(gj.inscripcion_id);
      if (!j) return [];
      asignados.add(gj.inscripcion_id);
      return [j];
    }),
  );
  const sinGrupo = confirmados.filter((j) => !asignados.has(j.inscripcionId));
  const conflictos = detectarConflictos(gruposJugadores, sinGrupo);

  const cambios = grupos
    .flatMap((g) => g.grupo_salida_jugadores ?? [])
    .map((gj) => {
      const c = conflictos.get(gj.inscripcion_id) ?? { conflicto: false, detalle: null };
      return { gj, c };
    })
    .filter(({ gj, c }) => gj.conflicto_juega_con !== c.conflicto || gj.conflicto_detalle !== c.detalle);

  await Promise.all(
    cambios.map(({ gj, c }) =>
      supabase
        .from("grupo_salida_jugadores")
        .update({ conflicto_juega_con: c.conflicto, conflicto_detalle: c.detalle })
        .eq("id", gj.id),
    ),
  );
}
