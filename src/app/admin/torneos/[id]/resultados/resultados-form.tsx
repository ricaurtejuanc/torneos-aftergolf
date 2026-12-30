"use client";

import { useActionState, useRef, useState } from "react";
import { Download, Plus, Upload, X } from "lucide-react";
import { guardarResultados } from "./actions";
import { filaVacia, type EstadoJuego, type FilaResultado } from "./fila-resultado";
import {
  buscarCategoria,
  etiquetaCategoriaClasificacion,
  ordenCategoria,
  type OpcionCategoria,
} from "@/lib/resultados/categorias";
import type { CategoriaClasificacionPdf, FormatoPuntuacion } from "@/types/database";

const ETIQUETA_ESTADO: Record<EstadoJuego, string> = {
  "": "Normal",
  retirado: "Retirado",
  no_presentado: "No presentado",
};

function estadoDesdeTexto(texto: string): EstadoJuego {
  const normalizado = texto.trim().toLowerCase();
  if (normalizado === "retirado") return "retirado";
  if (normalizado === "no presentado" || normalizado === "no_presentado") return "no_presentado";
  return "";
}


/**
 * Posición de cada jugador dentro de su categoría de publicación a partir de
 * su puntuación: más puntos stableford primero, menos golpes primero en el
 * resto de formatos. En empate decide el hándicap: el más bajo gana en
 * stableford, el más alto en el resto. Solo un empate exacto (misma
 * puntuación y mismo hándicap) comparte posición. Retirados, no presentados
 * o sin puntuación se quedan sin posición.
 *
 * Una categoría en la que nadie tiene puntuación todavía (por ejemplo, filas
 * que vienen de un PDF/foto con solo el puesto) no entra en `categoriasConPuntuacion`:
 * ahí se respeta la posición escrita a mano.
 */
function calcularPosiciones(
  filas: FilaResultado[],
  columna: "puntos" | "golpes",
): { posiciones: Map<number, number>; categoriasConPuntuacion: Set<string> } {
  const stableford = columna === "puntos";
  const grupos = new Map<string, FilaResultado[]>();
  for (const f of filas) {
    const grupo = grupos.get(f.categoria);
    if (grupo) grupo.push(f);
    else grupos.set(f.categoria, [f]);
  }

  const posiciones = new Map<number, number>();
  const categoriasConPuntuacion = new Set<string>();

  for (const [categoria, grupo] of grupos) {
    const clasificables = grupo
      .map((f) => {
        const hcpRaw = parseFloat(f.handicap.replace(",", "."));
        return {
          fila: f,
          valor: parseFloat(f[columna].replace(",", ".")),
          handicap: Number.isNaN(hcpRaw) ? null : hcpRaw,
        };
      })
      .filter((f) => f.fila.estadoJuego === "" && !Number.isNaN(f.valor));
    if (clasificables.length === 0) continue;
    categoriasConPuntuacion.add(categoria);

    clasificables.sort((a, b) => {
      const diferencia = stableford ? b.valor - a.valor : a.valor - b.valor;
      if (diferencia !== 0) return diferencia;
      // Sin hándicap conocido, pierde el desempate frente a quien sí lo
      // tiene (no se puede aplicar la regla sin ese dato).
      const hcpA = a.handicap ?? (stableford ? Infinity : -Infinity);
      const hcpB = b.handicap ?? (stableford ? Infinity : -Infinity);
      return stableford ? hcpA - hcpB : hcpB - hcpA;
    });

    let posicionActual = 0;
    let valorAnterior: number | null = null;
    let handicapAnterior: number | null = null;
    clasificables.forEach((c, indice) => {
      const empatado = valorAnterior === c.valor && handicapAnterior === c.handicap;
      if (!empatado) {
        posicionActual = indice + 1;
        valorAnterior = c.valor;
        handicapAnterior = c.handicap;
      }
      posiciones.set(c.fila.key, posicionActual);
    });
  }

  return { posiciones, categoriasConPuntuacion };
}

export function ResultadosForm({
  torneoId,
  formatoPuntuacion,
  filasIniciales,
  hayPremios,
  premiosAcumulables,
  publicada,
  categorias,
}: {
  torneoId: string;
  /** Las categorías del torneo: las únicas en las que se puede clasificar. */
  categorias: OpcionCategoria[];
  formatoPuntuacion: FormatoPuntuacion;
  filasIniciales: FilaResultado[];
  /** La clasificación guardada está publicada (visible en la web). */
  publicada: boolean;
  /** El torneo tiene premios de categoría en su cuadro de honor. */
  hayPremios: boolean;
  premiosAcumulables: boolean;
}) {
  const [filas, setFilas] = useState<FilaResultado[]>(
    filasIniciales.length > 0 ? filasIniciales : [filaVacia({ categoria: categorias[0].clave })],
  );
  const [mensajeXls, setMensajeXls] = useState<string | null>(null);
  const inputXlsRef = useRef<HTMLInputElement>(null);

  const guardarBorrador = guardarResultados.bind(null, torneoId, false);
  const publicarResultados = guardarResultados.bind(null, torneoId, true);

  const [estadoBorrador, dispatchBorrador, pendingBorrador] = useActionState(guardarBorrador, {
    ok: false,
    error: null,
  });
  const [estadoPublicar, dispatchPublicar, pendingPublicar] = useActionState(
    publicarResultados,
    { ok: false, error: null },
  );

  function actualizarFila(
    key: number,
    campo: "posicion" | "nombreMostrado" | "licenciaFederativa" | "handicap" | "puntos" | "golpes",
    valor: string,
  ) {
    setFilas((prev) => prev.map((f) => (f.key === key ? { ...f, [campo]: valor } : f)));
  }

  function actualizarCategoria(key: number, categoria: CategoriaClasificacionPdf) {
    setFilas((prev) => prev.map((f) => (f.key === key ? { ...f, categoria } : f)));
  }

  const columnaPrincipal = formatoPuntuacion === "stableford" ? "puntos" : "golpes";
  const nombreColumnaXls = columnaPrincipal === "puntos" ? "puntos Stableford" : "golpes";

  // El orden se genera solo: en cuanto una categoría tiene puntuaciones, la
  // posición sale de ellas y no se escribe a mano.
  const { posiciones, categoriasConPuntuacion } = calcularPosiciones(filas, columnaPrincipal);
  const posicionAutomatica = (fila: FilaResultado) => categoriasConPuntuacion.has(fila.categoria);
  const posicionDe = (fila: FilaResultado) =>
    posicionAutomatica(fila)
      ? posiciones.has(fila.key)
        ? String(posiciones.get(fila.key))
        : ""
      : fila.posicion;

  // Exporta la tabla actual a un XLS para rellenarlo fuera de la app (ej.
  // en el campo, sin buena conexión) y volver a subirlo con "Subir XLS".
  async function descargarXls() {
    const XLSX = await import("xlsx");
    const datos = filas.map((fila) => ({
      id_torneo: torneoId,
      posición: posicionDe(fila),
      categoría: etiquetaCategoriaClasificacion(fila.categoria),
      nombre: fila.nombreMostrado,
      licencia: fila.licenciaFederativa,
      handicap: fila.handicap,
      [nombreColumnaXls]: fila[columnaPrincipal],
      estado: ETIQUETA_ESTADO[fila.estadoJuego],
    }));
    const hoja = XLSX.utils.json_to_sheet(datos);
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, "Resultados");
    XLSX.writeFile(libro, `resultados-${torneoId}.xlsx`);
  }

  // Sube un XLS (descargado con "Descargar XLS" y rellenado, o hecho a
  // mano con las mismas columnas) y actualiza la tabla: las filas que
  // coinciden por licencia se actualizan, las que no existen se añaden.
  // No se borra ninguna fila que no aparezca en el archivo.
  async function subirXls(archivo: File) {
    setMensajeXls(null);
    try {
      const XLSX = await import("xlsx");
      const buffer = await archivo.arrayBuffer();
      const libro = XLSX.read(buffer, { type: "array" });
      const hoja = libro.Sheets[libro.SheetNames[0]];
      if (!hoja) throw new Error("El archivo no tiene ninguna hoja.");
      const filasXls = XLSX.utils.sheet_to_json<Record<string, unknown>>(hoja);

      const leerTexto = (fila: Record<string, unknown>, ...claves: string[]) => {
        for (const clave of claves) {
          const valor = fila[clave];
          if (valor != null && String(valor).trim() !== "") return String(valor).trim();
        }
        return "";
      };

      let idsDistintos = false;
      let actualizadas = 0;
      let anadidas = 0;

      setFilas((prev) => {
        const siguiente = [...prev];
        for (const filaXls of filasXls) {
          const idTorneoFila = leerTexto(filaXls, "id_torneo");
          if (idTorneoFila && idTorneoFila !== torneoId) idsDistintos = true;

          const licencia = leerTexto(filaXls, "licencia");
          const nombre = leerTexto(filaXls, "nombre");
          const handicap = leerTexto(filaXls, "handicap");
          const puntos = leerTexto(filaXls, nombreColumnaXls);
          const posicion = leerTexto(filaXls, "posición", "posicion");
          const estadoTexto = leerTexto(filaXls, "estado");
          const categoriaTexto = leerTexto(filaXls, "categoría", "categoria");
          // Solo una categoría del torneo; si el XLS trae otra, se ignora.
          const categoria = buscarCategoria(categoriaTexto, categorias)?.clave ?? null;
          if (!licencia && !nombre) continue;

          const indiceExistente = licencia
            ? siguiente.findIndex(
                (f) => f.licenciaFederativa.trim().toUpperCase() === licencia.toUpperCase(),
              )
            : -1;

          if (indiceExistente !== -1) {
            siguiente[indiceExistente] = {
              ...siguiente[indiceExistente],
              nombreMostrado: nombre || siguiente[indiceExistente].nombreMostrado,
              handicap: handicap || siguiente[indiceExistente].handicap,
              [columnaPrincipal]: puntos || siguiente[indiceExistente][columnaPrincipal],
              posicion: posicion || siguiente[indiceExistente].posicion,
              estadoJuego: estadoTexto
                ? estadoDesdeTexto(estadoTexto)
                : siguiente[indiceExistente].estadoJuego,
              categoria: categoria ?? siguiente[indiceExistente].categoria,
            };
            actualizadas++;
          } else {
            siguiente.push(
              filaVacia({
                nombreMostrado: nombre,
                licenciaFederativa: licencia,
                handicap,
                [columnaPrincipal]: puntos,
                posicion,
                estadoJuego: estadoDesdeTexto(estadoTexto),
                categoria: categoria ?? categorias[0].clave,
              }),
            );
            anadidas++;
          }
        }
        // Tras importar, la tabla se reordena por posición ascendente (sin
        // posición asignada, o no numérica, va al final).
        siguiente.sort((a, b) => {
          const posA = parseInt(a.posicion, 10);
          const posB = parseInt(b.posicion, 10);
          const valorA = Number.isNaN(posA) ? Infinity : posA;
          const valorB = Number.isNaN(posB) ? Infinity : posB;
          return valorA - valorB;
        });
        return siguiente;
      });

      const avisoTorneo = idsDistintos
        ? " Ojo: alguna fila del archivo tenía un id_torneo distinto al de este torneo."
        : "";
      setMensajeXls(
        `Actualizado desde el XLS: ${actualizadas} fila(s) actualizada(s), ${anadidas} nueva(s).${avisoTorneo}`,
      );
    } catch (err) {
      setMensajeXls(
        `No se pudo leer el archivo: ${err instanceof Error ? err.message : "formato no reconocido"}.`,
      );
    }
  }

  // Las filas se reparten en una tabla por categoría de publicación (más
  // fácil de rellenar y de leer que una lista plana con todos los
  // inscritos). El encabezado de cada tabla solo se muestra si hay más de
  // una categoría en uso: con todo en "Categoría única" no aporta nada.
  const grupos: { categoria: CategoriaClasificacionPdf; filas: FilaResultado[] }[] = Object.entries(
    filas.reduce<Partial<Record<CategoriaClasificacionPdf, FilaResultado[]>>>((acc, fila) => {
      (acc[fila.categoria] ??= []).push(fila);
      return acc;
    }, {}),
  )
    .map(([categoria, filasGrupo]) => ({
      categoria: categoria as CategoriaClasificacionPdf,
      filas: filasGrupo ?? [],
    }))
    .sort((a, b) => ordenCategoria(a.categoria, categorias) - ordenCategoria(b.categoria, categorias));
  const hayVariasCategorias = grupos.length > 1;

  // Viene del servidor: guardar o publicar revalida la página, así que tras
  // cada acción refleja el estado real.
  const estaPublicada = publicada;
  const filasSinResultado = filas.filter(
    (f) => !f.estadoJuego && !f.puntos.trim() && !f.golpes.trim() && !f.posicion.trim(),
  ).length;

  return (
    <form className="card-ajag flex flex-col gap-5 p-5">
      <p
        className={`w-fit rounded-full px-3 py-1 text-xs font-medium ${
          estaPublicada ? "bg-ajag-verde-700 text-white" : "bg-ajag-gris-100 text-ajag-verde-900"
        }`}
      >
        {estaPublicada
          ? "Publicada: visible en la web. Puedes corregirla y publicar los cambios, o volver a borrador."
          : "Borrador: no visible en la web hasta que la publiques."}
      </p>
      {estaPublicada ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ajag-oro-500 bg-ajag-oro-500/10 px-4 py-3 text-sm text-ajag-oro-700">
          <span className="flex-1">
            ¿Hay que corregir algo o falta algún jugador? Vuelve a borrador: la clasificación deja
            de verse en la web y conservas la tabla tal cual para editarla.
          </span>
          <button
            type="submit"
            formAction={dispatchBorrador}
            disabled={pendingBorrador || pendingPublicar}
            className="rounded-full border border-ajag-oro-700 bg-white px-4 py-1.5 text-xs font-semibold text-ajag-oro-700 hover:bg-ajag-oro-500/20 disabled:opacity-60"
          >
            {pendingBorrador ? "Guardando..." : "Volver a borrador"}
          </button>
        </div>
      ) : null}
      {filasSinResultado > 0 ? (
        <p className="text-sm text-ajag-gris-500">
          {filasSinResultado === 1
            ? "1 jugador todavía sin resultado: complétalo en la tabla."
            : `${filasSinResultado} jugadores todavía sin resultado: complétalos en la tabla.`}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={descargarXls}
          className="flex w-fit items-center gap-1.5 rounded-full border border-ajag-verde-700 px-3 py-1.5 text-sm font-medium text-ajag-verde-700 hover:bg-ajag-verde-50"
        >
          <Download size={15} /> Descargar XLS
        </button>
        <button
          type="button"
          onClick={() => inputXlsRef.current?.click()}
          className="flex w-fit items-center gap-1.5 rounded-full border border-ajag-verde-700 px-3 py-1.5 text-sm font-medium text-ajag-verde-700 hover:bg-ajag-verde-50"
        >
          <Upload size={15} /> Subir XLS
        </button>
        <input
          ref={inputXlsRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => {
            const archivo = e.target.files?.[0];
            if (archivo) subirXls(archivo);
            e.target.value = "";
          }}
        />
      </div>
      <p className="-mt-3 text-xs text-ajag-gris-500">
        &quot;Descargar XLS&quot; exporta la tabla actual (id_torneo, posición, categoría,
        nombre, licencia, handicap, {nombreColumnaXls}, estado) para rellenarla fuera de la
        app; &quot;Subir XLS&quot; vuelve a leerla y actualiza cada fila por licencia (añade
        las que no existan todavía). Deja una celda en blanco para no tocar ese dato al
        subirlo.
      </p>
      <p className="-mt-3 text-xs text-ajag-gris-500">
        La categoría de cada jugador decide en qué pestaña se ve su puesto en la
        clasificación pública. Solo se puede elegir entre las categorías del torneo (
        {categorias.map((c) => c.etiqueta).join(", ")}); se cambian en la ficha del torneo,
        en Premios.
      </p>
      {mensajeXls ? <p className="-mt-3 text-xs text-ajag-verde-700">{mensajeXls}</p> : null}

      {grupos.map((grupo) => (
        <div key={grupo.categoria}>
          {hayVariasCategorias ? (
            <p className="mb-2 text-sm font-medium text-ajag-verde-900">
              {etiquetaCategoriaClasificacion(grupo.categoria)}
            </p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-ajag-gris-100 text-xs uppercase text-ajag-gris-500">
                <tr>
                  <th className="py-2 pr-2">Pos.</th>
                  <th className="py-2 pr-2">Jugador</th>
                  <th className="py-2 pr-2">Licencia</th>
                  <th className="py-2 pr-2">Hcp</th>
                  <th className="py-2 pr-2">Categoría</th>
                  <th className="py-2 pr-2">
                    {columnaPrincipal === "puntos" ? "Puntos" : "Golpes"}
                  </th>
                  <th className="py-2 pr-2">Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {grupo.filas.map((fila) => (
                  <tr key={fila.key} className="border-b border-ajag-gris-100 last:border-0">
                    <td className="py-1.5 pr-2">
                      {/* readOnly (nunca disabled): la posición tiene que
                          enviarse con el resto de columnas de la fila. */}
                      <input
                        name="posicion"
                        type="number"
                        min={1}
                        value={posicionDe(fila)}
                        readOnly={posicionAutomatica(fila)}
                        title={posicionAutomatica(fila) ? "Se calcula sola a partir de la puntuación" : undefined}
                        onChange={(e) => actualizarFila(fila.key, "posicion", e.target.value)}
                        className="w-16 rounded-lg border border-ajag-gris-200 px-2 py-1.5 text-sm outline-none focus:border-ajag-verde-600 read-only:border-transparent read-only:bg-ajag-verde-50 read-only:font-semibold read-only:text-ajag-verde-900"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        name="nombre_mostrado"
                        value={fila.nombreMostrado}
                        onChange={(e) =>
                          actualizarFila(fila.key, "nombreMostrado", e.target.value)
                        }
                        required
                        className="w-full min-w-[10rem] rounded-lg border border-ajag-gris-200 px-2 py-1.5 text-sm outline-none focus:border-ajag-verde-600"
                      />
                      <input
                        type="hidden"
                        name="inscripcion_id"
                        value={fila.inscripcionId ?? ""}
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        name="licencia_federativa"
                        value={fila.licenciaFederativa}
                        onChange={(e) =>
                          actualizarFila(fila.key, "licenciaFederativa", e.target.value)
                        }
                        className="w-28 rounded-lg border border-ajag-gris-200 px-2 py-1.5 text-sm outline-none focus:border-ajag-verde-600"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        name="handicap"
                        type="number"
                        step="0.1"
                        value={fila.handicap}
                        onChange={(e) => actualizarFila(fila.key, "handicap", e.target.value)}
                        className="w-16 rounded-lg border border-ajag-gris-200 px-2 py-1.5 text-sm outline-none focus:border-ajag-verde-600"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <select
                        name="categoria"
                        value={fila.categoria}
                        onChange={(e) =>
                          actualizarCategoria(fila.key, e.target.value as CategoriaClasificacionPdf)
                        }
                        className="rounded-lg border border-ajag-gris-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-ajag-verde-600"
                      >
                        {categorias.map((c) => (
                          <option key={c.clave} value={c.clave}>
                            {c.etiqueta}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5 pr-2">
                      <input
                        name={columnaPrincipal}
                        type="number"
                        step="0.1"
                        value={fila[columnaPrincipal]}
                        readOnly={fila.estadoJuego !== ""}
                        onChange={(e) => actualizarFila(fila.key, columnaPrincipal, e.target.value)}
                        className="w-20 rounded-lg border border-ajag-gris-200 px-2 py-1.5 text-sm outline-none focus:border-ajag-verde-600 read-only:bg-ajag-gris-100"
                      />
                      <input
                        type="hidden"
                        name={columnaPrincipal === "puntos" ? "golpes" : "puntos"}
                        value=""
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <select
                        name="estado_juego"
                        value={fila.estadoJuego}
                        onChange={(e) => {
                          const nuevoEstado = e.target.value as FilaResultado["estadoJuego"];
                          setFilas((prev) =>
                            prev.map((f) => {
                              if (f.key !== fila.key) return f;
                              // Un retirado/no presentado no ha completado la
                              // vuelta: en stableford eso son 0 puntos (en
                              // golpes no hay un equivalente sensato, se deja
                              // en blanco). Al volver a "Normal" se limpia el
                              // 0 puesto automáticamente para no dejarlo
                              // colado si era un valor real.
                              const puntosForzados =
                                nuevoEstado !== "" && columnaPrincipal === "puntos" ? "0" : f.puntos;
                              const puntosLimpios =
                                nuevoEstado === "" && f.puntos === "0" ? "" : puntosForzados;
                              return { ...f, estadoJuego: nuevoEstado, puntos: puntosLimpios };
                            }),
                          );
                        }}
                        className="rounded-lg border border-ajag-gris-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-ajag-verde-600"
                      >
                        <option value="">Normal</option>
                        <option value="retirado">Retirado</option>
                        <option value="no_presentado">No presentado</option>
                      </select>
                    </td>
                    <td className="py-1.5">
                      <button
                        type="button"
                        aria-label="Quitar fila"
                        onClick={() => setFilas((prev) => prev.filter((f) => f.key !== fila.key))}
                        className="text-ajag-gris-500 hover:text-ajag-rojo-600"
                      >
                        <X size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => setFilas((prev) => [...prev, filaVacia({ categoria: categorias[0].clave })])}
          className="flex w-fit items-center gap-1 text-sm font-medium text-ajag-verde-700 hover:underline"
        >
          <Plus size={16} /> Añadir fila
        </button>
      </div>
      <p className="-mt-3 text-xs text-ajag-gris-500">
        Solo tienes que escribir {columnaPrincipal === "puntos" ? "los puntos Stableford" : "los golpes"}: la
        posición de cada jugador dentro de su categoría se calcula sola. En empates gana el hándicap{" "}
        {columnaPrincipal === "puntos" ? "más bajo" : "más alto"}; los retirados, no presentados o sin
        puntuación quedan sin posición.
      </p>

      <label className="flex items-start gap-2 rounded-xl bg-ajag-verde-50 px-4 py-3 text-sm text-ajag-verde-900">
        <input
          type="checkbox"
          name="avisar_participantes"
          // Marcado solo la primera vez: al corregir y volver a publicar no
          // se repite el aviso salvo que se marque a mano.
          defaultChecked={!publicada}
          className="mt-0.5 accent-ajag-verde-700"
        />
        <span>
          <span className="font-medium">Avisar por email a los participantes</span>
          <span className="block text-xs text-ajag-gris-500">
            Al publicar, se envía un email a los inscritos confirmados con el enlace a la
            clasificación.
          </span>
        </span>
      </label>

      {hayPremios ? (
        <label className="flex items-start gap-2 rounded-xl bg-ajag-verde-50 px-4 py-3 text-sm text-ajag-verde-900">
          <input type="hidden" name="premios_opcion" value="1" />
          <input
            type="checkbox"
            name="premios_acumulables"
            defaultChecked={premiosAcumulables}
            className="mt-0.5 accent-ajag-verde-700"
          />
          <span>
            <span className="font-medium">Premios acumulables</span>
            <span className="block text-xs text-ajag-gris-500">
              Marcado, un jugador puede ganar varios premios del cuadro de honor. Desmarcado, solo
              uno: el siguiente premio pasa al siguiente clasificado, en el orden en que están las
              categorías del torneo. Se aplica al publicar; los ganadores que elijas a mano no se
              tocan.
            </span>
          </span>
        </label>
      ) : null}

      {estadoBorrador.error ? (
        <p className="text-sm text-ajag-rojo-600">{estadoBorrador.error}</p>
      ) : null}
      {estadoPublicar.error ? (
        <p className="text-sm text-ajag-rojo-600">{estadoPublicar.error}</p>
      ) : null}
      {estadoBorrador.ok ? (
        <p className="text-sm text-ajag-verde-700">Borrador guardado.</p>
      ) : null}
      {estadoPublicar.ok ? (
        <p className="text-sm text-ajag-verde-700">Clasificación publicada.</p>
      ) : null}
      {estadoPublicar.aviso ? (
        <p className={`text-sm ${estadoPublicar.aviso.ok ? "text-ajag-verde-700" : "text-ajag-rojo-600"}`}>
          {estadoPublicar.aviso.mensaje}
        </p>
      ) : null}

      <div className="flex gap-3">
        <button
          type="submit"
          formAction={dispatchBorrador}
          disabled={pendingBorrador || pendingPublicar}
          className="rounded-xl border border-ajag-verde-700 px-5 py-2.5 text-sm font-medium text-ajag-verde-700 transition hover:bg-ajag-verde-50 disabled:opacity-60"
        >
          {pendingBorrador ? "Guardando..." : estaPublicada ? "Volver a borrador" : "Guardar borrador"}
        </button>
        <button
          type="submit"
          formAction={dispatchPublicar}
          disabled={pendingBorrador || pendingPublicar}
          className="rounded-xl bg-ajag-verde-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-ajag-verde-600 disabled:opacity-60"
        >
          {pendingPublicar ? "Publicando..." : estaPublicada ? "Publicar cambios" : "Publicar clasificación"}
        </button>
      </div>
    </form>
  );
}
