import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { obtenerOrganizadorIdActual } from "@/lib/data/organizador";
import { formatearFechaCorta } from "@/lib/format";
import { esPagoAbierto } from "@/lib/pagos/estados";
import type { PedidoAdmin } from "./pedido-row";
import { ListaPagosTorneo, ResumenEstadosPago } from "./pagos-torneo";

export const metadata: Metadata = { title: "Pagos · Admin" };

type PedidoConTorneo = PedidoAdmin & {
  torneo_id: string | null;
  torneos: { id: string; nombre: string; fecha: string } | null;
};

type GrupoTorneo = {
  torneo: { id: string; nombre: string; fecha: string };
  pedidos: PedidoConTorneo[];
  abiertos: number;
};

export default async function AdminPedidosPage() {
  const supabase = await createClient();
  const organizadorIdActual = await obtenerOrganizadorIdActual();

  let query = supabase
    .from("pedidos_pago")
    .select(
      "id, estado, total_cents, created_at, marcado_pagado_at, confirmado_at, notas_admin, torneo_id, torneos(id, nombre, fecha), inscripciones(id, es_socio, precio_cents, jugadores(nombre, apellidos, email))",
    )
    .not("torneo_id", "is", null);
  // RLS ya limita a los pagos del organizador; el filtro explícito evita
  // mezclar organizadores a un admin que lo sea de varios.
  if (organizadorIdActual) query = query.eq("torneos.organizador_id", organizadorIdActual);

  const { data } = await query.order("created_at", { ascending: false });
  const pedidos = ((data ?? []) as unknown as PedidoConTorneo[]).filter((p) => p.torneos);

  // Un bloque por torneo. Primero los torneos con algo pendiente (el más
  // próximo arriba); después el resto, del más reciente al más antiguo.
  const grupos = new Map<string, GrupoTorneo>();
  for (const p of pedidos) {
    const torneo = p.torneos!;
    const grupo = grupos.get(torneo.id) ?? { torneo, pedidos: [], abiertos: 0 };
    grupo.pedidos.push(p);
    if (esPagoAbierto(p.estado)) grupo.abiertos += 1;
    grupos.set(torneo.id, grupo);
  }
  const ordenados = [...grupos.values()].sort((a, b) => {
    if ((a.abiertos > 0) !== (b.abiertos > 0)) return a.abiertos > 0 ? -1 : 1;
    return a.abiertos > 0
      ? a.torneo.fecha.localeCompare(b.torneo.fecha)
      : b.torneo.fecha.localeCompare(a.torneo.fecha);
  });

  const avisados = pedidos.filter((p) => p.estado === "marcado_pagado").length;
  const sinAviso = pedidos.filter((p) => p.estado === "pendiente_confirmacion").length;

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">Pagos</h1>
      <p className="mt-1 text-sm text-ajag-gris-500">
        {avisados + sinAviso === 0
          ? "No hay pagos pendientes."
          : `${avisados} ${avisados === 1 ? "jugador dice" : "jugadores dicen"} haber pagado (por verificar) · ${sinAviso} ${sinAviso === 1 ? "inscripción" : "inscripciones"} sin aviso de pago`}
      </p>

      {ordenados.length === 0 ? (
        <p className="mt-6 text-sm text-ajag-gris-500">Todavía no hay pagos registrados.</p>
      ) : (
        <div className="mt-6 flex flex-col gap-6">
          {ordenados.map(({ torneo, pedidos: pedidosTorneo, abiertos }) => (
            <section key={torneo.id} className="card-ajag p-5">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ajag-verde-900">
                    {torneo.nombre}
                  </h2>
                  <p className="text-xs text-ajag-gris-500">{formatearFechaCorta(torneo.fecha)}</p>
                </div>
                <Link
                  href={`/admin/torneos/${torneo.id}/pagos`}
                  className="text-sm font-medium text-ajag-verde-700 hover:underline"
                >
                  Ver solo este torneo →
                </Link>
              </div>
              <div className="mb-4">
                <ResumenEstadosPago pedidos={pedidosTorneo} />
              </div>
              {abiertos > 0 ? (
                <ListaPagosTorneo pedidos={pedidosTorneo} />
              ) : (
                <details>
                  <summary className="cursor-pointer text-sm font-medium text-ajag-verde-700 hover:underline">
                    Ver {pedidosTorneo.length} {pedidosTorneo.length === 1 ? "pago" : "pagos"}
                  </summary>
                  <div className="mt-3">
                    <ListaPagosTorneo pedidos={pedidosTorneo} />
                  </div>
                </details>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
