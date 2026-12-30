import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  obtenerInscritosConfirmadosParaResultados,
  type InscritoParaResultado,
} from "@/lib/data/resultados";
import { emparejarConInscritos, type FilaExtraidaPdf } from "@/lib/resultados/extraer-pdf";
import { DocumentoUploader } from "./documento-uploader";
import { ResultadosForm } from "./resultados-form";
import { filaVacia, type FilaResultado } from "./fila-resultado";
import { DocumentoActual } from "./documento-actual";
import { GanadoresPremiosForm } from "./ganadores-premios-form";
import { participantesDesdeClasificacion, sugerirGanadores } from "@/lib/premios/sugerir-ganadores";
import { PosicionesLigaForm } from "./posiciones-liga-form";
import { ClasificacionGeneralToggle } from "./clasificacion-general-toggle";
import {
  asignarCategoria,
  categoriaParaEditar,
  categoriasDeClasificacion,
  ordenCategoria,
  type OpcionCategoria,
} from "@/lib/resultados/categorias";
import type { FormatoPuntuacion, Resultado } from "@/types/database";
import { VisualizarPantalla } from "@/components/admin/visualizar-pantalla";
import { claveLicencia } from "@/lib/salidas/generar";

export const metadata: Metadata = { title: "Resultados · Admin" };

export default async function AdminResultadosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: torneo } = await supabase
    .from("torneos")
    .select(
      "id, nombre, slug, liga_pool_id, formato_puntuacion, premios, premios_hoyo, premios_ganadores, premios_acumulables, premios_auto_claves",
    )
    .eq("id", id)
    .maybeSingle();
  if (!torneo) notFound();
  // La clasificación solo admite las categorías que se definieron en el torneo.
  const categorias = categoriasDeClasificacion(torneo.premios);

  const [{ data: documentos }, confirmados, { data: resultados }] = await Promise.all([
    supabase
      .from("resultados_pdf_uploads")
      .select("*")
      .eq("torneo_id", id)
      .order("created_at", { ascending: false }),
    obtenerInscritosConfirmadosParaResultados(id),
    supabase
      .from("resultados")
      .select("*")
      .eq("torneo_id", id)
      .order("posicion", { ascending: true, nullsFirst: false }),
  ]);

  // Un torneo puede tener un documento por categoría; para autocompletar
  // cuadro de honor y puestos de liga usamos el más reciente que traiga
  // filas legibles (los ordenamos de más nuevo a más viejo).
  const documentosOrdenados = (documentos ?? [])
    .slice()
    .sort((a, b) => ordenCategoria(a.categoria, categorias) - ordenCategoria(b.categoria, categorias));
  const documentoFilasExtraidas =
    (documentos ?? [])
      .map((d) => (d.filas_extraidas as { filas?: FilaExtraidaPdf[] } | null)?.filas ?? [])
      .find((filas) => filas.length > 0) ?? [];
  // Coincidencias del PDF/foto subido por nombre con los inscritos confirmados:
  // se usan para autocompletar tanto el cuadro de honor como los puestos de
  // la liga, así el admin solo tiene que revisar en vez de rellenar a mano.
  const sugerenciasPdf =
    documentoFilasExtraidas.length > 0
      ? emparejarConInscritos(documentoFilasExtraidas, confirmados)
      : new Map<string, FilaExtraidaPdf>();
  const sugerenciasPosicion: Record<string, number> = {};
  for (const [inscripcionId, fila] of sugerenciasPdf) {
    sugerenciasPosicion[inscripcionId] = fila.posicion;
  }
  // Las posiciones ya guardadas en la tabla manual (a mano o generadas con
  // "Generar clasificación") son más fiables que una sugerencia del PDF, así
  // que mandan si existen: así el cuadro de honor también se autocompleta a
  // partir de la clasificación general, no solo de un PDF/foto subido.
  for (const r of resultados ?? []) {
    if (r.inscripcion_id && r.posicion != null) {
      sugerenciasPosicion[r.inscripcion_id] = r.posicion;
    }
  }

  // Ganadores que eligió el organizador a mano: los que rellenó la
  // plataforma (premios_auto_claves) se vuelven a calcular con la opción
  // de premios acumulables vigente.
  const autoClaves = new Set(torneo.premios_auto_claves ?? []);
  const ganadoresManuales = Object.fromEntries(
    Object.entries(torneo.premios_ganadores).filter(([clave]) => !autoClaves.has(clave)),
  );

  return (
    <div>
      <div className="mb-6">
        <Link href="/admin/torneos" className="text-sm text-ajag-gris-500 hover:underline">
          ← Torneos
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">
            Resultados
          </h1>
          <VisualizarPantalla href={`/torneos/${torneo.slug}/clasificacion`} vistaPrevia />
        </div>
      </div>

      <ClasificacionGeneralToggle
        hayDocumento={documentosOrdenados.length > 0}
        hayTabla={(resultados ?? []).length > 0}
        esDeLiga={torneo.liga_pool_id != null}
        documentoUploader={
          <div className="flex flex-col gap-4">
            <DocumentoUploader
              torneoId={id}
              categoriasSubidas={documentosOrdenados.map((d) => d.categoria)}
              categorias={categorias}
            />
            {documentosOrdenados.map((documento) => (
              <DocumentoActual key={documento.id} torneoId={id} documento={documento} />
            ))}
          </div>
        }
        tablaManual={
          <TablaResultados
            torneoId={id}
            formatoPuntuacion={torneo.formato_puntuacion}
            confirmados={confirmados}
            documentoFilasExtraidas={documentoFilasExtraidas}
            resultados={resultados ?? []}
            hayPremios={torneo.premios.length > 0}
            premiosAcumulables={torneo.premios_acumulables}
            categorias={categorias}
          />
        }
      />

      <GanadoresPremiosForm
        torneoId={id}
        premios={torneo.premios}
        premiosHoyo={torneo.premios_hoyo}
        ganadoresIniciales={ganadoresManuales}
        confirmados={confirmados}
        sugeridos={sugerirGanadores({
          premios: torneo.premios,
          stableford: torneo.formato_puntuacion === "stableford",
          actuales: ganadoresManuales,
          acumulables: torneo.premios_acumulables,
          // Con clasificación guardada, por puntos/golpes; si solo hay un
          // PDF/foto subido, por el puesto que se leyó de él.
          participantes:
            (resultados ?? []).length > 0
              ? participantesDesdeClasificacion(
                  resultados ?? [],
                  confirmados,
                  torneo.formato_puntuacion === "stableford",
                )
              : confirmados.map((c) => ({
                  nombre: c.nombreCompleto,
                  handicap: c.handicap,
                  sexo: c.sexo,
                  valor: null,
                  posicion: sugerenciasPosicion[c.inscripcionId] ?? null,
                  excluido: false,
                })),
        })}
      />

      {torneo.liga_pool_id ? (
        <PosicionesLiga
          torneoId={id}
          ligaPoolId={torneo.liga_pool_id}
          confirmados={confirmados}
          sugerenciasPosicion={sugerenciasPosicion}
          resultados={resultados ?? []}
        />
      ) : null}
    </div>
  );
}

async function PosicionesLiga({
  torneoId,
  ligaPoolId,
  confirmados,
  sugerenciasPosicion,
  resultados,
}: {
  torneoId: string;
  ligaPoolId: string;
  confirmados: InscritoParaResultado[];
  sugerenciasPosicion: Record<string, number>;
  resultados: Resultado[];
}) {
  const supabase = await createClient();
  const { data: liga } = await supabase
    .from("ligas_pool")
    .select("tabla_puntos")
    .eq("id", ligaPoolId)
    .maybeSingle();
  if (!liga) return null;

  const tablaPuntos = liga.tabla_puntos as Record<string, number>;
  const posiciones = Object.keys(tablaPuntos)
    .filter((k) => k !== "resto")
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (posiciones.length === 0) return null;

  const posicionesIniciales: Record<string, string> = {};
  for (const r of resultados) {
    if (r.posicion != null && r.inscripcion_id && posiciones.includes(r.posicion)) {
      posicionesIniciales[String(r.posicion)] = r.inscripcion_id;
    }
  }
  // Si todavía no hay resultados guardados para un puesto, usa la coincidencia
  // del PDF/foto subido (por nombre) como sugerencia de partida.
  let sugeridoDesdePdf = false;
  if (Object.keys(posicionesIniciales).length === 0) {
    for (const [inscripcionId, posicion] of Object.entries(sugerenciasPosicion)) {
      if (posiciones.includes(posicion)) {
        posicionesIniciales[String(posicion)] = inscripcionId;
        sugeridoDesdePdf = true;
      }
    }
  }

  return (
    <PosicionesLigaForm
      torneoId={torneoId}
      ligaPoolId={ligaPoolId}
      posiciones={posiciones}
      tablaPuntos={tablaPuntos}
      confirmados={confirmados}
      posicionesIniciales={posicionesIniciales}
      sugeridoDesdePdf={sugeridoDesdePdf}
    />
  );
}

function TablaResultados({
  torneoId,
  formatoPuntuacion,
  confirmados,
  documentoFilasExtraidas,
  resultados,
  categorias,
  hayPremios,
  premiosAcumulables,
}: {
  torneoId: string;
  formatoPuntuacion: FormatoPuntuacion;
  confirmados: InscritoParaResultado[];
  documentoFilasExtraidas: FilaExtraidaPdf[];
  resultados: Resultado[];
  categorias: OpcionCategoria[];
  hayPremios: boolean;
  premiosAcumulables: boolean;
}) {
  let filasIniciales: FilaResultado[];

  const sexoPorInscripcion = new Map(confirmados.map((c) => [c.inscripcionId, c.sexo]));

  if (resultados.length > 0) {
    filasIniciales = resultados.map((r) =>
      filaVacia({
        inscripcionId: r.inscripcion_id,
        nombreMostrado: r.nombre_mostrado,
        licenciaFederativa: r.licencia_federativa ?? "",
        handicap: r.handicap != null ? String(r.handicap) : "",
        posicion: r.posicion != null ? String(r.posicion) : "",
        puntos: r.puntos != null ? String(r.puntos) : "",
        golpes: r.golpes != null ? String(r.golpes) : "",
        estadoJuego: (r.estado_juego as "retirado" | "no_presentado" | null) ?? "",
        // Una categoría que ya no es del torneo (de la antigua lista fija, o
        // borrada del torneo) se pasa a la equivalente o a la que toca por
        // hándicap y sexo; una categoría del torneo nunca se pisa.
        categoria: categoriaParaEditar(
          r.categoria,
          r.handicap,
          r.inscripcion_id ? (sexoPorInscripcion.get(r.inscripcion_id) ?? null) : null,
          categorias,
        ),
      }),
    );
    // Inscritos confirmados después de guardar la clasificación (o que no
    // estaban): salen al final, sin resultado, para completarlos.
    const yaEnTabla = new Set(resultados.map((r) => r.inscripcion_id).filter(Boolean));
    const licenciasEnTabla = new Set(
      resultados.map((r) => claveLicencia(r.licencia_federativa)).filter(Boolean),
    );
    for (const c of confirmados) {
      if (yaEnTabla.has(c.inscripcionId)) continue;
      if (c.licenciaFederativa && licenciasEnTabla.has(claveLicencia(c.licenciaFederativa))) continue;
      filasIniciales.push(
        filaVacia({
          inscripcionId: c.inscripcionId,
          nombreMostrado: c.nombreCompleto,
          licenciaFederativa: c.licenciaFederativa ?? "",
          handicap: c.handicap != null ? String(c.handicap) : "",
          posicion: "",
          puntos: "",
          golpes: "",
          estadoJuego: "",
          categoria: asignarCategoria(c.handicap, c.sexo, categorias),
        }),
      );
    }
  } else {
    const sugerencias =
      documentoFilasExtraidas.length > 0
        ? emparejarConInscritos(documentoFilasExtraidas, confirmados)
        : new Map<string, FilaExtraidaPdf>();

    filasIniciales = confirmados.map((c) => {
      const sugerencia = sugerencias.get(c.inscripcionId);
      return filaVacia({
        inscripcionId: c.inscripcionId,
        nombreMostrado: c.nombreCompleto,
        licenciaFederativa: c.licenciaFederativa ?? "",
        handicap: c.handicap != null ? String(c.handicap) : "",
        posicion: sugerencia ? String(sugerencia.posicion) : "",
        puntos: sugerencia && formatoPuntuacion === "stableford" ? String(sugerencia.valor) : "",
        golpes: sugerencia && formatoPuntuacion === "medal_play" ? String(sugerencia.valor) : "",
        categoria: asignarCategoria(c.handicap, c.sexo, categorias),
      });
    });
  }

  return (
    <ResultadosForm
      torneoId={torneoId}
      formatoPuntuacion={formatoPuntuacion}
      filasIniciales={filasIniciales}
      hayPremios={hayPremios}
      premiosAcumulables={premiosAcumulables}
      publicada={resultados.length > 0 && resultados.every((r) => r.estado === "publicado")}
      categorias={categorias}
    />
  );
}
