"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioAdmin } from "@/lib/auth";
import { obtenerOrganizadorIdActual } from "@/lib/data/organizador";
import { promoverDeListaEspera, promoverSiguienteAutomatico } from "@/lib/data/lista-espera";
import { avisarInscripcionesCanceladas, limpiarNotaCancelacion } from "@/lib/data/cancelaciones";
import { createAdminClient } from "@/lib/supabase/admin";
import { obtenerOrganizadorPorId } from "@/lib/data/organizador";
import { inscribirManualmente, leerSexo } from "@/lib/data/inscripcion-manual";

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

export type FilaInscripcionManual = {
  nombre: string;
  apellidos: string;
  licencia: string;
  handicap: string;
  sexo: string;
  email: string;
  telefono: string;
  socio: boolean;
  pagado: boolean;
  juegaCon: string;
};

export type ResultadoFilaManual = { fila: number; nombre: string; ok: boolean; mensaje: string };

export type EstadoInscripcionManualForm = {
  ok: boolean;
  error: string | null;
  resultados?: ResultadoFilaManual[];
};

const MAX_FILAS_EXCEL = 300;

/**
 * El organizador inscribe a uno o varios jugadores (formulario o Excel):
 * los que se apuntan por WhatsApp, por teléfono o en el club. Ver
 * src/lib/data/inscripcion-manual.ts.
 */
export async function inscribirJugadoresManual(
  torneoId: string,
  filas: FilaInscripcionManual[],
  opciones: { forzarPlaza: boolean; enviarEmail: boolean },
): Promise<EstadoInscripcionManualForm> {
  const usuarioAdmin = await getUsuarioAdmin();
  if (!usuarioAdmin) return { ok: false, error: "No autorizado." };
  if (filas.length === 0) return { ok: false, error: "No hay ningún jugador que inscribir." };
  if (filas.length > MAX_FILAS_EXCEL) {
    return { ok: false, error: `Como máximo ${MAX_FILAS_EXCEL} jugadores por archivo.` };
  }

  const supabase = await createClient();
  const organizadorIdActual = await obtenerOrganizadorIdActual();
  const { data: torneo } = await supabase
    .from("torneos")
    .select("id, nombre, fecha, slug, organizador_id, cupo_maximo, precio_cents, precio_socio_cents, modo_pago")
    .eq("id", torneoId)
    .maybeSingle();
  // Solo torneos del organizador de este admin.
  if (!torneo || torneo.organizador_id !== organizadorIdActual) {
    return { ok: false, error: "Torneo no encontrado." };
  }

  const admin = createAdminClient();
  const organizador = await obtenerOrganizadorPorId(supabase, torneo.organizador_id);
  const resultados: ResultadoFilaManual[] = [];

  for (const [i, fila] of filas.entries()) {
    const nombre = fila.nombre.trim();
    const apellidos = fila.apellidos.trim();
    const etiqueta = `${nombre} ${apellidos}`.trim() || `Fila ${i + 1}`;
    const handicapTexto = fila.handicap.trim().replace(",", ".");
    const handicap = handicapTexto ? Number(handicapTexto) : null;
    const email = fila.email.trim();

    if (!nombre || !apellidos) {
      resultados.push({ fila: i + 1, nombre: etiqueta, ok: false, mensaje: "Faltan nombre o apellidos." });
      continue;
    }
    if (handicapTexto && (handicap == null || Number.isNaN(handicap))) {
      resultados.push({ fila: i + 1, nombre: etiqueta, ok: false, mensaje: "El hándicap no es un número." });
      continue;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      resultados.push({ fila: i + 1, nombre: etiqueta, ok: false, mensaje: "El email no es válido." });
      continue;
    }

    const r = await inscribirManualmente(
      admin,
      torneo,
      {
        nombre,
        apellidos,
        licencia: fila.licencia.trim() || null,
        email: email || null,
        telefono: fila.telefono.trim() || null,
        sexo: leerSexo(fila.sexo),
        handicap,
        esSocio: fila.socio,
        juegaCon: fila.juegaCon
          .split(/[,;\s]+/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 3),
      },
      {
        pagado: fila.pagado,
        forzarPlaza: opciones.forzarPlaza,
        enviarEmail: opciones.enviarEmail,
        adminUserId: usuarioAdmin.id,
        organizador,
      },
    );
    resultados.push({
      fila: i + 1,
      nombre: etiqueta,
      ok: r.ok,
      mensaje: r.ok
        ? r.estado === "confirmada"
          ? "Inscrito y confirmado."
          : r.estado === "pendiente_pago"
            ? "Inscrito, pendiente de pago."
            : "Cupo lleno: apuntado a la lista de espera."
        : r.error,
    });
  }

  revalidatePath(`/admin/torneos/${torneoId}/inscritos`);
  revalidatePath(`/admin/torneos/${torneoId}/pagos`);
  revalidatePath(`/admin/pedidos`);
  revalidatePath(`/torneos/${torneo.slug}`);
  const correctas = resultados.filter((r) => r.ok).length;
  return {
    ok: correctas > 0,
    error: correctas === 0 ? "No se ha inscrito a nadie: revisa los errores." : null,
    resultados,
  };
}
