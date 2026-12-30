"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Hand } from "lucide-react";
import { crearCuadroManual } from "./actions";

/** Empezar un cuadro vacío y montarlo entero a mano, sin generarlo. */
export function CuadroManualButton({ torneoId, hayCuadro }: { torneoId: string; hayCuadro: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="card-ajag mt-4 flex flex-wrap items-center justify-between gap-3 p-5">
      <div>
        <p className="font-display text-base font-semibold text-ajag-verde-900">
          Montar el cuadro a mano
        </p>
        <p className="mt-0.5 text-sm text-ajag-gris-500">
          Empieza con un cuadro vacío: añade cada grupo con su tee y su hora y arrastra a los
          jugadores.
          {hayCuadro ? " Sustituye el cuadro actual." : ""}
        </p>
        {error ? <p className="mt-1 text-sm text-ajag-rojo-600">{error}</p> : null}
      </div>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (hayCuadro && !confirm("¿Empezar de cero? Se borran los grupos actuales del cuadro.")) return;
          setError(null);
          startTransition(async () => {
            const r = await crearCuadroManual(torneoId);
            if (!r.ok) setError(r.error);
            router.refresh();
          });
        }}
        className="flex items-center gap-2 rounded-xl border border-ajag-verde-700 px-4 py-2.5 text-sm font-medium text-ajag-verde-700 hover:bg-ajag-verde-50 disabled:opacity-60"
      >
        <Hand size={16} /> {pending ? "Creando..." : "Empezar a mano"}
      </button>
    </div>
  );
}
