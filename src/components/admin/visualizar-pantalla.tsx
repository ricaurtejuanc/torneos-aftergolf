import { Eye } from "lucide-react";

/**
 * Botón "Visualizar pantalla" de las secciones del admin que publican algo
 * para los jugadores: abre en otra pestaña la página pública tal y como la
 * verán. Con `vistaPrevia`, esa página enseña también lo que aún está en
 * borrador (solo a un admin del organizador), para ver cómo queda antes de
 * publicarlo.
 */
export function VisualizarPantalla({
  href,
  vistaPrevia = false,
  className = "",
  texto = "Visualizar pantalla",
}: {
  href: string;
  vistaPrevia?: boolean;
  className?: string;
  texto?: string;
}) {
  const destino = vistaPrevia ? `${href}${href.includes("?") ? "&" : "?"}vista_previa=1` : href;
  return (
    <a
      href={destino}
      target="_blank"
      rel="noreferrer"
      className={`inline-flex items-center gap-1.5 rounded-full border border-ajag-verde-700 px-3 py-1.5 text-xs font-medium text-ajag-verde-700 transition hover:bg-ajag-verde-50 print:hidden ${className}`}
    >
      <Eye size={14} /> {texto}
    </a>
  );
}
