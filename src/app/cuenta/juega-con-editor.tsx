"use client";

import { useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { actualizarJuegaCon, type EstadoJuegaCon } from "./actions";

const MAX = 3;

/**
 * "Juego con…" de una inscripción ya hecha: para indicar después con quién
 * se quiere salir (un amigo que se inscribe más tarde, por ejemplo).
 */
export function JuegaConEditor({
  inscripcionId,
  licenciasIniciales,
}: {
  inscripcionId: string;
  licenciasIniciales: string[];
}) {
  const [abierto, setAbierto] = useState(false);
  const [licencias, setLicencias] = useState<string[]>(
    licenciasIniciales.length > 0 ? licenciasIniciales : [""],
  );
  const [resultado, setResultado] = useState<EstadoJuegaCon | null>(null);
  const [pending, startTransition] = useTransition();

  const guardadas = resultado?.ok
    ? (resultado.companeros ?? [])
    : licenciasIniciales.map((licencia) => ({ licencia, nombre: undefined as string | null | undefined }));

  if (!abierto) {
    return (
      <div className="mt-2 text-xs text-ajag-gris-500">
        {guardadas.length > 0 ? (
          <span>
            Juegas con:{" "}
            {guardadas
              .map((c) => (c.nombre ? `${c.nombre} (${c.licencia})` : c.licencia))
              .join(", ")}
            {" · "}
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => {
            setResultado(null);
            setAbierto(true);
          }}
          className="font-medium text-ajag-verde-700 hover:underline"
        >
          {guardadas.length > 0 ? "Cambiar" : "¿Juegas con alguien? Indícalo aquí"}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-lg border border-ajag-gris-200 bg-white p-3">
      <p className="text-xs text-ajag-gris-500">
        Licencia federativa de con quién quieres jugar. Puede inscribirse más tarde: basta con que
        uno de los dos lo indique y el organizador intentará poneros juntos.
      </p>
      <div className="mt-2 flex flex-col gap-2">
        {licencias.map((licencia, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              value={licencia}
              onChange={(e) =>
                setLicencias((prev) => prev.map((l, j) => (j === i ? e.target.value : l)))
              }
              placeholder="Licencia federativa del acompañante"
              className="w-full rounded-lg border border-ajag-gris-200 px-3 py-1.5 text-sm outline-none focus:border-ajag-verde-600"
            />
            <button
              type="button"
              aria-label="Quitar"
              onClick={() =>
                setLicencias((prev) => (prev.length > 1 ? prev.filter((_, j) => j !== i) : [""]))
              }
              className="text-ajag-gris-500 hover:text-ajag-rojo-600"
            >
              <X size={16} />
            </button>
          </div>
        ))}
        {licencias.length < MAX ? (
          <button
            type="button"
            onClick={() => setLicencias((prev) => [...prev, ""])}
            className="flex w-fit items-center gap-1 text-xs font-medium text-ajag-verde-700 hover:underline"
          >
            <Plus size={13} /> Añadir otro jugador
          </button>
        ) : null}
      </div>
      {resultado?.error ? <p className="mt-2 text-xs text-ajag-rojo-600">{resultado.error}</p> : null}
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => setAbierto(false)}
          className="rounded-lg px-3 py-1 text-xs font-medium text-ajag-gris-500 hover:bg-ajag-gris-100 disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await actualizarJuegaCon(inscripcionId, licencias);
              setResultado(r);
              if (r.ok) {
                setLicencias(r.companeros && r.companeros.length > 0 ? r.companeros.map((c) => c.licencia) : [""]);
                setAbierto(false);
              }
            })
          }
          className="rounded-lg bg-ajag-verde-700 px-3 py-1 text-xs font-medium text-white hover:bg-ajag-verde-600 disabled:opacity-50"
        >
          {pending ? "Guardando..." : "Guardar"}
        </button>
      </div>
    </div>
  );
}
