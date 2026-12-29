"use client";

import { cancelarInscripcion } from "./actions";
import { CancelarConNota } from "@/components/admin/cancelar-con-nota";

export function CancelarInscripcionButton({ inscripcionId }: { inscripcionId: string }) {
  return (
    <CancelarConNota
      onCancelar={(nota) => cancelarInscripcion(inscripcionId, nota)}
      aviso="Se liberará su plaza y el jugador recibirá un email con tu nota."
      claseBoton="rounded-full px-3 py-1 text-xs font-medium text-ajag-gris-500 transition hover:bg-ajag-rojo-600/10 hover:text-ajag-rojo-600 disabled:opacity-50"
    />
  );
}
