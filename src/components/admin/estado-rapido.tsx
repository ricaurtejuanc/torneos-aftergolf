"use client";

import { useOptimistic, useState, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import { cambiarEstadoTorneo } from "@/app/admin/torneos/actions";
import { ESTADO_TORNEO, ESTADOS_TORNEO } from "@/lib/torneos/estado";
import type { EstadoTorneo } from "@/types/database";

/** Lo que se pregunta antes de pasar a un estado que retira el torneo de la web. */
const CONFIRMAR: Partial<Record<EstadoTorneo, string>> = {
  borrador: "¿Pasar a borrador? El torneo dejará de verse en la web.",
  cancelado: "¿Marcar como cancelado? El torneo dejará de verse en la web.",
};

/** La píldora de estado de un torneo, que además permite cambiarlo en el acto. */
export function EstadoRapido({ torneoId, estado }: { torneoId: string; estado: EstadoTorneo }) {
  const [actual, setActual] = useOptimistic(estado);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function cambiar(nuevo: EstadoTorneo) {
    const pregunta = CONFIRMAR[nuevo];
    if (pregunta && !confirm(pregunta)) return;
    setError(null);
    startTransition(async () => {
      setActual(nuevo);
      const resultado = await cambiarEstadoTorneo(torneoId, nuevo);
      if (resultado.error) setError(resultado.error);
    });
  }

  return (
    <span className="inline-flex flex-col items-end">
      <span className={`relative inline-flex items-center rounded-full ${ESTADO_TORNEO[actual].clase}`}>
        <select
          value={actual}
          disabled={pending}
          onChange={(e) => cambiar(e.target.value as EstadoTorneo)}
          aria-label="Estado del torneo"
          title={ESTADO_TORNEO[actual].efecto}
          className="cursor-pointer appearance-none rounded-full bg-transparent py-1 pl-3 pr-7 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ajag-verde-600 disabled:opacity-60"
        >
          {ESTADOS_TORNEO.map((e) => (
            <option key={e} value={e} className="bg-white text-ajag-verde-900">
              {ESTADO_TORNEO[e].texto}
            </option>
          ))}
        </select>
        <ChevronDown size={13} className="pointer-events-none absolute right-2" />
      </span>
      {error ? <span className="mt-0.5 text-xs text-ajag-rojo-600">{error}</span> : null}
    </span>
  );
}
