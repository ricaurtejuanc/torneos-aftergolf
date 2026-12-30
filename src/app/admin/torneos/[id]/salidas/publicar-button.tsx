"use client";

import { useState, useTransition } from "react";
import { Mail } from "lucide-react";
import { publicarSalidas, despublicarSalidas, avisarHorarios } from "./actions";
import type { EstadoSalida } from "@/types/database";

/**
 * Publicar el cuadro de salidas, con el mismo aspecto que la publicación de
 * la clasificación: estado, aviso por email a los participantes y, ya
 * publicado, "Volver a borrador" para corregirlo.
 */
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

  const publicado = estado === "publicado";

  return (
    <div className="card-ajag flex flex-col gap-4 p-5 print:hidden">
      <p
        className={`w-fit rounded-full px-3 py-1 text-xs font-medium ${
          publicado ? "bg-ajag-verde-700 text-white" : "bg-ajag-gris-100 text-ajag-verde-900"
        }`}
      >
        {publicado
          ? "Publicado: los jugadores ya ven los horarios. Puedes avisarles por email o volver a borrador."
          : "Borrador: los horarios no se ven en la web hasta que los publiques."}
      </p>

      {publicado ? (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ajag-oro-500 bg-ajag-oro-500/10 px-4 py-3 text-sm text-ajag-oro-700">
            <span className="flex-1">
              ¿Hay que corregir algo? Vuelve a borrador: los horarios dejan de verse en la web y
              conservas el cuadro tal cual para editarlo.
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setMensaje(null);
                startTransition(() => despublicarSalidas(torneoId, salidaId));
              }}
              className="rounded-full border border-ajag-oro-700 bg-white px-4 py-1.5 text-xs font-semibold text-ajag-oro-700 hover:bg-ajag-oro-500/20 disabled:opacity-60"
            >
              Volver a borrador
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-ajag-verde-50 px-4 py-3 text-sm text-ajag-verde-900">
            <span className="flex-1">
              <span className="font-medium">Avisar por email a los participantes</span>
              <span className="block text-xs text-ajag-gris-500">
                Se envía un email a los inscritos confirmados con el enlace a los horarios.
              </span>
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (confirm("¿Enviar un email a todos los inscritos confirmados avisando de que ya están los horarios?")) {
                  startTransition(async () => mostrarMensaje(await avisarHorarios(torneoId)));
                }
              }}
              className="flex items-center gap-1.5 rounded-full bg-ajag-verde-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-ajag-verde-600 disabled:opacity-60"
            >
              <Mail size={13} /> {pending ? "Enviando..." : "Enviar aviso ahora"}
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="flex items-start gap-2 rounded-xl bg-ajag-verde-50 px-4 py-3 text-sm text-ajag-verde-900">
            <input
              type="checkbox"
              checked={avisar}
              onChange={(e) => setAvisar(e.target.checked)}
              className="mt-0.5 accent-ajag-verde-700"
            />
            <span>
              <span className="font-medium">Avisar por email a los participantes</span>
              <span className="block text-xs text-ajag-gris-500">
                Al publicar, se envía un email a los inscritos confirmados con el enlace a los
                horarios.
              </span>
            </span>
          </label>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => mostrarMensaje(await publicarSalidas(torneoId, salidaId, avisar)))
            }
            className="w-fit rounded-xl bg-ajag-verde-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-ajag-verde-600 disabled:opacity-60"
          >
            {pending ? "Publicando..." : "Publicar horarios"}
          </button>
        </>
      )}

      {mensaje ? (
        <p className={`text-sm ${mensaje.ok ? "text-ajag-verde-700" : "text-ajag-rojo-600"}`}>{mensaje.texto}</p>
      ) : null}
    </div>
  );
}
