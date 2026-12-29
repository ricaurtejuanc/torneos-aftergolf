"use client";

import { useState, useTransition } from "react";

const MAX_NOTA = 500; // = MAX_NOTA_CANCELACION (src/lib/data/cancelaciones.ts)

/**
 * Botón "Cancelar" que, en vez de un confirm() a secas, abre un recuadro
 * para escribir una nota opcional al jugador. La nota se guarda con la
 * inscripción cancelada (el jugador la ve en Mi cuenta) y va en el email de
 * cancelación.
 */
export function CancelarConNota({
  onCancelar,
  textoBoton = "Cancelar",
  claseBoton,
  aviso,
}: {
  onCancelar: (nota: string) => Promise<unknown>;
  textoBoton?: string;
  claseBoton: string;
  /** Qué pasará al confirmar (plaza liberada, email...). */
  aviso: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [nota, setNota] = useState("");
  const [pending, startTransition] = useTransition();

  if (!abierto) {
    return (
      <button type="button" disabled={pending} onClick={() => setAbierto(true)} className={claseBoton}>
        {textoBoton}
      </button>
    );
  }

  return (
    <div className="mt-2 w-full basis-full rounded-xl border border-ajag-rojo-600/30 bg-ajag-rojo-600/5 p-3 text-left">
      <label className="block text-xs font-medium text-ajag-verde-900">
        Nota para el jugador (opcional)
        <textarea
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          maxLength={MAX_NOTA}
          rows={3}
          autoFocus
          placeholder="Ej. No hemos recibido el pago en el plazo indicado."
          className="mt-1 w-full rounded-lg border border-ajag-gris-200 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-ajag-verde-600"
        />
      </label>
      <p className="mt-1 text-xs text-ajag-gris-500">{aviso}</p>
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setAbierto(false);
            setNota("");
          }}
          className="rounded-lg px-3 py-1 text-xs font-medium text-ajag-gris-500 hover:bg-ajag-gris-100 disabled:opacity-50"
        >
          Volver
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await onCancelar(nota);
              setAbierto(false);
              setNota("");
            })
          }
          className="rounded-lg bg-ajag-rojo-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-ajag-rojo-700 disabled:opacity-50"
        >
          {pending ? "Cancelando..." : "Confirmar cancelación"}
        </button>
      </div>
    </div>
  );
}
