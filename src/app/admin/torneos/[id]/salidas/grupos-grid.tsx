"use client";

import { useOptimistic, useState, useTransition, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  GripVertical,
  Plus,
  Search,
  Trash2,
  Users,
  Wand2,
  X,
} from "lucide-react";
import {
  moverBloque,
  autocompletarPorHandicap,
  actualizarGrupoSalida,
  anadirGrupoSalida,
  eliminarGrupoSalida,
  ordenarGruposPorHora,
} from "./actions";
import { formarBloques } from "@/lib/salidas/generar";

export interface JugadorEnGrupoVista {
  inscripcionId: string;
  nombre: string;
  handicap: number | null;
  sexo: string | null;
  licenciaFederativa: string | null;
  juegaConLicencias: string[];
  conflictoJuegaCon: boolean;
  conflictoDetalle: string | null;
}

export interface GrupoVista {
  id: string;
  numeroGrupo: number;
  hoyoSalida: number;
  horaSalida: string | null;
}

const HOYOS = Array.from({ length: 18 }, (_, i) => i + 1);
const TIPO_ARRASTRE = "application/x-ajag-jugadores";
const MAX_POR_GRUPO = 4;

type Reparto = { porGrupo: Record<string, JugadorEnGrupoVista[]>; sinAsignar: JugadorEnGrupoVista[] };

/** Mueve unos jugadores a un grupo (o a "sin asignar" con null), en local. */
function moverEnReparto(reparto: Reparto, ids: string[], destino: string | null): Reparto {
  const quitar = new Set(ids);
  const movidos: JugadorEnGrupoVista[] = [];
  const recoger = (lista: JugadorEnGrupoVista[]) =>
    lista.filter((j) => {
      if (!quitar.has(j.inscripcionId)) return true;
      movidos.push({ ...j, conflictoJuegaCon: false, conflictoDetalle: null });
      return false;
    });
  const porGrupo = Object.fromEntries(
    Object.entries(reparto.porGrupo).map(([g, lista]) => [g, recoger(lista)]),
  );
  const sinAsignar = recoger(reparto.sinAsignar);
  if (destino == null) sinAsignar.push(...movidos);
  else porGrupo[destino] = [...(porGrupo[destino] ?? []), ...movidos];
  return { porGrupo, sinAsignar };
}

/**
 * Cuadro de salidas editable a mano: se arrastra a cada jugador (o a un
 * bloque de los que quieren jugar juntos) al grupo que se quiera, cada
 * grupo tiene su tee de salida y su hora, y se pueden añadir y quitar
 * grupos. En móvil, donde arrastrar no siempre funciona, queda el selector
 * de cada jugador.
 */
export function GruposGrid({
  torneoId,
  grupos,
  jugadoresPorGrupo,
  sinAsignar,
  nombresPorLicencia,
  horaPorDefecto,
}: {
  torneoId: string;
  grupos: GrupoVista[];
  jugadoresPorGrupo: Record<string, JugadorEnGrupoVista[]>;
  sinAsignar: JugadorEnGrupoVista[];
  nombresPorLicencia: Record<string, string>;
  /** Hora propuesta para un grupo nuevo (la del último grupo + 10 min, o la del torneo). */
  horaPorDefecto: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [busqueda, setBusqueda] = useState("");
  const [destinoActivo, setDestinoActivo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nuevoHoyo, setNuevoHoyo] = useState("1");
  const [nuevaHora, setNuevaHora] = useState(horaPorDefecto ?? "");
  // Tras añadir un grupo, la hora propuesta para el siguiente avanza.
  const [horaPropuesta, setHoraPropuesta] = useState(horaPorDefecto);
  if (horaPorDefecto !== horaPropuesta) {
    setHoraPropuesta(horaPorDefecto);
    setNuevaHora(horaPorDefecto ?? "");
  }

  // Al soltar, el jugador cambia de grupo al instante; el servidor confirma
  // después (y recalcula los avisos de "jugar con").
  const [reparto, aplicarMovimiento] = useOptimistic<Reparto, { ids: string[]; destino: string | null }>(
    { porGrupo: jugadoresPorGrupo, sinAsignar },
    (actual, { ids, destino }) => moverEnReparto(actual, ids, destino),
  );

  function nombreDeLicencia(licencia: string): string {
    return nombresPorLicencia[licencia] ?? licencia;
  }

  // Junta en un mismo bloque a quienes se han pedido jugar juntos, para
  // poder asignarlos todos al mismo grupo de una vez en vez de uno a uno.
  const bloques = formarBloques(reparto.sinAsignar);
  // Por nombre o por licencia, sin importar mayúsculas, tildes ni espacios.
  const textoBusqueda = normalizarBusqueda(busqueda);
  const bloquesFiltrados = bloques.filter((bloque) =>
    bloque.some(
      (j) =>
        normalizarBusqueda(j.nombre).includes(textoBusqueda) ||
        normalizarBusqueda(j.licenciaFederativa ?? "").replace(/\s/g, "").includes(textoBusqueda.replace(/\s/g, "")),
    ),
  );

  const conflictos = grupos
    .flatMap((g) => reparto.porGrupo[g.id] ?? [])
    .filter((j) => j.conflictoJuegaCon);

  function mover(ids: string[], destino: string | null) {
    if (ids.length === 0) return;
    setError(null);
    startTransition(async () => {
      aplicarMovimiento({ ids, destino });
      await moverBloque(torneoId, ids, destino);
      router.refresh();
    });
  }

  function ejecutar(accion: () => Promise<{ ok: boolean; error?: string | null }>) {
    setError(null);
    startTransition(async () => {
      const r = await accion();
      if (!r.ok && r.error) setError(r.error);
      router.refresh();
    });
  }

  // ── Arrastrar y soltar ──
  function alEmpezarArrastre(e: DragEvent, ids: string[]) {
    e.dataTransfer.setData(TIPO_ARRASTRE, JSON.stringify(ids));
    e.dataTransfer.setData("text/plain", ids.join(","));
    e.dataTransfer.effectAllowed = "move";
  }
  function zonaSoltar(destino: string | null) {
    const clave = destino ?? "sin-asignar";
    return {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TIPO_ARRASTRE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (destinoActivo !== clave) setDestinoActivo(clave);
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDestinoActivo(null);
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        setDestinoActivo(null);
        try {
          const ids = JSON.parse(e.dataTransfer.getData(TIPO_ARRASTRE)) as string[];
          mover(ids, destino);
        } catch {
          // Algo que no es un jugador (un texto, un archivo): se ignora.
        }
      },
    };
  }
  const resaltado = (clave: string) =>
    destinoActivo === clave ? "ring-2 ring-ajag-verde-600 ring-offset-2" : "";

  const selectorGrupo = (valorActual: string, ids: string[], textoVacio?: string) => (
    <select
      disabled={pending}
      value={valorActual}
      onChange={(e) => mover(ids, e.target.value === "" ? null : e.target.value)}
      aria-label="Mover a grupo"
      className="rounded-lg border border-ajag-gris-200 bg-white px-2 py-1 text-xs outline-none print:hidden"
    >
      {textoVacio ? (
        <option value="__" disabled>
          {textoVacio}
        </option>
      ) : null}
      {grupos.map((g) => (
        <option key={g.id} value={g.id}>
          Grupo {g.numeroGrupo} · Tee {g.hoyoSalida}
        </option>
      ))}
      {textoVacio ? null : <option value="">Sin asignar</option>}
    </select>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="card-ajag flex flex-wrap items-center justify-between gap-3 p-4 print:hidden">
        <p className="text-sm text-ajag-verde-900">
          <strong>Arrastra</strong> a cada jugador al grupo que quieras. Cambia el tee y la hora de
          cada grupo en su cabecera, y añade o quita grupos libremente.
        </p>
        <button
          type="button"
          disabled={pending || grupos.length < 2}
          onClick={() => ejecutar(() => ordenarGruposPorHora(torneoId))}
          className="flex items-center gap-1.5 rounded-full border border-ajag-gris-200 px-3 py-1.5 text-xs font-medium text-ajag-verde-900 hover:bg-ajag-verde-50 disabled:opacity-50"
        >
          <ArrowDownWideNarrow size={13} /> Ordenar grupos por hora
        </button>
      </div>

      {error ? <p className="text-sm text-ajag-rojo-600 print:hidden">{error}</p> : null}

      {conflictos.length > 0 ? (
        <div className="card-ajag border-ajag-oro-500 bg-ajag-oro-500/10 p-4 print:hidden">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-ajag-oro-700">
            <AlertTriangle size={16} /> {conflictos.length} conflicto
            {conflictos.length > 1 ? "s" : ""} de &quot;jugar con&quot; sin resolver
          </p>
          <ul className="space-y-1 text-sm text-ajag-verde-900">
            {conflictos.map((c) => (
              <li key={c.inscripcionId}>{c.conflictoDetalle}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3 print:gap-2">
        {grupos.map((grupo) => {
          const jugadores = reparto.porGrupo[grupo.id] ?? [];
          const lleno = jugadores.length > MAX_POR_GRUPO;
          return (
            <div
              key={grupo.id}
              {...zonaSoltar(grupo.id)}
              className={`card-ajag p-4 transition print:break-inside-avoid print:border print:border-ajag-gris-200 print:shadow-none ${resaltado(grupo.id)}`}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="font-display text-sm font-semibold text-ajag-verde-900">
                  Grupo {grupo.numeroGrupo}
                  <span
                    className={`ml-2 text-xs font-normal ${lleno ? "text-ajag-rojo-600" : "text-ajag-gris-500"}`}
                  >
                    {jugadores.length}/{MAX_POR_GRUPO}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Eliminar grupo ${grupo.numeroGrupo}`}
                  onClick={() => {
                    if (
                      jugadores.length === 0 ||
                      confirm(
                        `¿Eliminar el grupo ${grupo.numeroGrupo}? Sus ${jugadores.length} jugadores vuelven a "Sin asignar".`,
                      )
                    ) {
                      ejecutar(() => eliminarGrupoSalida(torneoId, grupo.id));
                    }
                  }}
                  className="text-ajag-gris-500 hover:text-ajag-rojo-600 disabled:opacity-50 print:hidden"
                >
                  <Trash2 size={15} />
                </button>
              </div>

              <div className="mb-3 flex items-center gap-2 text-xs text-ajag-gris-500 print:hidden">
                <label className="flex items-center gap-1">
                  Tee
                  <select
                    disabled={pending}
                    value={grupo.hoyoSalida}
                    onChange={(e) =>
                      ejecutar(() =>
                        actualizarGrupoSalida(torneoId, grupo.id, e.target.value, grupo.horaSalida ?? ""),
                      )
                    }
                    className="rounded-lg border border-ajag-gris-200 bg-white px-1.5 py-1 text-xs text-ajag-verde-900 outline-none"
                  >
                    {HOYOS.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  Hora
                  <input
                    type="time"
                    disabled={pending}
                    defaultValue={grupo.horaSalida?.slice(0, 5) ?? ""}
                    key={grupo.horaSalida ?? "sin-hora"}
                    onBlur={(e) => {
                      if (e.target.value !== (grupo.horaSalida?.slice(0, 5) ?? "")) {
                        const valor = e.target.value;
                        ejecutar(() => actualizarGrupoSalida(torneoId, grupo.id, grupo.hoyoSalida, valor));
                      }
                    }}
                    className="rounded-lg border border-ajag-gris-200 bg-white px-1.5 py-1 text-xs text-ajag-verde-900 outline-none"
                  />
                </label>
              </div>
              <p className="mb-2 hidden text-xs text-ajag-gris-500 print:block">
                {grupo.horaSalida
                  ? `Hora ${grupo.horaSalida.slice(0, 5)} · Hoyo ${grupo.hoyoSalida}`
                  : `Hoyo ${grupo.hoyoSalida}`}
              </p>

              <ul className="flex min-h-12 flex-col gap-2">
                {jugadores.map((j) => (
                  <li
                    key={j.inscripcionId}
                    draggable={!pending}
                    onDragStart={(e) => alEmpezarArrastre(e, [j.inscripcionId])}
                    className={`cursor-grab rounded-lg border px-3 py-2 text-sm active:cursor-grabbing ${
                      j.conflictoJuegaCon
                        ? "border-ajag-oro-500 bg-ajag-oro-500/10"
                        : "border-ajag-gris-100 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1 font-medium text-ajag-verde-900">
                        <GripVertical size={14} className="shrink-0 text-ajag-gris-500 print:hidden" />
                        {j.nombre}
                      </span>
                      {j.conflictoJuegaCon ? (
                        <AlertTriangle size={14} className="shrink-0 text-ajag-oro-700" />
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <span className="text-xs text-ajag-gris-500">Hcp {j.handicap ?? "—"}</span>
                      {selectorGrupo(grupo.id, [j.inscripcionId])}
                    </div>
                  </li>
                ))}
                {jugadores.length === 0 ? (
                  <li className="rounded-lg border border-dashed border-ajag-gris-200 px-3 py-3 text-center text-xs text-ajag-gris-500">
                    Arrastra aquí a los jugadores
                  </li>
                ) : null}
              </ul>
            </div>
          );
        })}

        <div className="card-ajag flex flex-col justify-center gap-3 border-dashed p-4 print:hidden">
          <p className="font-display text-sm font-semibold text-ajag-verde-900">Añadir grupo</p>
          <div className="flex items-center gap-2 text-xs text-ajag-gris-500">
            <label className="flex items-center gap-1">
              Tee
              <select
                value={nuevoHoyo}
                onChange={(e) => setNuevoHoyo(e.target.value)}
                className="rounded-lg border border-ajag-gris-200 bg-white px-1.5 py-1 text-xs text-ajag-verde-900 outline-none"
              >
                {HOYOS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1">
              Hora
              <input
                type="time"
                value={nuevaHora}
                onChange={(e) => setNuevaHora(e.target.value)}
                className="rounded-lg border border-ajag-gris-200 bg-white px-1.5 py-1 text-xs text-ajag-verde-900 outline-none"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={pending}
            onClick={() => ejecutar(() => anadirGrupoSalida(torneoId, nuevoHoyo, nuevaHora))}
            className="flex w-fit items-center gap-1.5 rounded-full bg-ajag-verde-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-ajag-verde-600 disabled:opacity-60"
          >
            <Plus size={13} /> Añadir grupo
          </button>
        </div>
      </div>

      <div {...zonaSoltar(null)} className={`card-ajag p-4 transition print:hidden ${resaltado("sin-asignar")}`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-sm font-semibold text-ajag-verde-900">
            Sin asignar ({reparto.sinAsignar.length})
          </p>
          {reparto.sinAsignar.length > 0 ? (
            <button
              type="button"
              disabled={pending || grupos.length === 0}
              onClick={() => ejecutar(() => autocompletarPorHandicap(torneoId).then((r) => ({ ok: r.ok })))}
              className="flex items-center gap-1.5 rounded-full bg-ajag-verde-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-ajag-verde-600 disabled:opacity-60"
            >
              <Wand2 size={13} />
              {pending ? "Guardando..." : "Autocompletar por hándicap"}
            </button>
          ) : null}
        </div>

        {reparto.sinAsignar.length === 0 ? (
          <p className="rounded-lg border border-dashed border-ajag-gris-200 px-3 py-3 text-center text-xs text-ajag-gris-500">
            Todos los jugadores tienen grupo. Arrastra aquí a un jugador para quitarlo de su grupo.
          </p>
        ) : (
          <>
            <p className="mb-3 text-xs text-ajag-gris-500">
              Arrastra cada jugador a su grupo (los que quieren jugar juntos se mueven en bloque).
              &quot;Autocompletar por hándicap&quot; rellena los huecos que queden con el resto.
            </p>
            <div className="relative mb-3">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ajag-gris-500"
              />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por nombre o licencia..."
                className="w-full rounded-lg border border-ajag-gris-200 bg-white py-2 pl-9 pr-8 text-sm outline-none focus:border-ajag-verde-600"
              />
              {busqueda ? (
                <button
                  type="button"
                  aria-label="Borrar filtro"
                  onClick={() => setBusqueda("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ajag-gris-500 hover:text-ajag-rojo-600"
                >
                  <X size={15} />
                </button>
              ) : null}
            </div>
            {bloquesFiltrados.length === 0 ? (
              <p className="py-2 text-center text-xs text-ajag-gris-500">
                Ningún jugador sin asignar coincide con &quot;{busqueda}&quot;.
              </p>
            ) : null}
            <ul className="grid items-start gap-2 sm:grid-cols-2">
              {bloquesFiltrados.map((bloque) =>
                bloque.length > 1 ? (
                  <li
                    key={bloque.map((j) => j.inscripcionId).join("-")}
                    draggable={!pending}
                    onDragStart={(e) => alEmpezarArrastre(e, bloque.map((j) => j.inscripcionId))}
                    className="cursor-grab rounded-lg border border-ajag-oro-500 bg-ajag-oro-500/10 px-3 py-2 text-sm active:cursor-grabbing"
                  >
                    <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ajag-oro-700">
                      <GripVertical size={14} /> <Users size={13} /> Quieren jugar juntos
                    </div>
                    <ul className="mb-2 space-y-0.5">
                      {bloque.map((j) => (
                        <li key={j.inscripcionId} className="flex items-center justify-between">
                          <span className="font-medium text-ajag-verde-900">{j.nombre}</span>
                          <span className="text-xs text-ajag-gris-500">
                            Hcp {j.handicap ?? "—"}
                            {j.licenciaFederativa ? ` · Lic. ${j.licenciaFederativa}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {selectorGrupo(
                      "__",
                      bloque.map((j) => j.inscripcionId),
                      `Asignar los ${bloque.length} a...`,
                    )}
                  </li>
                ) : (
                  bloque.map((j) => (
                    <li
                      key={j.inscripcionId}
                      draggable={!pending}
                      onDragStart={(e) => alEmpezarArrastre(e, [j.inscripcionId])}
                      className="flex cursor-grab items-center justify-between gap-2 rounded-lg border border-ajag-gris-100 bg-white px-3 py-2 text-sm active:cursor-grabbing"
                    >
                      <div className="flex items-start gap-1">
                        <GripVertical size={14} className="mt-0.5 shrink-0 text-ajag-gris-500" />
                        <div>
                          <span className="font-medium text-ajag-verde-900">{j.nombre}</span>
                          <span className="ml-2 text-xs text-ajag-gris-500">
                            Hcp {j.handicap ?? "—"}
                            {j.licenciaFederativa ? ` · Lic. ${j.licenciaFederativa}` : ""}
                            {j.juegaConLicencias.length > 0
                              ? ` · quiere jugar con: ${j.juegaConLicencias.map(nombreDeLicencia).join(", ")}`
                              : ""}
                          </span>
                        </div>
                      </div>
                      {selectorGrupo("__", [j.inscripcionId], "Asignar a...")}
                    </li>
                  ))
                ),
              )}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

function normalizarBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}
