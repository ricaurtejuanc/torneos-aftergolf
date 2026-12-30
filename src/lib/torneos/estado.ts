import type { EstadoTorneo } from "@/types/database";

export const ESTADO_TORNEO: Record<EstadoTorneo, { texto: string; clase: string; efecto: string }> = {
  borrador: {
    texto: "Borrador",
    clase: "bg-ajag-gris-100 text-ajag-gris-500",
    efecto: "Oculto: los jugadores no lo ven",
  },
  publicado: {
    texto: "Abierto",
    clase: "bg-ajag-verde-50 text-ajag-verde-700",
    efecto: "Visible y con inscripciones abiertas",
  },
  cerrado: {
    texto: "Completo",
    clase: "bg-ajag-oro-500/20 text-ajag-oro-700",
    efecto: "Visible, sin admitir inscripciones",
  },
  finalizado: {
    texto: "Disputado",
    clase: "bg-ajag-verde-900 text-white",
    efecto: "Ya jugado: pasa a los anteriores",
  },
  cancelado: {
    texto: "Cancelado",
    clase: "bg-ajag-rojo-600/10 text-ajag-rojo-600",
    efecto: "No se juega",
  },
};

export const ESTADOS_TORNEO = Object.keys(ESTADO_TORNEO) as EstadoTorneo[];
