"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface PestanaTorneo {
  /** Segmento tras /admin/torneos/[id] ("" para el resumen). */
  segmento: string;
  label: string;
  /** Otros segmentos que también marcan esta pestaña (p. ej. pagos en Inscritos). */
  tambien?: string[];
  aviso?: number | string | null;
}

/** Pestañas de la ficha de un torneo: cada una es su propia página. */
export function PestanasTorneo({ torneoId, pestanas }: { torneoId: string; pestanas: PestanaTorneo[] }) {
  const pathname = usePathname();
  const base = `/admin/torneos/${torneoId}`;
  const actual = pathname.slice(base.length).split("/")[1] ?? "";

  return (
    <nav className="-mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-ajag-gris-200 px-1 print:hidden">
      {pestanas.map((p) => {
        const sel = actual === p.segmento || (p.tambien ?? []).includes(actual);
        return (
          <Link
            key={p.segmento}
            href={p.segmento ? `${base}/${p.segmento}` : base}
            className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-[3px] px-3 py-2.5 text-sm font-semibold transition ${
              sel
                ? "border-ajag-verde-700 text-ajag-verde-900"
                : "border-transparent text-ajag-gris-500 hover:text-ajag-verde-900"
            }`}
          >
            {p.label}
            {p.aviso ? (
              <span className="rounded-full bg-ajag-oro-500 px-1.5 text-xs font-bold text-ajag-verde-900">
                {p.aviso}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

/** Dentro de "Inscritos y pagos": cambiar entre la lista de inscritos y los pagos. */
export function SubpestanasInscritos({ torneoId }: { torneoId: string }) {
  const pathname = usePathname();
  const base = `/admin/torneos/${torneoId}`;
  const opciones = [
    { href: `${base}/inscritos`, label: "Inscritos" },
    { href: `${base}/pagos`, label: "Pagos" },
  ];
  if (!opciones.some((o) => pathname.startsWith(o.href))) return null;
  return (
    <div className="mb-5 flex gap-2 print:hidden">
      {opciones.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
            pathname.startsWith(o.href)
              ? "bg-ajag-verde-900 text-white"
              : "border border-ajag-gris-200 bg-white text-ajag-verde-900 hover:border-ajag-verde-600"
          }`}
        >
          {o.label}
        </Link>
      ))}
    </div>
  );
}
