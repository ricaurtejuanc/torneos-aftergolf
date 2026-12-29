import { PedidoRow, type PedidoAdmin } from "./pedido-row";
import { formatearPrecio } from "@/lib/format";
import { ESTADO_PAGO_ADMIN, esPagoAbierto } from "@/lib/pagos/estados";
import type { EstadoPedidoPago } from "@/types/database";

/** Cuántos pagos hay en cada estado (solo los que tienen alguno). */
export function ResumenEstadosPago({ pedidos }: { pedidos: PedidoAdmin[] }) {
  const cuenta = new Map<EstadoPedidoPago, number>();
  for (const p of pedidos) cuenta.set(p.estado, (cuenta.get(p.estado) ?? 0) + 1);
  const estados = [...cuenta.keys()].sort(
    (a, b) => ESTADO_PAGO_ADMIN[a].orden - ESTADO_PAGO_ADMIN[b].orden,
  );
  const pendienteCobro = pedidos
    .filter((p) => esPagoAbierto(p.estado))
    .reduce((suma, p) => suma + p.total_cents, 0);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {estados.map((e) => (
        <span
          key={e}
          className={`rounded-full px-2.5 py-1 text-xs font-medium ${ESTADO_PAGO_ADMIN[e].clase}`}
        >
          {cuenta.get(e)} · {ESTADO_PAGO_ADMIN[e].texto}
        </span>
      ))}
      {pendienteCobro > 0 ? (
        <span className="text-xs text-ajag-gris-500">
          Pendiente de verificar: {formatearPrecio(pendienteCobro)}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Pagos de un torneo: primero los que requieren acción (los que el jugador
 * ya dice haber pagado, luego los que solo se inscribieron), y el historial
 * plegado debajo.
 */
export function ListaPagosTorneo({ pedidos }: { pedidos: PedidoAdmin[] }) {
  const abiertos = pedidos
    .filter((p) => esPagoAbierto(p.estado))
    .sort(
      (a, b) =>
        ESTADO_PAGO_ADMIN[a.estado].orden - ESTADO_PAGO_ADMIN[b.estado].orden ||
        a.created_at.localeCompare(b.created_at),
    );
  const cerrados = pedidos
    .filter((p) => !esPagoAbierto(p.estado))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <div className="flex flex-col gap-3">
      {abiertos.length === 0 ? (
        <p className="text-sm text-ajag-gris-500">No hay pagos pendientes en este torneo.</p>
      ) : (
        abiertos.map((p) => <PedidoRow key={p.id} pedido={p} />)
      )}
      {cerrados.length > 0 ? (
        <details className="group">
          <summary className="cursor-pointer py-1 text-sm font-medium text-ajag-verde-700 hover:underline">
            Historial ({cerrados.length} verificados o cancelados)
          </summary>
          <div className="mt-3 flex flex-col gap-3">
            {cerrados.map((p) => (
              <PedidoRow key={p.id} pedido={p} />
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
