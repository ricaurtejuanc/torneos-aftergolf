import type { EstadoTorneo } from "@/types/database";

export const ESTADO_TORNEO: Record<EstadoTorneo, { texto: string; clase: string }> = {
  borrador: { texto: "Borrador", clase: "bg-ajag-gris-100 text-ajag-gris-500" },
  publicado: { texto: "Publicado", clase: "bg-ajag-verde-50 text-ajag-verde-700" },
  cerrado: { texto: "Completo", clase: "bg-ajag-oro-500/20 text-ajag-oro-700" },
  finalizado: { texto: "Jugado", clase: "bg-ajag-verde-900 text-white" },
  cancelado: { texto: "Cancelado", clase: "bg-ajag-rojo-600/10 text-ajag-rojo-600" },
};
