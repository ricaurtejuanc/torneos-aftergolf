"use client";

import { useState, useTransition } from "react";
import { publicarSalidas, despublicarSalidas, avisarHorarios } from "./actions";
import type { EstadoSalida } from "@/types/database";

export function PublicarButton({
  torneoId,
  salidaId,
  estado,
  yaPublicadoAntes,
}: {
  torneoId: string;
  salidaId: string;
  estado: EstadoSalida;
  /** Ya se publicó alguna vez: al volver a publicar tras corregir, el aviso
   * por email viene desmarcado para no repetirlo. */
  yaPublicadoAntes: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [avisar, setAvisar] = useState(!yaPublicadoAntes);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);

  const mostrarMensaje = (r: { ok: boolean; mensaje: string } | null) =>
    setMensaje(r ? { ok: r.ok, texto: r.mensaje } : null);

  const aviso = mensaje ? (
    <p className={`text-xs ${mensaje.ok ? "text-ajag-verde-700" : "text-ajag-rojo-600"}`}>{mensaje.texto}</p>
  ) : null;

  if (estado === "publicado") {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <span className="rounded-full bg-ajag-verde-700 px-3 py-1 text-xs font-medium text-white">
            Publicado
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (confirm("¿Enviar un email a todos los inscritos confirmados avisando de que ya están los horarios?")) {
                startTransition(async () => mostrarMensaje(await avisarHorarios(torneoId)));
              }
            }}
            className="text-sm font-medium text-ajag-verde-700 hover:underline disabled:opacity-50"
          >
            Avisar por email
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setMensaje(null);
              startTransition(() => despublicarSalidas(torneoId, salidaId));
            }}
            className="text-sm font-medium text-ajag-gris-500 hover:underline disabled:opacity-50"
          >
            Volver a borrador
          </button>
        </div>
        {aviso}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <label className="flex items-center gap-2 text-xs text-ajag-verde-900">
        <input
          type="checkbox"
          checked={avisar}
          onChange={(e) => setAvisar(e.target.checked)}
          className="accent-ajag-verde-700"
        />
        Avisar por email a los inscritos
      </label>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => mostrarMensaje(await publicarSalidas(torneoId, salidaId, avisar)))
        }
        className="rounded-full bg-ajag-verde-700 px-5 py-2 text-sm font-medium text-white transition hover:bg-ajag-verde-600 disabled:opacity-60"
      >
        {pending ? "Publicando..." : "Publicar cuadro de salidas"}
      </button>
      {aviso}
    </div>
  );
}
