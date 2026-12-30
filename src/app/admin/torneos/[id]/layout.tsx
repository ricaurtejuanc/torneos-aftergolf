import Link from "next/link";
import { notFound } from "next/navigation";
import { Share2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioAdmin } from "@/lib/auth";
import { economiaActiva } from "@/lib/data/configuracion";
import { formatearFecha } from "@/lib/format";
import { ESTADO_TORNEO } from "@/lib/torneos/estado";
import { VisualizarPantalla } from "@/components/admin/visualizar-pantalla";
import { PestanasTorneo, SubpestanasInscritos, type PestanaTorneo } from "./pestanas-torneo";

/**
 * Ficha de un torneo: una cabecera común y una pestaña por cada cosa que
 * se gestiona (cartel, inscritos y pagos, horarios, clasificación,
 * pérdidas y ganancias, compartir), en lugar de una fila de botones en la
 * lista de torneos.
 */
export default async function FichaTorneoLayout({ children, params }: LayoutProps<"/admin/torneos/[id]">) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: torneo }, admin, { count: pagosPendientes }, { data: salida }] = await Promise.all([
    supabase
      .from("torneos")
      .select("id, nombre, slug, fecha, campo_golf, estado")
      .eq("id", id)
      .maybeSingle(),
    getUsuarioAdmin(),
    supabase
      .from("pedidos_pago")
      .select("id", { count: "exact", head: true })
      .eq("torneo_id", id)
      .in("estado", ["pendiente_confirmacion", "marcado_pagado"]),
    supabase.from("salidas").select("estado").eq("torneo_id", id).maybeSingle(),
  ]);
  if (!torneo) notFound();
  const conEconomia = admin?.organizador_id ? await economiaActiva(admin.organizador_id) : false;
  const estado = ESTADO_TORNEO[torneo.estado];

  const pestanas: PestanaTorneo[] = [
    { segmento: "", label: "Resumen" },
    { segmento: "editar", label: "Cartel y datos" },
    { segmento: "inscritos", label: "Inscritos y pagos", tambien: ["pagos"], aviso: pagosPendientes || null },
    { segmento: "salidas", label: "Horarios", aviso: salida && salida.estado !== "publicado" ? "!" : null },
    { segmento: "resultados", label: "Clasificación" },
    ...(conEconomia ? [{ segmento: "economia", label: "Pérdidas y ganancias" }] : []),
    { segmento: "compartir", label: "Compartir" },
  ];

  return (
    <div>
      <div className="mb-2 print:hidden">
        <Link href="/admin/torneos" className="text-sm text-ajag-gris-500 hover:underline">
          ← Mis torneos
        </Link>
      </div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 print:hidden">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">{torneo.nombre}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ajag-gris-500">
            {formatearFecha(torneo.fecha)} · {torneo.campo_golf}
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${estado.clase}`}>
              {estado.texto}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <VisualizarPantalla href={`/torneos/${torneo.slug}`} />
          <Link
            href={`/admin/torneos/${id}/compartir`}
            className="inline-flex items-center gap-1.5 rounded-full border border-ajag-verde-700 px-3 py-1.5 text-xs font-medium text-ajag-verde-700 transition hover:bg-ajag-verde-50"
          >
            <Share2 size={14} /> Compartir
          </Link>
        </div>
      </div>
      <PestanasTorneo torneoId={id} pestanas={pestanas} />
      <SubpestanasInscritos torneoId={id} />
      {children}
    </div>
  );
}
