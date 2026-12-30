import { Eye } from "lucide-react";

/** Banda que avisa al admin de que está viendo un borrador que el público no ve. */
export function AvisoVistaPrevia({ publicado }: { publicado: boolean }) {
  return (
    <div className="mb-4 flex items-start gap-2 rounded-xl border border-ajag-oro-500 bg-ajag-oro-500/10 px-4 py-3 text-sm text-ajag-oro-700">
      <Eye size={16} className="mt-0.5 shrink-0" />
      <span>
        <strong>Vista previa del organizador.</strong>{" "}
        {publicado
          ? "Esto es lo que ven los jugadores ahora mismo."
          : "Todavía no está publicado: los jugadores aún no ven esta pantalla."}
      </span>
    </div>
  );
}
