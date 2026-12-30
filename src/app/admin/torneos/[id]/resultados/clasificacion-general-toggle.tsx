"use client";

import { useState } from "react";
import type { ReactNode } from "react";

const claseBotonActivo =
  "rounded-full bg-ajag-verde-700 px-3 py-1.5 text-xs font-medium text-white transition";
const claseBotonInactivo =
  "rounded-full border border-ajag-gris-200 px-3 py-1.5 text-xs font-medium text-ajag-gris-500 transition hover:border-ajag-verde-600 hover:text-ajag-verde-900";

export function ClasificacionGeneralToggle({
  hayDocumento,
  hayTabla,
  esDeLiga,
  documentoUploader,
  tablaManual,
}: {
  hayDocumento: boolean;
  /**
   * El torneo puntúa para una liga/pool: se enseñan a la vez el PDF/foto
   * (lo que ven los jugadores) y la tabla (lo que suma en la liga), en vez
   * de elegir uno de los dos.
   */
  esDeLiga: boolean;
  /** Ya hay una clasificación guardada a mano: se abre directamente para editarla. */
  hayTabla: boolean;
  documentoUploader: ReactNode;
  tablaManual: ReactNode;
}) {
  const [modo, setModo] = useState<"pdf" | "manual" | null>(
    hayTabla ? "manual" : hayDocumento ? "pdf" : null,
  );

  if (esDeLiga) {
    return (
      <div className="mb-6 flex flex-col gap-6">
        <section>
          <h2 className="font-display text-base font-semibold text-ajag-verde-900">
            1. Clasificación oficial (PDF o foto) <span className="font-normal text-ajag-gris-500">· opcional</span>
          </h2>
          <p className="mb-3 text-xs text-ajag-gris-500">
            Si el club te da la clasificación en PDF o foto, súbela: es lo que verán los jugadores
            en la clasificación del torneo. Además, se usa para precargar la tabla de abajo.
          </p>
          {documentoUploader}
        </section>
        <section>
          <h2 className="font-display text-base font-semibold text-ajag-verde-900">
            2. Resultados para la liga / pool
          </h2>
          <p className="mb-3 text-xs text-ajag-gris-500">
            Este torneo puntúa para una liga o pool: rellena o revisa el resultado de cada
            jugador y publícalo para que sume en su clasificación. Si has subido un PDF o foto,
            los jugadores ven ese documento; si no, ven esta tabla.
          </p>
          {tablaManual}
        </section>
      </div>
    );
  }

  return (
    <div className="mb-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-base font-semibold text-ajag-verde-900">
          Clasificación general
        </h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setModo("pdf")}
            className={modo === "pdf" ? claseBotonActivo : claseBotonInactivo}
          >
            Subo PDF/foto
          </button>
          <button
            type="button"
            onClick={() => setModo("manual")}
            className={modo === "manual" ? claseBotonActivo : claseBotonInactivo}
          >
            La relleno a mano
          </button>
        </div>
      </div>

      {modo === null ? (
        <div className="card-ajag p-5 text-sm text-ajag-gris-500">
          Elige cómo vas a publicar la clasificación general con todos los jugadores: subiendo un
          PDF o foto, o rellenando la tabla a mano por categorías.
        </div>
      ) : modo === "pdf" ? (
        documentoUploader
      ) : (
        tablaManual
      )}
    </div>
  );
}
