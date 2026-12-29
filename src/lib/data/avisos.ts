import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { enviarEmailAvisoPublicacion } from "@/lib/email";
import { obtenerOrganizadorPorId } from "@/lib/data/organizador";
import { urlBaseActual } from "@/lib/sitio";

export type ResultadoAviso = { ok: boolean; mensaje: string };

/**
 * Avisa por email a los inscritos confirmados de un torneo de que ya están
 * publicados sus horarios de salida o su clasificación, con el enlace a esa
 * página en el dominio del organizador.
 */
export async function avisarParticipantes(
  supabase: SupabaseClient,
  torneoId: string,
  tipo: "horarios" | "clasificacion",
): Promise<ResultadoAviso> {
  const { data: torneo } = await supabase
    .from("torneos")
    .select("nombre, slug, fecha, organizador_id")
    .eq("id", torneoId)
    .maybeSingle();
  if (!torneo) return { ok: false, mensaje: "No se ha encontrado el torneo." };

  const { data: inscripciones } = await supabase
    .from("inscripciones")
    .select("jugadores(email)")
    .eq("torneo_id", torneoId)
    .eq("estado", "confirmada");
  const destinatarios = [
    ...new Set(
      ((inscripciones ?? []) as unknown as { jugadores: { email: string | null } | null }[])
        .map((i) => i.jugadores?.email?.trim().toLowerCase())
        .filter((e): e is string => Boolean(e)),
    ),
  ];
  if (destinatarios.length === 0) {
    return { ok: false, mensaje: "No hay inscritos confirmados con email a quien avisar." };
  }

  const [organizador, { data: dominio }] = await Promise.all([
    obtenerOrganizadorPorId(supabase, torneo.organizador_id),
    supabase.from("organizadores").select("dominio").eq("id", torneo.organizador_id ?? "").maybeSingle(),
  ]);
  const base = dominio?.dominio ? `https://${dominio.dominio}` : await urlBaseActual();
  const url = `${base}/torneos/${torneo.slug}/${tipo === "horarios" ? "salidas" : "clasificacion"}`;

  const { enviados, fallidos } = await enviarEmailAvisoPublicacion({
    destinatarios,
    tipo,
    torneoNombre: torneo.nombre,
    torneoFecha: torneo.fecha,
    url,
    organizador,
  });
  if (enviados === 0) {
    return { ok: false, mensaje: "No se ha podido enviar el aviso por email (revisa la configuración de correo)." };
  }
  return {
    ok: true,
    mensaje: `Aviso enviado por email a ${enviados} ${enviados === 1 ? "jugador" : "jugadores"}${fallidos ? ` (${fallidos} no se pudieron enviar)` : ""}.`,
  };
}
