import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { obtenerOrganizadorIdActual } from "@/lib/data/organizador";
import type { PedidoAdmin } from "@/app/admin/pedidos/pedido-row";
import { ListaPagosTorneo, ResumenEstadosPago } from "@/app/admin/pedidos/pagos-torneo";

export default async function AdminTorneoPagosPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: torneoId } = await params;
  const supabase = await createClient();
  const organizadorIdActual = await obtenerOrganizadorIdActual();

  const [{ data: torneo }, { data: pedidos }] = await Promise.all([
    supabase
      .from("torneos")
      .select("id, nombre, organizador_id")
      .eq("id", torneoId)
      .maybeSingle(),
    supabase
      .from("pedidos_pago")
      .select(
        "id, estado, total_cents, created_at, marcado_pagado_at, confirmado_at, notas_admin, inscripciones(id, es_socio, precio_cents, jugadores(nombre, apellidos, email))",
      )
      .eq("torneo_id", torneoId)
      .order("created_at", { ascending: false }),
  ]);

  if (!torneo || (organizadorIdActual && torneo.organizador_id !== organizadorIdActual))
    notFound();

  const pedidosData = (pedidos ?? []) as unknown as PedidoAdmin[];

  return (
    <div>
      <div className="mb-6 flex items-center gap-4">
        <Link href="/admin/pedidos" className="text-sm text-ajag-gris-500 hover:underline">
          ← Todos los pagos
        </Link>
      </div>

      <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">{torneo.nombre}</h1>
      <p className="mt-1 text-sm text-ajag-gris-500">Pagos de inscripción</p>

      {pedidosData.length === 0 ? (
        <p className="mt-6 text-sm text-ajag-gris-500">No hay pagos para este torneo.</p>
      ) : (
        <>
          <div className="mt-4">
            <ResumenEstadosPago pedidos={pedidosData} />
          </div>
          <div className="mt-6">
            <ListaPagosTorneo pedidos={pedidosData} />
          </div>
        </>
      )}
    </div>
  );
}
