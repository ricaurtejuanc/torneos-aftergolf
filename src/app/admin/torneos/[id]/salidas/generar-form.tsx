"use client";

import { useActionState, useState } from "react";
import { generarSalidas, type EstadoGenerarSalidas } from "./actions";
import { calcularTamanosGrupos, contarSlotsShotgun } from "@/lib/salidas/generar";
import type { ModoAsignacionSalida, ModoSalida, Salida } from "@/types/database";

const TODOS_LOS_HOYOS = Array.from({ length: 18 }, (_, i) => i + 1);

export function GenerarSalidasForm({
  torneoId,
  modoSalidaDefecto,
  modoAsignacionDefecto,
  teesConsecutivoDefecto,
  horaInicioDefecto,
  salidaExistente,
  nJugadoresConfirmados,
}: {
  torneoId: string;
  modoSalidaDefecto: ModoSalida;
  modoAsignacionDefecto: ModoAsignacionSalida;
  teesConsecutivoDefecto: number[];
  horaInicioDefecto: string | null;
  salidaExistente: Salida | null;
  nJugadoresConfirmados: number;
}) {
  const accion = generarSalidas.bind(null, torneoId);
  const [state, formAction, pending] = useActionState<EstadoGenerarSalidas, FormData>(accion, {
    ok: false,
    error: null,
  });

  const [modo, setModo] = useState<ModoSalida>(salidaExistente?.modo ?? modoSalidaDefecto);

  const configExistente = (salidaExistente?.config ?? {}) as Record<string, unknown>;

  const teesConsecutivoIniciales = Array.isArray(configExistente.tees)
    ? new Set((configExistente.tees as number[]).map(Number))
    : new Set(teesConsecutivoDefecto.length > 0 ? teesConsecutivoDefecto : [1]);
  const [teesConsecutivo, setTeesConsecutivo] = useState<Set<number>>(teesConsecutivoIniciales);

  const hoyosSalidaIniciales = Array.isArray(configExistente.hoyos_salida)
    ? new Set((configExistente.hoyos_salida as number[]).map(Number))
    : new Set([1]);
  const [hoyosSalida, setHoyosSalida] = useState<Set<number>>(hoyosSalidaIniciales);

  const hoyosDobladosIniciales = Array.isArray(configExistente.hoyos_doblados)
    ? new Set((configExistente.hoyos_doblados as number[]).map(Number))
    : new Set<number>();
  const [hoyosDoblados, setHoyosDoblados] = useState<Set<number>>(hoyosDobladosIniciales);

  const [criterio, setCriterio] = useState<ModoAsignacionSalida>(
    salidaExistente?.modo_asignacion ?? modoAsignacionDefecto,
  );

  // Grupos que hacen falta para los inscritos (de 3 a 4 jugadores).
  const gruposNecesarios = nJugadoresConfirmados > 0 ? calcularTamanosGrupos(nJugadoresConfirmados).length : 0;
  const huecosElegidos = contarSlotsShotgun({
    hoyosSalida: [...hoyosSalida],
    hoyosDoblados: [...hoyosDoblados],
  });

  // Sugerencia a tiro: un tee por grupo, del 1 en adelante; si hay más
  // grupos que hoyos, se doblan los primeros.
  function aplicarSugerencia() {
    const n = gruposNecesarios;
    setHoyosSalida(new Set(TODOS_LOS_HOYOS.slice(0, Math.min(n, 18))));
    setHoyosDoblados(new Set(TODOS_LOS_HOYOS.slice(0, Math.max(0, n - 18))));
  }

  function alternar(set: Set<number>, valor: number): Set<number> {
    const copia = new Set(set);
    if (copia.has(valor)) copia.delete(valor);
    else copia.add(valor);
    return copia;
  }

  return (
    <form action={formAction} className="card-ajag flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-base font-semibold text-ajag-verde-900">
          {salidaExistente ? "Volver a generar el cuadro" : "Generar cuadro de salidas"}
        </h2>
        <span className="text-xs text-ajag-gris-500">
          {nJugadoresConfirmados} jugadores confirmados
        </span>
      </div>

      {salidaExistente ? (
        <p className="text-xs text-ajag-oro-700">
          Ya existe un cuadro para este torneo. Generar de nuevo lo sustituye por completo (y lo
          deja en borrador si estaba publicado).
        </p>
      ) : null}

      <div>
        <span className="text-sm font-medium text-ajag-verde-900">1. Formato de salida</span>
        <div className="mt-1 flex flex-nowrap gap-4 overflow-x-auto">
          <label className="flex shrink-0 items-center gap-2 text-sm text-ajag-gris-500">
            <input
              type="radio"
              name="modo"
              value="consecutivo"
              checked={modo === "consecutivo"}
              onChange={() => setModo("consecutivo")}
            />
            Consecutivo
          </label>
          <label className="flex shrink-0 items-center gap-2 text-sm text-ajag-gris-500">
            <input
              type="radio"
              name="modo"
              value="shotgun"
              checked={modo === "shotgun"}
              onChange={() => setModo("shotgun")}
            />
            A tiro (shotgun)
          </label>
          <label className="flex shrink-0 items-center gap-2 text-sm text-ajag-gris-500">
            <input
              type="radio"
              name="modo"
              value="shotgun_silencioso"
              checked={modo === "shotgun_silencioso"}
              onChange={() => setModo("shotgun_silencioso")}
            />
            A tiro silencioso
          </label>
        </div>
      </div>

      <p className="-mb-2 text-sm font-medium text-ajag-verde-900">
        2. {modo === "consecutivo" ? "Hora, intervalo y tee de salida" : "Hora y tees de salida"}
      </p>
      {modo === "consecutivo" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="hora_inicio" className="block text-sm font-medium text-ajag-verde-900">
              Hora de la primera salida
            </label>
            <input
              id="hora_inicio"
              name="hora_inicio"
              type="time"
              defaultValue={(configExistente.hora_inicio as string) ?? horaInicioDefecto ?? "08:00"}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          </div>
          <div>
            <label
              htmlFor="intervalo_minutos"
              className="block text-sm font-medium text-ajag-verde-900"
            >
              Intervalo entre grupos (min)
            </label>
            <input
              id="intervalo_minutos"
              name="intervalo_minutos"
              type="number"
              min={1}
              defaultValue={(configExistente.intervalo_minutos as number) ?? 10}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          </div>
          <div className="sm:col-span-2">
            <span className="text-sm font-medium text-ajag-verde-900">Tee de salida</span>
            <div className="mt-1 flex gap-4">
              {[1, 10].map((tee) => (
                <label key={tee} className="flex items-center gap-2 text-sm text-ajag-gris-500">
                  <input
                    type="checkbox"
                    name="tee_consecutivo"
                    value={tee}
                    checked={teesConsecutivo.has(tee)}
                    onChange={() => setTeesConsecutivo((prev) => alternar(prev, tee))}
                  />
                  Tee {tee}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-ajag-gris-500">
              Si marcas los dos, los grupos se reparten por turnos entre ambos tees.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="sm:w-1/2">
            <label htmlFor="hora_inicio" className="block text-sm font-medium text-ajag-verde-900">
              Hora de salida (a tiro)
            </label>
            <input
              id="hora_inicio"
              name="hora_inicio"
              type="time"
              defaultValue={(configExistente.hora_inicio as string) ?? horaInicioDefecto ?? "08:00"}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          </div>

          <div>
            <span className="text-sm font-medium text-ajag-verde-900">Hoyos de salida</span>
            {nJugadoresConfirmados > 0 ? (
              <div className="mt-1 flex flex-wrap items-center gap-2 rounded-xl bg-ajag-verde-50 px-3 py-2 text-xs text-ajag-verde-900">
                <span>
                  Con {nJugadoresConfirmados} inscritos te sugerimos <strong>{gruposNecesarios} tees</strong>{" "}
                  ({gruposNecesarios} grupos de 3 o 4).
                </span>
                <button
                  type="button"
                  onClick={aplicarSugerencia}
                  className="rounded-full bg-ajag-verde-700 px-3 py-1 font-medium text-white hover:bg-ajag-verde-600"
                >
                  Usar sugerencia
                </button>
                <span className={huecosElegidos < gruposNecesarios ? "text-ajag-rojo-600" : "text-ajag-gris-500"}>
                  Elegidos: {huecosElegidos}
                  {huecosElegidos < gruposNecesarios
                    ? ` (faltan ${gruposNecesarios - huecosElegidos}; marca más tees o dobla alguno)`
                    : ""}
                </span>
              </div>
            ) : null}
            <div className="mt-1.5 grid grid-cols-6 gap-1.5 sm:grid-cols-9">
              {TODOS_LOS_HOYOS.map((hoyo) => (
                <label
                  key={hoyo}
                  className="flex items-center justify-center gap-1 rounded-lg border border-ajag-gris-200 py-1.5 text-sm text-ajag-gris-500 has-[:checked]:border-ajag-verde-600 has-[:checked]:bg-ajag-verde-50 has-[:checked]:text-ajag-verde-900"
                >
                  <input
                    type="checkbox"
                    name="hoyos_salida"
                    value={hoyo}
                    checked={hoyosSalida.has(hoyo)}
                    onChange={() => setHoyosSalida((prev) => alternar(prev, hoyo))}
                    className="sr-only"
                  />
                  {hoyo}
                </label>
              ))}
            </div>
          </div>

          <div>
            <span className="text-sm font-medium text-ajag-verde-900">Hoyos doblados</span>
            <p className="mt-0.5 text-xs text-ajag-gris-500">
              Marca los hoyos donde salgan dos grupos: el segundo sale 10 minutos después del
              primero. Si el hoyo no estaba marcado como hoyo de salida, se añade
              automáticamente.
            </p>
            <div className="mt-1.5 grid grid-cols-6 gap-1.5 sm:grid-cols-9">
              {TODOS_LOS_HOYOS.map((hoyo) => (
                <label
                  key={hoyo}
                  className="flex items-center justify-center gap-1 rounded-lg border border-ajag-gris-200 py-1.5 text-sm text-ajag-gris-500 has-[:checked]:border-ajag-oro-500 has-[:checked]:bg-ajag-oro-500/10 has-[:checked]:text-ajag-oro-700"
                >
                  <input
                    type="checkbox"
                    name="hoyos_doblados"
                    value={hoyo}
                    checked={hoyosDoblados.has(hoyo)}
                    onChange={() => setHoyosDoblados((prev) => alternar(prev, hoyo))}
                    className="sr-only"
                  />
                  {hoyo}
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      <div>
        <span className="text-sm font-medium text-ajag-verde-900">3. ¿Cómo se forman los grupos?</span>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {(
            [
              ["handicap", "Automático por hándicap", "Agrupa a jugadores de nivel parecido."],
              ["mixto", "Mezcla de niveles", "Cada grupo con jugadores de hándicaps distintos."],
              [
                "manual",
                "Manual",
                modo === "consecutivo"
                  ? "Crea los grupos vacíos con su hora y tee; arrastras tú a cada jugador."
                  : "Crea un grupo vacío en cada tee elegido; arrastras tú a cada jugador.",
              ],
            ] as const
          ).map(([valor, titulo, texto]) => (
            <label
              key={valor}
              className="flex cursor-pointer flex-col gap-0.5 rounded-xl border border-ajag-gris-200 p-3 text-sm has-[:checked]:border-ajag-verde-600 has-[:checked]:bg-ajag-verde-50"
            >
              <span className="flex items-center gap-2 font-medium text-ajag-verde-900">
                <input
                  type="radio"
                  name="modo_asignacion"
                  value={valor}
                  checked={criterio === valor}
                  onChange={() => setCriterio(valor)}
                  className="accent-ajag-verde-700"
                />
                {titulo}
              </span>
              <span className="text-xs text-ajag-gris-500">{texto}</span>
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-ajag-gris-500">
          Sea cual sea, después puedes arrastrar jugadores, cambiar el tee y la hora de cada grupo
          y añadir o quitar grupos.
        </p>
      </div>

      {state.error ? <p className="text-sm text-ajag-rojo-600">{state.error}</p> : null}

      <button
        type="submit"
        disabled={pending || nJugadoresConfirmados === 0}
        className="self-start rounded-xl bg-ajag-verde-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-ajag-verde-600 disabled:opacity-60"
      >
        {pending
          ? "Generando..."
          : criterio === "manual"
            ? salidaExistente
              ? "Volver a crear los grupos vacíos"
              : "Crear los grupos vacíos"
            : salidaExistente
              ? "Volver a generar"
              : "Generar cuadro"}
      </button>
    </form>
  );
}
