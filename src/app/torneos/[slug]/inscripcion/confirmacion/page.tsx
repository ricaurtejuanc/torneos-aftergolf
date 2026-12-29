import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Trophy } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { obtenerBizumNumero } from "@/lib/data/configuracion";
import { obtenerTorneoPorSlug } from "@/lib/data/torneos";
import { ConfirmacionPago } from "./confirmacion-pago";
import type { EstadoPedidoPago, MetodoPago } from "@/types/database";

export const metadata: Metadata = { title: "Inscripción confirmada" };

type PedidoInvitado = {
  id: string;
  estado: EstadoPedidoPago;
  metodo_pago: MetodoPago;
  total_cents: number;
  inscripciones: { torneo_id: string }[];
};

export default async function ConfirmacionInscripcionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pedido?: string; para?: string }>;
}) {
  const { slug } = await params;
  const { pedido: pedidoId, para } = await searchParams;
  // Inscripción hecha por un jugador con sesión para otra persona.
  const paraOtra = para === "otra";
  if (!pedidoId) notFound();

  const torneo = await obtenerTorneoPorSlug(slug);
  if (!torneo) notFound();

  const admin = createAdminClient();
  const [{ data: pedidoData }, bizumNumero] = await Promise.all([
    admin
      .from("pedidos_pago")
      .select("id, estado, metodo_pago, total_cents, inscripciones(torneo_id)")
      .eq("id", pedidoId)
      .maybeSingle(),
    obtenerBizumNumero(),
  ]);

  const pedido = pedidoData as unknown as PedidoInvitado | null;
  if (!pedido || !pedido.inscripciones.some((i) => i.torneo_id === torneo.id)) notFound();

  const pagoEnClub = pedido.metodo_pago === "club";

  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <div className="card-ajag p-8 text-center">
        <Trophy size={32} className="mx-auto text-ajag-oro-700" />
        <h1 className="mt-3 font-display text-xl font-semibold text-ajag-verde-900">
          {pagoEnClub ? "¡Inscripción confirmada!" : "¡Ya casi está!"}
        </h1>
        <p className="mt-2 text-sm text-ajag-gris-500">
          {pagoEnClub
            ? `${paraOtra ? "La" : "Tu"} inscripción a ${torneo.nombre} está confirmada. Se paga directamente en el club el día del torneo.`
            : paraOtra
              ? `La inscripción a ${torneo.nombre} está guardada. Solo falta el pago. Hemos enviado un email a la persona inscrita: no será válida hasta que reciba el email de confirmación.`
              : `Tu inscripción a ${torneo.nombre} está guardada. Solo falta el pago. Te hemos enviado un email: no será válida hasta que recibas el email de confirmación.`}
        </p>
      </div>

      {pagoEnClub ? null : (
        <ConfirmacionPago
          pedidoId={pedido.id}
          totalCents={pedido.total_cents}
          estadoInicial={pedido.estado}
          bizumNumero={bizumNumero}
        />
      )}

      {paraOtra ? null : (
        <p className="mt-6 rounded-xl bg-ajag-verde-50 px-4 py-3 text-center text-sm text-ajag-verde-900">
          ¿Quieres que tus datos se rellenen solos la próxima vez y ver tu
          historial de torneos?{" "}
          <Link href="/login" className="font-medium underline">
            Crea tu cuenta
          </Link>
          .
        </p>
      )}
    </div>
  );
}
