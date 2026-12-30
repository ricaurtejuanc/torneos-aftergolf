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
import { recalcularConflictosTorneo } from "@/lib/data/salidas";
import { claveLicencia } from "@/lib/salidas/generar";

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
          .map(claveLicencia)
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

export interface DatosEdicionInscrito {
  nombre: string;
  apellidos: string;
  email: string;
  telefono: string;
  licencia: string;
  handicap: string;
  sexo: string;
}

/** Licencia tal como se guarda: sin espacios y en mayúsculas. */
function normalizarLicencia(valor: string): string {
  return valor.replace(/\s+/g, "").toUpperCase();
}

/**
 * Corrige los datos de un inscrito (un email mal escrito, una licencia mal
 * puesta...). Cambia la ficha del jugador en este organizador y la foto de
 * la inscripción. Si cambia la licencia, la arrastra a sus otras
 * inscripciones y resultados que tenían la antigua, y a los "jugar con" de
 * este torneo que la apuntaban, para no romper esos enlaces. No toca el
 * email de acceso de quien tiene cuenta (eso es de Supabase Auth).
 */
export async function editarInscrito(
  inscripcionId: string,
  datos: DatosEdicionInscrito,
): Promise<{ ok: boolean; error: string | null }> {
  const usuarioAdmin = await getUsuarioAdmin();
  if (!usuarioAdmin) return { ok: false, error: "No autorizado." };

  const nombre = datos.nombre.trim();
  const apellidos = datos.apellidos.trim();
  const email = datos.email.trim().toLowerCase();
  const telefono = datos.telefono.trim();
  const licencia = normalizarLicencia(datos.licencia);
  const handicapTexto = datos.handicap.trim().replace(",", ".");
  const handicap = handicapTexto ? Number(handicapTexto) : null;
  const sexo = datos.sexo ? leerSexo(datos.sexo) : null;

  if (!nombre || !apellidos) return { ok: false, error: "Nombre y apellidos son obligatorios." };
  if (nombre.length > 100 || apellidos.length > 150) return { ok: false, error: "Nombre o apellidos demasiado largos." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "El email no es válido." };
  if (telefono.length > 30) return { ok: false, error: "El teléfono es demasiado largo." };
  if (!licencia) return { ok: false, error: "La licencia es obligatoria." };
  if (!/^[A-Z0-9-]{3,30}$/.test(licencia)) {
    return { ok: false, error: "La licencia solo puede tener letras, números y guiones (de 3 a 30)." };
  }
  if (handicap != null && (Number.isNaN(handicap) || handicap < -10 || handicap > 54)) {
    return { ok: false, error: "El hándicap debe ser un número entre -10 y 54." };
  }
  if (datos.sexo && !sexo) return { ok: false, error: "Sexo no válido." };

  const supabase = await createClient();
  const organizadorIdActual = await obtenerOrganizadorIdActual();

  const { data: inscripcionRaw } = await supabase
    .from("inscripciones")
    .select("id, torneo_id, licencia_federativa, torneos(organizador_id, slug), jugadores(id, organizador_id, licencia_federativa)")
    .eq("id", inscripcionId)
    .maybeSingle();
  const inscripcion = inscripcionRaw as unknown as {
    id: string;
    torneo_id: string;
    licencia_federativa: string | null;
    torneos: { organizador_id: string | null; slug: string } | null;
    jugadores: { id: string; organizador_id: string | null; licencia_federativa: string | null } | null;
  } | null;

  const organizadorId = inscripcion?.torneos?.organizador_id ?? null;
  if (
    !inscripcion?.jugadores ||
    !organizadorId ||
    (organizadorIdActual && organizadorId !== organizadorIdActual) ||
    inscripcion.jugadores.organizador_id !== organizadorId
  ) {
    return { ok: false, error: "No se ha encontrado la inscripción." };
  }
  const jugadorId = inscripcion.jugadores.id;
  const licenciaAnterior = inscripcion.licencia_federativa ?? inscripcion.jugadores.licencia_federativa;

  // La licencia identifica al jugador dentro del organizador: no puede ser
  // la de otra ficha (sería otra persona, o la misma con dos fichas).
  const { data: otro } = await supabase
    .from("jugadores")
    .select("id, nombre, apellidos")
    .eq("organizador_id", organizadorId)
    .ilike("licencia_federativa", licencia)
    .neq("id", jugadorId)
    .limit(1)
    .maybeSingle();
  if (otro) {
    return {
      ok: false,
      error: `La licencia ${licencia} ya es de ${`${otro.nombre} ${otro.apellidos}`.trim()} en este club.`,
    };
  }

  const { error: errorJugador } = await supabase
    .from("jugadores")
    .update({
      nombre,
      apellidos,
      email: email || null,
      telefono: telefono || null,
      licencia_federativa: licencia,
      handicap,
      sexo,
    })
    .eq("id", jugadorId)
    .eq("organizador_id", organizadorId);
  if (errorJugador) {
    console.error("editarInscrito (jugador):", errorJugador);
    return { ok: false, error: "No se han podido guardar los datos del jugador." };
  }

  const { error: errorInscripcion } = await supabase
    .from("inscripciones")
    .update({ licencia_federativa: licencia, handicap_snapshot: handicap, sexo })
    .eq("id", inscripcionId);
  if (errorInscripcion) {
    console.error("editarInscrito (inscripción):", errorInscripcion);
    return { ok: false, error: "Se ha guardado el jugador, pero no la inscripción. Vuelve a intentarlo." };
  }

  if (licenciaAnterior && licenciaAnterior !== licencia) {
    // Sus otras inscripciones y resultados con la licencia mal puesta.
    await supabase
      .from("inscripciones")
      .update({ licencia_federativa: licencia })
      .eq("jugador_id", jugadorId)
      .eq("licencia_federativa", licenciaAnterior);
    await supabase
      .from("resultados")
      .update({ licencia_federativa: licencia })
      .eq("jugador_id", jugadorId)
      .eq("licencia_federativa", licenciaAnterior);

    // Quienes pidieron jugar con él en este torneo usando la licencia
    // antigua (escrita en mayúsculas o minúsculas, con o sin espacios).
    const anterior = claveLicencia(licenciaAnterior);
    const { data: piden } = await supabase
      .from("inscripciones")
      .select("id, juega_con_licencias")
      .eq("torneo_id", inscripcion.torneo_id)
      .not("juega_con_licencias", "eq", "{}");
    await Promise.all(
      (piden ?? [])
        .filter((fila) => fila.juega_con_licencias.some((l) => claveLicencia(l) === anterior))
        .map((fila) =>
          supabase
            .from("inscripciones")
            .update({
              juega_con_licencias: [
                ...new Set(fila.juega_con_licencias.map((l) => (claveLicencia(l) === anterior ? licencia : l))),
              ],
            })
            .eq("id", fila.id),
        ),
    );
  }

  // Corregir una licencia puede resolver (o crear) un "jugar con".
  await recalcularConflictosTorneo(inscripcion.torneo_id);

  revalidatePath(`/admin/torneos/${inscripcion.torneo_id}/inscritos`);
  revalidatePath(`/admin/torneos/${inscripcion.torneo_id}/salidas`);
  revalidatePath(`/admin/torneos/${inscripcion.torneo_id}/pagos`);
  if (inscripcion.torneos?.slug) revalidatePath(`/torneos/${inscripcion.torneos.slug}`);
  return { ok: true, error: null };
}
