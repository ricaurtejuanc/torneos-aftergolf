"use client";

import { useState, useTransition } from "react";
import { publicarSalidas, despublicarSalidas } from "./actions";
import type { EstadoSalida } from "@/types/database";

/**
 * Publicar el cuadro de salidas con la misma experiencia que la
 * clasificación: arriba el estado y, si ya está publicado, "Volver a
 * borrador" lo primero (EstadoSalidas); abajo, tras el cuadro, el aviso por
 * email y los botones de borrador/publicar (PublicarButton).
 */
export function EstadoSalidas({
  torneoId,
  salidaId,
  estado,
}: {
  torneoId: string;
  salidaId: string;
  estado: EstadoSalida;
}) {
  const [pending, startTransition] = useTransition();
  const publicado = estado === "publicado";

  return (
    <div className="mb-6 flex flex-col gap-3 print:hidden">
      <p
        className={`w-fit rounded-full px-3 py-1 text-xs font-medium ${
          publicado ? "bg-ajag-verde-700 text-white" : "bg-ajag-gris-100 text-ajag-verde-900"
        }`}
      >
        {publicado
          ? "Publicado: visible en la web. Puedes corregirlo y publicar los cambios, o volver a borrador."
          : "Borrador: no visible en la web hasta que lo publiques."}
      </p>
      {publicado ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ajag-oro-500 bg-ajag-oro-500/10 px-4 py-3 text-sm text-ajag-oro-700">
          <span className="flex-1">
            ¿Hay que corregir algo o falta algún jugador? Vuelve a borrador: los horarios dejan de
            verse en la web y conservas el cuadro tal cual para editarlo.
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => startTransition(() => despublicarSalidas(torneoId, salidaId))}
            className="rounded-full border border-ajag-oro-700 bg-white px-4 py-1.5 text-xs font-semibold text-ajag-oro-700 hover:bg-ajag-oro-500/20 disabled:opacity-60"
          >
            {pending ? "Guardando..." : "Volver a borrador"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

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
  const [pendingPublicar, startPublicar] = useTransition();
  const [pendingBorrador, startBorrador] = useTransition();
  const [avisar, setAvisar] = useState(!yaPublicadoAntes);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const publicado = estado === "publicado";
  const pending = pendingPublicar || pendingBorrador;

  return (
    <div className="card-ajag flex flex-col gap-5 p-5 print:hidden">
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
            Al publicar, se envía un email a los inscritos confirmados con el enlace a los horarios.
          </span>
        </span>
      </label>

      {mensaje ? (
        <p className={`text-sm ${mensaje.ok ? "text-ajag-verde-700" : "text-ajag-rojo-600"}`}>{mensaje.texto}</p>
      ) : null}

      <div className="flex gap-3">
        {publicado ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setMensaje(null);
              startBorrador(() => despublicarSalidas(torneoId, salidaId));
            }}
            className="rounded-xl border border-ajag-verde-700 px-5 py-2.5 text-sm font-medium text-ajag-verde-700 transition hover:bg-ajag-verde-50 disabled:opacity-60"
          >
            {pendingBorrador ? "Guardando..." : "Volver a borrador"}
          </button>
        ) : null}
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startPublicar(async () => {
              const r = await publicarSalidas(torneoId, salidaId, avisar);
              setMensaje(
                r
                  ? { ok: r.ok, texto: r.mensaje }
                  : { ok: true, texto: publicado ? "Cambios publicados." : "Horarios publicados." },
              );
              setAvisar(false);
            })
          }
          className="rounded-xl bg-ajag-verde-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-ajag-verde-600 disabled:opacity-60"
        >
          {pendingPublicar ? "Publicando..." : publicado ? "Publicar cambios" : "Publicar horarios"}
        </button>
      </div>
    </div>
  );
}
