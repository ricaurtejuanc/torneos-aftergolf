import Link from "next/link";
import Image from "next/image";
import { formatearFechaCorta } from "@/lib/format";
import { EstadoRapido } from "@/components/admin/estado-rapido";
import type { EstadoTorneo } from "@/types/database";

/** Tarjeta de un torneo en el gestor y en el Inicio: abre su ficha. */
export function TarjetaTorneo({
  torneo,
  inscritos,
  pagosPendientes,
}: {
  torneo: {
    id: string;
    nombre: string;
    fecha: string;
    campo_golf: string;
    estado: EstadoTorneo;
    poster_url: string | null;
    poster_focal_x: number;
    poster_focal_y: number;
    cupo_maximo: number | null;
  };
  inscritos: number;
  pagosPendientes: number;
}) {
  const pct = torneo.cupo_maximo ? Math.min(100, Math.round((inscritos / torneo.cupo_maximo) * 100)) : null;
  return (
    <div className="card-ajag relative flex flex-col gap-3 p-4 transition hover:-translate-y-0.5 hover:border-ajag-verde-600 hover:shadow-md">
      {/* El enlace cubre toda la tarjeta; el selector de estado queda por encima. */}
      <Link
        href={`/admin/torneos/${torneo.id}`}
        className="absolute inset-0 rounded-2xl"
        aria-label={torneo.nombre}
      />
      <div className="relative flex h-28 items-end overflow-hidden rounded-xl bg-gradient-to-br from-ajag-verde-700 to-ajag-verde-900 p-3">
        {torneo.poster_url ? (
          <>
            <Image
              src={torneo.poster_url}
              alt=""
              fill
              sizes="(min-width: 1024px) 300px, 50vw"
              className="object-cover"
              style={{ objectPosition: `${torneo.poster_focal_x}% ${torneo.poster_focal_y}%` }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ajag-verde-900/85 to-transparent" />
          </>
        ) : null}
        <span className="absolute right-2 top-2 rounded-lg bg-ajag-oro-500 px-2 py-0.5 text-xs font-bold uppercase text-ajag-verde-900">
          {formatearFechaCorta(torneo.fecha)}
        </span>
        <span className="relative font-display text-base font-semibold leading-tight text-white">
          {torneo.nombre}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm text-ajag-gris-500">{torneo.campo_golf}</span>
        <span className="relative z-10 shrink-0">
          <EstadoRapido torneoId={torneo.id} estado={torneo.estado} />
        </span>
      </div>
      <div>
        {pct != null ? (
          <div className="h-1.5 overflow-hidden rounded-full bg-ajag-gris-100">
            <div className="h-full bg-ajag-verde-500" style={{ width: `${pct}%` }} />
          </div>
        ) : null}
        <p className="mt-1 text-xs text-ajag-gris-500">
          {inscritos}
          {torneo.cupo_maximo ? ` / ${torneo.cupo_maximo}` : ""} inscritos
        </p>
      </div>
      {pagosPendientes > 0 ? (
        <p className="text-xs font-semibold text-ajag-oro-700">
          ● {pagosPendientes} pago{pagosPendientes === 1 ? "" : "s"} por confirmar
        </p>
      ) : torneo.estado === "borrador" ? (
        <p className="text-xs font-semibold text-ajag-gris-500">○ Falta publicarlo</p>
      ) : null}
    </div>
  );
}
