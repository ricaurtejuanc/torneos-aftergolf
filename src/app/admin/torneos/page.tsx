import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { TarjetaTorneo } from "./tarjeta-torneo";

export const metadata: Metadata = { title: "Mis torneos · Admin" };

const FILTROS = [
  { clave: "proximos", texto: "Próximos" },
  { clave: "borradores", texto: "Borradores" },
  { clave: "jugados", texto: "Disputados" },
  { clave: "todos", texto: "Todos" },
] as const;
type Filtro = (typeof FILTROS)[number]["clave"];

/**
 * Gestor de torneos: una tarjeta por torneo que abre su ficha, donde está
 * toda su gestión (cartel, inscritos y pagos, horarios, clasificación,
 * pérdidas y ganancias, compartir).
 */
export default async function AdminTorneosPage({ searchParams }: PageProps<"/admin/torneos">) {
  const { ver } = await searchParams;
  const filtro: Filtro = FILTROS.some((f) => f.clave === ver) ? (ver as Filtro) : "proximos";

  const supabase = await createClient();
  const { data: torneos } = await supabase
    .from("torneos")
    .select("id, nombre, fecha, campo_golf, estado, poster_url, poster_focal_x, poster_focal_y, cupo_maximo")
    .order("fecha", { ascending: true });

  const ids = (torneos ?? []).map((t) => t.id);
  const [{ data: inscripciones }, { data: pagos }] = ids.length
    ? await Promise.all([
        supabase
          .from("inscripciones")
          .select("torneo_id")
          .in("torneo_id", ids)
          .in("estado", ["confirmada", "pendiente_pago"]),
        supabase
          .from("pedidos_pago")
          .select("torneo_id")
          .in("torneo_id", ids)
          .in("estado", ["pendiente_confirmacion", "marcado_pagado"]),
      ])
    : [{ data: [] }, { data: [] }];

  const contar = (filas: { torneo_id: string | null }[] | null) => {
    const m = new Map<string, number>();
    for (const f of filas ?? []) if (f.torneo_id) m.set(f.torneo_id, (m.get(f.torneo_id) ?? 0) + 1);
    return m;
  };
  const inscritosPorTorneo = contar(inscripciones);
  const pagosPorTorneo = contar(pagos);

  const hoy = new Date().toISOString().slice(0, 10);
  const enFiltro = (t: NonNullable<typeof torneos>[number], f: Filtro) => {
    if (f === "todos") return true;
    if (f === "borradores") return t.estado === "borrador";
    const jugado = t.fecha < hoy || t.estado === "finalizado";
    return f === "jugados" ? jugado && t.estado !== "borrador" : !jugado && t.estado !== "borrador";
  };
  const conteo = Object.fromEntries(FILTROS.map((f) => [f.clave, (torneos ?? []).filter((t) => enFiltro(t, f.clave)).length]));
  let lista = (torneos ?? []).filter((t) => enFiltro(t, filtro));
  // Lo próximo, de más cercano a más lejano; lo jugado, lo más reciente primero.
  if (filtro !== "proximos") lista = [...lista].reverse();

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">Mis torneos</h1>
        <Link
          href="/admin/torneos/nuevo"
          className="rounded-full bg-ajag-verde-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-ajag-verde-600"
        >
          + Crear torneo
        </Link>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {FILTROS.map((f) => (
          <Link
            key={f.clave}
            href={f.clave === "proximos" ? "/admin/torneos" : `/admin/torneos?ver=${f.clave}`}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              filtro === f.clave
                ? "bg-ajag-verde-900 text-white"
                : "border border-ajag-gris-200 bg-white text-ajag-verde-900 hover:border-ajag-verde-600"
            }`}
          >
            {f.texto} ({conteo[f.clave]})
          </Link>
        ))}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {lista.map((torneo) => (
          <TarjetaTorneo
            key={torneo.id}
            torneo={torneo}
            inscritos={inscritosPorTorneo.get(torneo.id) ?? 0}
            pagosPendientes={pagosPorTorneo.get(torneo.id) ?? 0}
          />
        ))}
      </div>

      {lista.length === 0 ? (
        <div className="card-ajag mt-5 p-8 text-center text-ajag-gris-500">
          {filtro === "proximos"
            ? "No hay torneos próximos publicados."
            : filtro === "borradores"
              ? "No hay torneos en borrador."
              : filtro === "jugados"
                ? "Todavía no hay torneos disputados."
                : "Todavía no hay torneos creados."}{" "}
          <Link href="/admin/torneos/nuevo" className="font-semibold text-ajag-verde-700 underline">
            Crear torneo
          </Link>
        </div>
      ) : null}
    </div>
  );
}
