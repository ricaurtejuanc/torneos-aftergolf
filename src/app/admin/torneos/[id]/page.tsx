import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioAdmin } from "@/lib/auth";
import { economiaActiva } from "@/lib/data/configuracion";
import { obtenerEconomiaTorneo } from "@/lib/data/economia";
import { formatearPrecio } from "@/lib/format";

export const metadata: Metadata = { title: "Torneo · Admin" };

type Estado = "ok" | "pendiente" | "nada";

const claseEstado: Record<Estado, string> = {
  ok: "text-ajag-verde-700",
  pendiente: "text-ajag-oro-700",
  nada: "text-ajag-gris-500",
};
const marca: Record<Estado, string> = { ok: "✔", pendiente: "●", nada: "○" };

/**
 * Resumen de la ficha de un torneo: el camino del torneo en cinco pasos
 * (cartel, inscritos y pagos, horarios, clasificación, pérdidas y
 * ganancias), cada uno con su estado y un clic para ir a gestionarlo.
 */
export default async function ResumenTorneoPage({ params }: PageProps<"/admin/torneos/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  const admin = await getUsuarioAdmin();

  const [{ data: torneo }, { data: inscripciones }, { count: pagosPendientes }, { data: salida }, { count: resultadosPublicados }, { count: documentosPublicados }] =
    await Promise.all([
      supabase
        .from("torneos")
        .select("id, estado, fecha, poster_url, cupo_maximo, precio_cents, formato_puntuacion")
        .eq("id", id)
        .maybeSingle(),
      supabase.from("inscripciones").select("estado").eq("torneo_id", id),
      supabase
        .from("pedidos_pago")
        .select("id", { count: "exact", head: true })
        .eq("torneo_id", id)
        .in("estado", ["pendiente_confirmacion", "marcado_pagado"]),
      supabase.from("salidas").select("id, estado").eq("torneo_id", id).maybeSingle(),
      supabase
        .from("resultados")
        .select("id", { count: "exact", head: true })
        .eq("torneo_id", id)
        .eq("estado", "publicado"),
      supabase
        .from("resultados_pdf_uploads")
        .select("id", { count: "exact", head: true })
        .eq("torneo_id", id)
        .eq("estado", "publicado"),
    ]);
  if (!torneo) notFound();

  const conEconomia = admin?.organizador_id ? await economiaActiva(admin.organizador_id) : false;
  const economia = conEconomia ? await obtenerEconomiaTorneo(id) : null;

  const cuenta = (estado: string) => (inscripciones ?? []).filter((i) => i.estado === estado).length;
  const confirmados = cuenta("confirmada");
  const pendientesPago = cuenta("pendiente_pago");
  const enEspera = cuenta("en_lista_espera");
  const plazasLibres = torneo.cupo_maximo != null ? Math.max(0, torneo.cupo_maximo - confirmados - pendientesPago) : null;
  const { count: grupos } = salida
    ? await supabase.from("grupos_salida").select("id", { count: "exact", head: true }).eq("salida_id", salida.id)
    : { count: 0 };
  const hayClasificacion = (resultadosPublicados ?? 0) > 0 || (documentosPublicados ?? 0) > 0;
  const hoy = new Date().toISOString().slice(0, 10);
  const yaJugado = torneo.fecha < hoy;

  const pasos: { href: string; titulo: string; detalle: string; estado: Estado; texto: string }[] = [
    {
      href: "editar",
      titulo: "1. Cartel y datos",
      detalle: torneo.poster_url ? "Con cartel" : "Sin cartel todavía",
      estado: torneo.estado === "borrador" ? "pendiente" : "ok",
      texto: torneo.estado === "borrador" ? "En borrador: publícalo para abrir inscripciones" : "Publicado",
    },
    {
      href: "inscritos",
      titulo: "2. Inscritos y pagos",
      detalle:
        torneo.cupo_maximo != null
          ? `${confirmados + pendientesPago} / ${torneo.cupo_maximo} plazas`
          : `${confirmados + pendientesPago} inscritos`,
      estado: (pagosPendientes ?? 0) > 0 ? "pendiente" : confirmados > 0 ? "ok" : "nada",
      texto:
        (pagosPendientes ?? 0) > 0
          ? `${pagosPendientes} pago${pagosPendientes === 1 ? "" : "s"} por confirmar`
          : confirmados > 0
            ? "Pagos al día"
            : "Aún sin inscritos",
    },
    {
      href: "salidas",
      titulo: "3. Horarios",
      detalle: salida ? `${grupos ?? 0} grupo${grupos === 1 ? "" : "s"}` : "Sin cuadro de salidas",
      estado: salida?.estado === "publicado" ? "ok" : salida ? "pendiente" : "nada",
      texto: salida?.estado === "publicado" ? "Publicados" : salida ? "En borrador" : "Pendiente",
    },
    {
      href: "resultados",
      titulo: "4. Clasificación",
      detalle: yaJugado ? "El torneo ya se ha jugado" : "Después del torneo",
      estado: hayClasificacion ? "ok" : yaJugado ? "pendiente" : "nada",
      texto: hayClasificacion ? "Publicada" : yaJugado ? "Falta publicarla" : "Pendiente",
    },
    ...(economia
      ? [
          {
            href: "economia",
            titulo: "5. Pérdidas y ganancias",
            detalle: "Ingresos − gastos",
            estado: (economia.resumen.beneficio >= 0 ? "ok" : "pendiente") as Estado,
            texto: `${economia.resumen.beneficio >= 0 ? "+" : ""}${formatearPrecio(economia.resumen.beneficio)}`,
          },
        ]
      : []),
  ];

  const kpis = [
    { titulo: "Inscritos confirmados", valor: String(confirmados), nota: pendientesPago > 0 ? `+${pendientesPago} pendientes de pago` : "Todos con el pago confirmado" },
    {
      titulo: "Plazas libres",
      valor: plazasLibres == null ? "Sin límite" : String(plazasLibres),
      nota: `Lista de espera: ${enEspera}`,
    },
    ...(economia
      ? [
          {
            titulo: "Cobrado",
            valor: formatearPrecio(economia.resumen.ingresosInscripciones),
            nota: economia.resumen.pendienteCobro > 0 ? `${formatearPrecio(economia.resumen.pendienteCobro)} por cobrar` : "Nada pendiente de cobro",
          },
          {
            titulo: "Resultado",
            valor: `${economia.resumen.beneficio >= 0 ? "+" : ""}${formatearPrecio(economia.resumen.beneficio)}`,
            nota: "Ingresos menos gastos",
          },
        ]
      : [{ titulo: "Precio", valor: formatearPrecio(torneo.precio_cents), nota: "Por jugador" }]),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className={`grid gap-3 sm:grid-cols-2 ${pasos.length === 5 ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
        {pasos.map((paso) => (
          <Link
            key={paso.href}
            href={`/admin/torneos/${id}/${paso.href}`}
            className="card-ajag flex flex-col gap-1 p-4 transition hover:border-ajag-verde-600 hover:shadow-sm"
          >
            <span className="text-sm font-semibold text-ajag-verde-900">{paso.titulo}</span>
            <span className="text-xs text-ajag-gris-500">{paso.detalle}</span>
            <span className={`mt-2 text-xs font-semibold ${claseEstado[paso.estado]}`}>
              {marca[paso.estado]} {paso.texto}
            </span>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.titulo} className="card-ajag p-4">
            <p className="text-xs text-ajag-gris-500">{k.titulo}</p>
            <p className="mt-1 font-display text-2xl font-semibold text-ajag-verde-900">{k.valor}</p>
            <p className="mt-0.5 text-xs text-ajag-gris-500">{k.nota}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
