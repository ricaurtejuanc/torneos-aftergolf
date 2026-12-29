"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioAdmin } from "@/lib/auth";
import { extraerFilasPdf } from "@/lib/resultados/extraer-pdf";
import { recalcularClasificacionGlobal } from "@/lib/clasificacion/recalcular";
import { leerPremiosDesdeFormData, leerPremiosHoyoDesdeFormData } from "@/lib/premios";
import { obtenerInscritosConfirmadosParaResultados } from "@/lib/data/resultados";
import { categoriasDeClasificacion } from "@/lib/resultados/categorias";
import type { CategoriaClasificacionPdf } from "@/types/database";
import { participantesDesdeClasificacion, sugerirGanadores } from "@/lib/premios/sugerir-ganadores";
import { avisarParticipantes } from "@/lib/data/avisos";

export type EstadoDocumento = { ok: boolean; error: string | null };

export async function subirDocumento(
  torneoId: string,
  storagePath: string,
  nombreArchivo: string,
  esPdf: boolean,
  categoria: CategoriaClasificacionPdf,
): Promise<EstadoDocumento> {
  const admin = await getUsuarioAdmin();
  if (!admin) return { ok: false, error: "No autorizado." };
  const supabase = await createClient();

  // Solo las categorías que se definieron en el torneo.
  const { data: torneoCategorias } = await supabase
    .from("torneos")
    .select("premios")
    .eq("id", torneoId)
    .maybeSingle();
  if (!categoriasDeClasificacion(torneoCategorias?.premios).some((c) => c.clave === categoria)) {
    return { ok: false, error: "Esa categoría no es de este torneo." };
  }

  let filasExtraidas: unknown = { filas: [], texto: "" };
  if (esPdf) {
    try {
      const { data: blob, error: errorDescarga } = await supabase.storage
        .from("resultados-pdf")
        .download(storagePath);
      if (errorDescarga || !blob) throw errorDescarga ?? new Error("Descarga vacía");
      const buffer = Buffer.from(await blob.arrayBuffer());
      const { textoCompleto, filas } = await extraerFilasPdf(buffer);
      filasExtraidas = { filas, texto: textoCompleto };
    } catch {
      // Si el PDF no se puede leer (escaneado como imagen, formato raro...)
      // seguimos adelante: el admin siempre puede rellenar a mano.
      filasExtraidas = { filas: [], texto: "" };
    }
  }

  const { error } = await supabase.from("resultados_pdf_uploads").insert({
    torneo_id: torneoId,
    storage_path: storagePath,
    nombre_archivo: nombreArchivo,
    mapeo_columnas: {},
    filas_extraidas: filasExtraidas,
    categoria,
    estado: "preview",
    subido_por: admin.id,
  });

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/admin/torneos/${torneoId}/resultados`);
  return { ok: true, error: null };
}

export type EstadoResultados = {
  ok: boolean;
  error: string | null;
  /** Resultado del aviso por email a los participantes, si se pidió. */
  aviso?: { ok: boolean; mensaje: string } | null;
};

export async function guardarResultados(
  torneoId: string,
  publicar: boolean,
  _prevState: EstadoResultados,
  formData: FormData,
): Promise<EstadoResultados> {
  const admin = await getUsuarioAdmin();
  if (!admin) return { ok: false, error: "No autorizado." };

  const inscripcionIds = formData.getAll("inscripcion_id").map((v) => String(v));
  const nombres = formData.getAll("nombre_mostrado").map((v) => String(v).trim());
  const licencias = formData.getAll("licencia_federativa").map((v) => String(v).trim());
  const handicaps = formData.getAll("handicap").map((v) => String(v).trim());
  const posiciones = formData.getAll("posicion").map((v) => String(v).trim());
  const puntos = formData.getAll("puntos").map((v) => String(v).trim());
  const golpes = formData.getAll("golpes").map((v) => String(v).trim());
  const estadosJuego = formData.getAll("estado_juego").map((v) => String(v).trim() || null);
  const categorias = formData.getAll("categoria").map((v) => String(v).trim());

  const supabase = await createClient();

  const { data: torneo } = await supabase
    .from("torneos")
    .select("id, liga_pool_id, slug, formato_puntuacion, premios, premios_ganadores, premios_acumulables, premios_auto_claves")
    .eq("id", torneoId)
    .maybeSingle();
  if (!torneo) return { ok: false, error: "Torneo no encontrado." };

  // Solo las categorías que se definieron en el torneo: cualquier otra (un
  // formulario abierto antes de cambiar las categorías del torneo) pasa a
  // la primera.
  const clavesCategoria = new Set(categoriasDeClasificacion(torneo.premios).map((c) => c.clave));
  const categoriaPorDefecto = categoriasDeClasificacion(torneo.premios)[0].clave;

  const filas = nombres
    .map((nombre, i) => ({
      torneo_id: torneoId,
      jugador_id: null as string | null,
      inscripcion_id: inscripcionIds[i] || null,
      nombre_mostrado: nombre,
      licencia_federativa: licencias[i] || null,
      handicap: handicaps[i] ? Number(handicaps[i].replace(",", ".")) : null,
      posicion: posiciones[i] ? parseInt(posiciones[i], 10) : null,
      puntos: puntos[i] ? Number(puntos[i].replace(",", ".")) : null,
      golpes: golpes[i] ? Number(golpes[i].replace(",", ".")) : null,
      estado_juego: estadosJuego[i] || null,
      estado: publicar ? "publicado" : "preview",
      // Esta tabla la rellena el admin fila a fila a mano: sí cuenta como
      // la clasificación general publicada del torneo (a diferencia de los
      // puestos generados solo para puntuar la liga).
      es_clasificacion_general: true,
      categoria: clavesCategoria.has(categorias[i]) ? categorias[i] : categoriaPorDefecto,
    }))
    .filter((f) => f.nombre_mostrado);

  if (inscripcionIds.length > 0) {
    const { data: inscritos } = await supabase
      .from("inscripciones")
      .select("id, jugador_id")
      .in("id", inscripcionIds.filter(Boolean));
    const jugadorPorInscripcion = new Map((inscritos ?? []).map((i) => [i.id, i.jugador_id]));
    for (const fila of filas) {
      if (fila.inscripcion_id) {
        fila.jugador_id = jugadorPorInscripcion.get(fila.inscripcion_id) ?? null;
      }
    }
  }

  await supabase.from("resultados").delete().eq("torneo_id", torneoId);

  if (filas.length > 0) {
    const { error } = await supabase.from("resultados").insert(filas);
    if (error) return { ok: false, error: error.message };
  }

  // Opción "Premios acumulables" de la clasificación (solo viene si el
  // torneo tiene premios de categoría).
  const premiosAcumulables =
    formData.get("premios_opcion") === "1"
      ? formData.get("premios_acumulables") === "on"
      : torneo.premios_acumulables;

  // Al publicar la clasificación, el cuadro de honor se rellena solo con los
  // ganadores que se deducen de ella (categorías por hándicap, damas...).
  // Los que rellenó la plataforma antes (premios_auto_claves) se recalculan
  // con la opción vigente; los que eligió el organizador a mano no se tocan.
  // Los premios por hoyo quedan para elegirlos a mano.
  if (publicar && torneo.premios.length > 0) {
    const autoAnteriores = new Set(torneo.premios_auto_claves ?? []);
    const manuales = Object.fromEntries(
      Object.entries(torneo.premios_ganadores).filter(([clave]) => !autoAnteriores.has(clave)),
    );
    const confirmados = await obtenerInscritosConfirmadosParaResultados(torneoId);
    const sugeridos = sugerirGanadores({
      premios: torneo.premios,
      stableford: torneo.formato_puntuacion === "stableford",
      actuales: manuales,
      acumulables: premiosAcumulables,
      participantes: participantesDesdeClasificacion(
        filas,
        confirmados,
        torneo.formato_puntuacion === "stableford",
      ),
    });
    await supabase
      .from("torneos")
      .update({
        premios_acumulables: premiosAcumulables,
        premios_ganadores: { ...manuales, ...sugeridos },
        premios_auto_claves: Object.keys(sugeridos),
      })
      .eq("id", torneoId);
  } else if (premiosAcumulables !== torneo.premios_acumulables) {
    await supabase.from("torneos").update({ premios_acumulables: premiosAcumulables }).eq("id", torneoId);
  }

  if (publicar) {
    await supabase
      .from("resultados_pdf_uploads")
      .update({ estado: "publicado", publicado_at: new Date().toISOString() })
      .eq("torneo_id", torneoId)
      .eq("estado", "preview");
  }

  if (torneo.liga_pool_id) {
    await recalcularClasificacionGlobal(torneo.liga_pool_id);
  }

  // Aviso por email a los participantes, solo si se publica y se marcó.
  const aviso =
    publicar && formData.get("avisar_participantes") === "on"
      ? await avisarParticipantes(supabase, torneoId, "clasificacion")
      : null;

  revalidatePath(`/admin/torneos/${torneoId}/resultados`);
  revalidatePath(`/torneos`);
  revalidatePath(`/torneos/${torneo.slug}`);
  revalidatePath(`/torneos/${torneo.slug}/clasificacion`);
  return { ok: true, error: null, aviso };
}

export async function publicarDocumento(torneoId: string, documentoId: string) {
  const admin = await getUsuarioAdmin();
  if (!admin) return;

  const supabase = await createClient();
  await supabase
    .from("resultados_pdf_uploads")
    .update({ estado: "publicado", publicado_at: new Date().toISOString() })
    .eq("id", documentoId);

  const { data: torneo } = await supabase
    .from("torneos")
    .select("slug")
    .eq("id", torneoId)
    .maybeSingle();

  revalidatePath(`/admin/torneos/${torneoId}/resultados`);
  revalidatePath("/torneos");
  if (torneo) revalidatePath(`/torneos/${torneo.slug}/clasificacion`);
}

export async function despublicarDocumento(torneoId: string, documentoId: string) {
  const admin = await getUsuarioAdmin();
  if (!admin) return;

  const supabase = await createClient();
  await supabase.from("resultados_pdf_uploads").update({ estado: "preview" }).eq("id", documentoId);

  const { data: torneo } = await supabase
    .from("torneos")
    .select("slug")
    .eq("id", torneoId)
    .maybeSingle();

  revalidatePath(`/admin/torneos/${torneoId}/resultados`);
  if (torneo) revalidatePath(`/torneos/${torneo.slug}/clasificacion`);
}

export async function eliminarDocumento(torneoId: string, documentoId: string) {
  const admin = await getUsuarioAdmin();
  if (!admin) return;

  const supabase = await createClient();
  const { data: documento } = await supabase
    .from("resultados_pdf_uploads")
    .select("storage_path")
    .eq("id", documentoId)
    .eq("torneo_id", torneoId)
    .maybeSingle();
  if (!documento) return;

  await supabase.from("resultados_pdf_uploads").delete().eq("id", documentoId);
  // El archivo del bucket se borra después de la fila: si esto fallara, lo
  // que queda es un huérfano en Storage, no un documento visible sin fichero.
  await supabase.storage.from("resultados-pdf").remove([documento.storage_path]);

  const { data: torneo } = await supabase
    .from("torneos")
    .select("slug")
    .eq("id", torneoId)
    .maybeSingle();

  revalidatePath(`/admin/torneos/${torneoId}/resultados`);
  revalidatePath("/torneos");
  if (torneo) revalidatePath(`/torneos/${torneo.slug}/clasificacion`);
}

export type EstadoGanadores = { ok: boolean; error: string | null };

function leerGanadores(formData: FormData): Record<string, string[]> {
  let crudo: unknown;
  try {
    crudo = JSON.parse(String(formData.get("ganadores") ?? "{}"));
  } catch {
    return {};
  }
  if (typeof crudo !== "object" || crudo === null) return {};

  const ganadores: Record<string, string[]> = {};
  for (const [clave, valores] of Object.entries(crudo as Record<string, unknown>)) {
    if (!Array.isArray(valores)) continue;
    const nombres = valores
      .map((v) => String(v ?? "").trim())
      .filter((v): v is string => v.length > 0);
    if (nombres.length > 0) ganadores[clave] = nombres;
  }
  return ganadores;
}

export async function actualizarGanadoresPremios(
  torneoId: string,
  _prevState: EstadoGanadores,
  formData: FormData,
): Promise<EstadoGanadores> {
  const admin = await getUsuarioAdmin();
  if (!admin) return { ok: false, error: "No autorizado." };

  const ganadores = leerGanadores(formData);
  const premios = leerPremiosDesdeFormData(formData);
  const premiosHoyo = leerPremiosHoyoDesdeFormData(formData);
  // Premios que siguen con el ganador que propuso la plataforma: se quedan
  // como automáticos (se recalculan al volver a publicar); los que el
  // organizador cambió pasan a ser suyos y no se tocan más.
  let autoClaves: string[] = [];
  try {
    const crudo = JSON.parse(String(formData.get("auto_claves") ?? "[]"));
    if (Array.isArray(crudo)) {
      autoClaves = crudo.map(String).filter((clave) => clave in ganadores);
    }
  } catch {
    autoClaves = [];
  }

  const supabase = await createClient();
  const { data: torneo, error } = await supabase
    .from("torneos")
    .update({
      premios_ganadores: ganadores,
      premios,
      premios_hoyo: premiosHoyo,
      premios_auto_claves: autoClaves,
    })
    .eq("id", torneoId)
    .select("slug")
    .single();

  if (error) return { ok: false, error: error.message };

  revalidatePath(`/admin/torneos/${torneoId}/resultados`);
  if (torneo) {
    revalidatePath(`/torneos/${torneo.slug}`);
    revalidatePath(`/torneos/${torneo.slug}/clasificacion`);
  }
  return { ok: true, error: null };
}

export type EstadoPosicionesLiga = { ok: boolean; error: string | null };

function leerPosiciones(formData: FormData): Record<string, string> {
  let crudo: unknown;
  try {
    crudo = JSON.parse(String(formData.get("posiciones") ?? "{}"));
  } catch {
    return {};
  }
  if (typeof crudo !== "object" || crudo === null) return {};

  const posiciones: Record<string, string> = {};
  for (const [posicion, inscripcionId] of Object.entries(crudo as Record<string, unknown>)) {
    const valor = String(inscripcionId ?? "").trim();
    if (valor) posiciones[posicion] = valor;
  }
  return posiciones;
}

/**
 * Genera la clasificación de un torneo de liga/pool a partir de los
 * ganadores de cada puesto que puntúa (según la tabla_puntos de la liga),
 * en vez de pedir la clasificación completa fila a fila. Solo toca las
 * filas de los puestos que se están asignando (crea o actualiza la del
 * jugador ganador, y "desaloja" al que ocupaba antes ese puesto si ha
 * cambiado): no borra el resto de la tabla de resultados del torneo, para
 * no perder filas ya rellenadas a mano con golpes u otros datos.
 */
export async function guardarPosicionesLiga(
  torneoId: string,
  ligaPoolId: string,
  _prevState: EstadoPosicionesLiga,
  formData: FormData,
): Promise<EstadoPosicionesLiga> {
  const admin = await getUsuarioAdmin();
  if (!admin) return { ok: false, error: "No autorizado." };

  const posiciones = leerPosiciones(formData);
  if (Object.keys(posiciones).length === 0) {
    return { ok: false, error: "Asigna al menos un puesto." };
  }

  const supabase = await createClient();

  const [{ data: torneo }, { data: liga }, confirmados, { data: existentes }] = await Promise.all([
    supabase.from("torneos").select("slug").eq("id", torneoId).maybeSingle(),
    supabase.from("ligas_pool").select("tabla_puntos").eq("id", ligaPoolId).maybeSingle(),
    obtenerInscritosConfirmadosParaResultados(torneoId),
    supabase.from("resultados").select("id, inscripcion_id, posicion").eq("torneo_id", torneoId),
  ]);
  if (!torneo) return { ok: false, error: "Torneo no encontrado." };
  if (!liga) return { ok: false, error: "Liga no encontrada." };

  const tablaPuntos = liga.tabla_puntos as Record<string, number>;
  const porInscripcion = new Map(confirmados.map((c) => [c.inscripcionId, c]));
  const filaPorInscripcion = new Map(
    (existentes ?? [])
      .filter((r): r is typeof r & { inscripcion_id: string } => r.inscripcion_id != null)
      .map((r) => [r.inscripcion_id, r]),
  );
  const posicionesNumericas = Object.keys(posiciones)
    .map((p) => parseInt(p, 10))
    .filter((n) => Number.isFinite(n));

  // Si un puesto cambia de ganador, la fila del jugador que lo ocupaba
  // antes deja de tener ese puesto (para no dejar a dos jugadores con el
  // mismo puesto), pero conserva el resto de sus datos.
  const idsADesasignar = (existentes ?? [])
    .filter(
      (r) =>
        r.posicion != null &&
        posicionesNumericas.includes(r.posicion) &&
        posiciones[String(r.posicion)] !== r.inscripcion_id,
    )
    .map((r) => r.id);
  if (idsADesasignar.length > 0) {
    const { error } = await supabase
      .from("resultados")
      .update({ posicion: null, puntos: null })
      .in("id", idsADesasignar);
    if (error) return { ok: false, error: error.message };
  }

  let filasResueltas = 0;
  for (const [posicionStr, inscripcionId] of Object.entries(posiciones)) {
    const inscrito = porInscripcion.get(inscripcionId);
    const posicion = parseInt(posicionStr, 10);
    if (!inscrito || !Number.isFinite(posicion)) continue;
    filasResueltas++;
    const puntos = tablaPuntos[posicionStr] ?? tablaPuntos.resto ?? 0;

    const filaExistente = filaPorInscripcion.get(inscripcionId);
    if (filaExistente) {
      const { error } = await supabase
        .from("resultados")
        .update({ posicion, puntos, estado: "publicado" })
        .eq("id", filaExistente.id);
      if (error) return { ok: false, error: error.message };
    } else {
      const { error } = await supabase.from("resultados").insert({
        torneo_id: torneoId,
        jugador_id: inscrito.jugadorId,
        inscripcion_id: inscrito.inscripcionId,
        nombre_mostrado: inscrito.nombreCompleto,
        licencia_federativa: inscrito.licenciaFederativa,
        handicap: inscrito.handicap,
        posicion,
        puntos,
        golpes: null,
        estado: "publicado",
        // Esta fila solo existe para puntuar en la liga: no cuenta como
        // clasificación general del torneo publicada (esa es la tabla
        // completa a mano o el PDF/foto).
        es_clasificacion_general: false,
      });
      if (error) return { ok: false, error: error.message };
    }
  }

  if (filasResueltas === 0) return { ok: false, error: "No se pudo resolver ningún puesto." };

  await recalcularClasificacionGlobal(ligaPoolId);

  revalidatePath(`/admin/torneos/${torneoId}/resultados`);
  revalidatePath("/torneos");
  revalidatePath(`/torneos/${torneo.slug}/clasificacion`);
  return { ok: true, error: null };
}
