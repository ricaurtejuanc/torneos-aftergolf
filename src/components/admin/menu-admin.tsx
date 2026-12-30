"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Home, Settings, Trophy, Users, Wallet, type LucideIcon } from "lucide-react";

export type ClaveIconoGrupo = "inicio" | "torneos" | "personas" | "dinero" | "club";

const ICONOS: Record<ClaveIconoGrupo, LucideIcon> = {
  inicio: Home,
  torneos: Trophy,
  personas: Users,
  dinero: Wallet,
  club: Settings,
};

export interface EnlaceMenu {
  href: string;
  label: string;
  /** Número a resaltar (pagos por confirmar, consultas sin leer...). */
  aviso?: number;
}

export interface GrupoMenu {
  clave: ClaveIconoGrupo;
  label: string;
  /** Un grupo sin enlaces es un enlace directo (Inicio). */
  href?: string;
  enlaces: EnlaceMenu[];
}

function activo(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  if (href === "/admin/torneos") {
    // "Mis torneos" sigue marcado dentro de la ficha de un torneo, pero no
    // en "Crear torneo".
    return pathname === href || (pathname.startsWith(`${href}/`) && !pathname.startsWith(`${href}/nuevo`));
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Menú del panel agrupado (Inicio, Torneos, Personas, Dinero, Mi club) en
 * vez de una lista larga de opciones sueltas. El grupo de la página actual
 * se abre solo; los demás se despliegan al pulsarlos.
 */
export function MenuAdmin({ grupos, movil = false }: { grupos: GrupoMenu[]; movil?: boolean }) {
  const pathname = usePathname();
  const grupoActual = grupos.find((g) =>
    g.href ? activo(pathname, g.href) : g.enlaces.some((e) => activo(pathname, e.href)),
  )?.clave;
  const [abiertos, setAbiertos] = useState<Set<string>>(
    () => new Set(movil ? [] : [grupoActual ?? "torneos"]),
  );
  const [menuMovilAbierto, setMenuMovilAbierto] = useState(false);

  function alternar(clave: string) {
    setAbiertos((prev) => {
      const nuevo = new Set(prev);
      if (nuevo.has(clave)) nuevo.delete(clave);
      else nuevo.add(clave);
      return nuevo;
    });
  }

  const lista = (
    <nav className="flex flex-col gap-1">
      {grupos.map((grupo) => {
        const Icono = ICONOS[grupo.clave];
        const avisos = grupo.enlaces.reduce((acc, e) => acc + (e.aviso ?? 0), 0);
        const esActual = grupo.clave === grupoActual;
        const claseGrupo = `flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
          esActual ? "bg-ajag-verde-50 text-ajag-verde-900" : "text-ajag-verde-900/80 hover:bg-ajag-verde-50"
        }`;
        const contador =
          avisos > 0 ? (
            <span className="ml-auto rounded-full bg-ajag-oro-500 px-2 text-xs font-bold text-ajag-verde-900">
              {avisos}
            </span>
          ) : null;

        if (grupo.href) {
          return (
            <Link key={grupo.clave} href={grupo.href} className={claseGrupo} onClick={() => setMenuMovilAbierto(false)}>
              <Icono size={17} /> {grupo.label}
              {contador}
            </Link>
          );
        }

        const abierto = abiertos.has(grupo.clave) || esActual;
        return (
          <div key={grupo.clave}>
            <button type="button" onClick={() => alternar(grupo.clave)} className={claseGrupo} aria-expanded={abierto}>
              <Icono size={17} /> {grupo.label}
              {contador ?? <span className="ml-auto" />}
              <ChevronDown size={15} className={`shrink-0 transition ${abierto ? "rotate-180" : ""}`} />
            </button>
            {abierto ? (
              <ul className="mb-1 ml-5 mt-0.5 flex flex-col gap-0.5 border-l border-ajag-gris-100 pl-3">
                {grupo.enlaces.map((enlace) => {
                  const sel = activo(pathname, enlace.href);
                  return (
                    <li key={enlace.href}>
                      <Link
                        href={enlace.href}
                        onClick={() => setMenuMovilAbierto(false)}
                        className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition ${
                          sel
                            ? "bg-ajag-verde-700 font-medium text-white"
                            : "text-ajag-verde-900/75 hover:bg-ajag-verde-50 hover:text-ajag-verde-900"
                        }`}
                      >
                        {enlace.label}
                        {enlace.aviso ? (
                          <span
                            className={`ml-auto rounded-full px-1.5 text-xs font-bold ${
                              sel ? "bg-white text-ajag-verde-900" : "bg-ajag-oro-500 text-ajag-verde-900"
                            }`}
                          >
                            {enlace.aviso}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </nav>
  );

  if (!movil) return lista;

  return (
    <div className="mb-4 print:hidden">
      <button
        type="button"
        onClick={() => setMenuMovilAbierto((v) => !v)}
        className="flex w-full items-center justify-between rounded-xl border border-ajag-gris-200 bg-white px-4 py-2.5 text-sm font-semibold text-ajag-verde-900"
        aria-expanded={menuMovilAbierto}
      >
        Menú del panel
        <ChevronDown size={16} className={`transition ${menuMovilAbierto ? "rotate-180" : ""}`} />
      </button>
      {menuMovilAbierto ? <div className="card-ajag mt-2 p-2">{lista}</div> : null}
    </div>
  );
}
