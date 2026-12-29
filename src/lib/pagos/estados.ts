import type { EstadoPedidoPago } from "@/types/database";

/**
 * Cómo se le enseña al ORGANIZADOR el estado de cada pago. La base de datos
 * ya distingue los tres momentos del flujo Bizum/transferencia
 * (pendiente_confirmacion -> marcado_pagado -> confirmado); aquí se les da
 * un nombre que diga qué ha hecho el jugador y qué le toca hacer al
 * organizador, el mismo en Pagos, en los pagos de cada torneo y en la lista
 * de inscritos.
 */
export const ESTADO_PAGO_ADMIN: Record<
  EstadoPedidoPago,
  { texto: string; ayuda: string; clase: string; orden: number }
> = {
  // El jugador pulsó "Ya he pagado": hay que comprobar el Bizum y confirmar.
  marcado_pagado: {
    texto: "Pago confirmado por el jugador",
    ayuda: "Dice que ya ha pagado: comprueba que te ha llegado y confirma.",
    clase: "bg-ajag-oro-500 text-ajag-verde-950",
    orden: 0,
  },
  // Se inscribió pero no avisó del pago (puede que no haya pagado).
  pendiente_confirmacion: {
    texto: "Inscripción realizada",
    ayuda: "Se inscribió pero no ha avisado de que haya pagado.",
    clase: "bg-ajag-gris-100 text-ajag-verde-900",
    orden: 1,
  },
  confirmado: {
    texto: "Pago verificado",
    ayuda: "Confirmado por el organizador (o paga en el club).",
    clase: "bg-ajag-verde-700 text-white",
    orden: 2,
  },
  rechazado: {
    texto: "Rechazado",
    ayuda: "",
    clase: "bg-ajag-rojo-600/10 text-ajag-rojo-700",
    orden: 3,
  },
  cancelado: {
    texto: "Cancelado",
    ayuda: "",
    clase: "bg-ajag-gris-100 text-ajag-gris-500",
    orden: 4,
  },
};

/** Pagos en los que el organizador todavía tiene algo que hacer. */
export const ESTADOS_PAGO_ABIERTOS: EstadoPedidoPago[] = ["marcado_pagado", "pendiente_confirmacion"];

export function esPagoAbierto(estado: EstadoPedidoPago): boolean {
  return ESTADOS_PAGO_ABIERTOS.includes(estado);
}
