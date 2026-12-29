"use client";

import { useTransition } from "react";
import { confirmarPago, eliminarPedido, rechazarPago } from "./actions";
import { formatearPrecio, formatearFechaCorta } from "@/lib/format";
import { ESTADO_PAGO_ADMIN, esPagoAbierto } from "@/lib/pagos/estados";
import { CancelarConNota } from "@/components/admin/cancelar-con-nota";
import type { EstadoPedidoPago } from "@/types/database";

interface Inscripcion {
  id: string;
  es_socio: boolean;
  precio_cents: number;
  jugadores: { nombre: string; apellidos: string; email: string | null } | null;
}

export interface PedidoAdmin {
  id: string;
  estado: EstadoPedidoPago;
  total_cents: number;
  created_at: string;
  marcado_pagado_at: string | null;
  confirmado_at: string | null;
  /** Hoy: "Inscrito por <email>" cuando un jugador inscribió a otra persona. */
  notas_admin: string | null;
  inscripciones: Inscripcion[];
}

export function PedidoRow({ pedido }: { pedido: PedidoAdmin }) {
  const [pending, startTransition] = useTransition();
  const estado = ESTADO_PAGO_ADMIN[pedido.estado];
  const accionable = esPagoAbierto(pedido.estado);
  // El jugador ya avisó de que pagó: es lo primero que tiene que mirar el
  // organizador, así que se resalta.
  const avisado = pedido.estado === "marcado_pagado";

  const fechas = [
    `Inscrito el ${formatearFechaCorta(pedido.created_at.slice(0, 10))}`,
    pedido.marcado_pagado_at
      ? `avisó del pago el ${formatearFechaCorta(pedido.marcado_pagado_at.slice(0, 10))}`
      : null,
    pedido.estado === "confirmado" && pedido.confirmado_at
      ? `verificado el ${formatearFechaCorta(pedido.confirmado_at.slice(0, 10))}`
      : null,
  ].filter(Boolean);

  return (
    <div className={`card-ajag p-5 ${avisado ? "border-2 border-ajag-oro-500" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <ul className="space-y-0.5 text-sm text-ajag-verde-900">
            {pedido.inscripciones.map((insc) => (
              <li key={insc.id} className="font-medium">
                {insc.jugadores
                  ? `${insc.jugadores.nombre} ${insc.jugadores.apellidos}`.trim()
                  : "Jugador"}
                {insc.es_socio ? (
                  <span className="ml-1.5 rounded-full bg-ajag-verde-50 px-2 py-0.5 text-xs font-medium text-ajag-verde-700">
                    socio
                  </span>
                ) : null}
                {insc.jugadores?.email ? (
                  <a
                    href={`mailto:${insc.jugadores.email}`}
                    className="ml-2 text-xs font-normal text-ajag-gris-500 hover:text-ajag-verde-700 hover:underline"
                  >
                    {insc.jugadores.email}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-ajag-gris-500">{fechas.join(" · ")}</p>
          {pedido.notas_admin ? (
            <p className="mt-0.5 text-xs text-ajag-gris-500">{pedido.notas_admin}</p>
          ) : null}
        </div>
        <div className="text-right">
          <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${estado.clase}`}>
            {estado.texto}
          </span>
          {accionable && estado.ayuda ? (
            <p className="mt-1 max-w-56 text-xs text-ajag-gris-500">{estado.ayuda}</p>
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ajag-gris-100 pt-3">
        <span className="font-display text-lg font-semibold text-ajag-verde-900">
          {formatearPrecio(pedido.total_cents)}
        </span>

        <div className="flex flex-wrap gap-1.5">
          {accionable ? (
            <>
              <CancelarConNota
                onCancelar={(nota) => rechazarPago(pedido.id, nota)}
                aviso="La inscripción quedará cancelada, se liberará la plaza y el jugador recibirá un email con tu nota."
                claseBoton="rounded-lg border border-ajag-rojo-600 px-2.5 py-1 text-xs font-medium text-ajag-rojo-600 transition hover:bg-ajag-rojo-600/10 disabled:opacity-50"
              />
              <button
                type="button"
                disabled={pending}
                onClick={() => startTransition(() => confirmarPago(pedido.id))}
                className="rounded-lg bg-ajag-verde-700 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-ajag-verde-600 disabled:opacity-50"
              >
                {avisado ? "Confirmar pago recibido" : "Marcar como pagado"}
              </button>
            </>
          ) : null}
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (confirm("¿Eliminar este pago y sus inscripciones? No se puede deshacer.")) {
                startTransition(() => eliminarPedido(pedido.id));
              }
            }}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-ajag-gris-500 transition hover:bg-ajag-rojo-600/10 hover:text-ajag-rojo-600 disabled:opacity-50"
          >
            Eliminar
          </button>
        </div>
      </div>
    </div>
  );
}
