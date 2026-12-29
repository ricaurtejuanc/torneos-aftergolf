"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioAdmin } from "@/lib/auth";
import { obtenerOrganizadorIdActual } from "@/lib/data/organizador";
import { promoverDeListaEspera, promoverSiguienteAutomatico } from "@/lib/data/lista-espera";
import { avisarInscripcionesCanceladas, limpiarNotaCancelacion } from "@/lib/data/cancelaciones";

// Marca la inscripción como cancelada (no la borra): el jugador avisó que
// no puede ir. torneos_cupo excluye "cancelada" del recuento, así que la
// plaza queda libre automáticamente sin tocar nada más.
export async function cancelarInscripcion(inscripcionId: string, notaOrganizador?: string) {
  const admin = await getUsuarioAdmin();
  if (!admin) return;

  const supabase = await createClient();
  const organizadorIdActual = await obtenerOrganizadorIdActual();

  const { data: inscripcionRaw } = await supabase
    .from("inscripciones")
    .select("torneo_id, torneos(organizador_id)")
    .eq("id", inscripcionId)
    .maybeSingle();
  const inscripcion = inscripcionRaw as unknown as {
    torneo_id: string;
    torneos: { organizador_id: string | null } | null;
  } | null;

  if (
    !inscripcion ||
    (organizadorIdActual && inscripcion.torneos?.organizador_id !== organizadorIdActual)
  ) {
    return;
  }

  const nota = limpiarNotaCancelacion(notaOrganizador);
  await supabase
    .from("inscripciones")
    .update({ estado: "cancelada", nota_cancelacion: nota })
    .eq("id", inscripcionId);
  await avisarInscripcionesCanceladas(supabase, [inscripcionId], nota);
  await promoverSiguienteAutomatico(supabase, inscripcion.torneo_id);

  revalidatePath(`/admin/torneos/${inscripcion.torneo_id}/inscritos`);
}

// Da la plaza recién liberada (o cualquiera disponible) a un jugador
// concreto de la lista de espera, a elección del admin — alternativa a
// dejar que lista_espera_automatica lo haga sola por orden de llegada.
export async function darPlazaListaEspera(inscripcionId: string) {
  const admin = await getUsuarioAdmin();
  if (!admin) return;

  const supabase = await createClient();
  const organizadorIdActual = await obtenerOrganizadorIdActual();

  const { data: inscripcionRaw } = await supabase
    .from("inscripciones")
    .select("torneo_id, torneos(organizador_id)")
    .eq("id", inscripcionId)
    .maybeSingle();
  const inscripcion = inscripcionRaw as unknown as {
    torneo_id: string;
    torneos: { organizador_id: string | null } | null;
  } | null;

  if (
    !inscripcion ||
    (organizadorIdActual && inscripcion.torneos?.organizador_id !== organizadorIdActual)
  ) {
    return;
  }

  await promoverDeListaEspera(supabase, inscripcionId);

  revalidatePath(`/admin/torneos/${inscripcion.torneo_id}/inscritos`);
}
