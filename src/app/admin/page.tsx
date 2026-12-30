import type { Metadata } from "next";
import Link from "next/link";
import { Clock, Mail, Trophy, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioAdmin } from "@/lib/auth";
import { contarPendientesAdmin } from "@/lib/data/avisos-admin";
import { TarjetaTorneo } from "./torneos/tarjeta-torneo";

export const metadata: Metadata = { title: "Panel admin" };

/**
 * Inicio del panel: lo que necesita atención hoy (pagos por confirmar,
 * consultas sin leer, horarios o clasificaciones pendientes) y los
 * próximos torneos, cada uno con un clic a su ficha.
 */
export default async function AdminInicioPage() {
  const supabase = await createClient();
  const admin = await getUsuarioAdmin();
  const { pagosPendientes, consultasSinLeer } = await contarPendientesAdmin();
  // Server Component: la hora se evalúa una vez por request.
  // eslint-disable-next-line react-hooks/purity
  const ahora = Date.now();
  const dia = (desfase: number) => new Date(ahora + desfase * 86400000).toISOString().slice(0, 10);
  const hoy = dia(0);

  const { data: torneos } = await supabase
    .from("torneos")
    .select("id, nombre, fecha, campo_golf, estado, poster_url, poster_focal_x, poster_focal_y, cupo_maximo")
    .neq("estado", "cancelado")
    .neq("estado", "borrador")
    .order("fecha", { ascending: true });
  const filas = torneos ?? [];

  const proximos = filas.filter((t) => t.fecha >= hoy).slice(0, 3);

  // Torneos de los próximos 7 días con los horarios aún sin publicar, y
  // torneos ya jugados (último mes) sin ninguna clasificación publicada.
  const en7dias = dia(7);
  const haceUnMes = dia(-30);
  const candHorarios = filas.filter((t) => t.fecha >= hoy && t.fecha <= en7dias);
  const candClasif = filas.filter((t) => t.fecha < hoy && t.fecha >= haceUnMes);
  const [{ data: salidasPublicadas }, { data: resultadosPublicados }, { data: pdfsPublicados }] = await Promise.all([
    candHorarios.length
      ? supabase.from("salidas").select("torneo_id").in("torneo_id", candHorarios.map((t) => t.id)).eq("estado", "publicado")
      : Promise.resolve({ data: [] as { torneo_id: string }[] }),
    candClasif.length
      ? supabase.from("resultados").select("torneo_id").in("torneo_id", candClasif.map((t) => t.id)).eq("estado", "publicado")
      : Promise.resolve({ data: [] as { torneo_id: string }[] }),
    candClasif.length
      ? supabase
          .from("resultados_pdf_uploads")
          .select("torneo_id")
          .in("torneo_id", candClasif.map((t) => t.id))
          .eq("estado", "publicado")
      : Promise.resolve({ data: [] as { torneo_id: string }[] }),
  ]);
  const conHorarios = new Set((salidasPublicadas ?? []).map((f) => f.torneo_id));
  const conClasif = new Set([...(resultadosPublicados ?? []), ...(pdfsPublicados ?? [])].map((f) => f.torneo_id));
  const sinHorarios = candHorarios.filter((t) => !conHorarios.has(t.id));
  const sinClasificacion = candClasif.filter((t) => !conClasif.has(t.id));

  const ids = proximos.map((t) => t.id);
  const [{ data: inscripciones }, { data: pagos }] = ids.length
    ? await Promise.all([
        supabase.from("inscripciones").select("torneo_id").in("torneo_id", ids).in("estado", ["confirmada", "pendiente_pago"]),
        supabase
          .from("pedidos_pago")
          .select("torneo_id")
          .in("torneo_id", ids)
          .in("estado", ["pendiente_confirmacion", "marcado_pagado"]),
      ])
    : [{ data: [] }, { data: [] }];
  const contar = (filas: { torneo_id: string | null }[] | null, id: string) =>
    (filas ?? []).filter((f) => f.torneo_id === id).length;

  const avisos: { href: string; icono: typeof Wallet; titulo: string; detalle: string }[] = [];
  if (pagosPendientes > 0) {
    avisos.push({
      href: "/admin/pedidos",
      icono: Wallet,
      titulo: `${pagosPendientes} pago${pagosPendientes === 1 ? "" : "s"} por confirmar`,
      detalle: "Jugadores que dicen haber pagado",
    });
  }
  if (consultasSinLeer > 0) {
    avisos.push({
      href: "/admin/consultas",
      icono: Mail,
      titulo: `${consultasSinLeer} consulta${consultasSinLeer === 1 ? "" : "s"} sin leer`,
      detalle: "Mensajes del formulario de contacto",
    });
  }
  for (const t of sinHorarios) {
    avisos.push({
      href: `/admin/torneos/${t.id}/salidas`,
      icono: Clock,
      titulo: "Horarios sin publicar",
      detalle: `${t.nombre} · se juega pronto`,
    });
  }
  for (const t of sinClasificacion) {
    avisos.push({
      href: `/admin/torneos/${t.id}/resultados`,
      icono: Trophy,
      titulo: "Falta la clasificación",
      detalle: `${t.nombre} · ya se ha jugado`,
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">
            Hola{admin?.nombre ? `, ${admin.nombre.split(" ")[0]}` : ""}
          </h1>
          <p className="mt-0.5 text-sm text-ajag-gris-500">
            {avisos.length > 0 ? "Esto es lo que necesita tu atención" : "Todo al día: no hay nada pendiente"}
          </p>
        </div>
        <Link
          href="/admin/torneos/nuevo"
          className="rounded-full bg-ajag-verde-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-ajag-verde-600"
        >
          + Crear torneo
        </Link>
      </div>

      {avisos.length > 0 ? (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {avisos.map((a) => (
            <Link
              key={a.href + a.titulo}
              href={a.href}
              className="card-ajag flex items-start gap-3 p-4 transition hover:border-ajag-verde-600 hover:shadow-sm"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-ajag-oro-500/20 text-ajag-oro-700">
                <a.icono size={19} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-ajag-verde-900">{a.titulo}</span>
                <span className="block text-xs text-ajag-gris-500">{a.detalle}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}

      <div className="mt-8 flex items-center justify-between">
        <h2 className="font-display text-lg font-semibold text-ajag-verde-900">Próximos torneos</h2>
        <Link href="/admin/torneos" className="text-sm font-medium text-ajag-verde-700 hover:underline">
          Ver todos →
        </Link>
      </div>
      {proximos.length > 0 ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {proximos.map((t) => (
            <TarjetaTorneo
              key={t.id}
              torneo={t}
              inscritos={contar(inscripciones, t.id)}
              pagosPendientes={contar(pagos, t.id)}
            />
          ))}
        </div>
      ) : (
        <div className="card-ajag mt-3 p-8 text-center text-ajag-gris-500">
          No hay torneos próximos publicados.{" "}
          <Link href="/admin/torneos/nuevo" className="font-semibold text-ajag-verde-700 underline">
            Crear torneo
          </Link>
        </div>
      )}
    </div>
  );
}
