import { createClient } from "@/lib/supabase/server";
import type { EstadoInscripcion, EstadoPedidoPago, SexoJugador } from "@/types/database";

export type InscritoDetallado = {
  inscripcionId: string;
  nombreCompleto: string;
  nombre: string;
  apellidos: string;
  /** El jugador tiene cuenta en la web (su email de acceso no cambia al editar). */
  tieneCuenta: boolean;
  email: string | null;
  telefono: string | null;
  handicap: number | null;
  sexo: SexoJugador | null;
  licenciaFederativa: string | null;
  esSocio: boolean;
  precioCents: number;
  estado: EstadoInscripcion;
  /** Estado del pago asociado (null si no hay pedido: invitados antiguos, importaciones...). */
  estadoPago: EstadoPedidoPago | null;
  createdAt: string;
};

interface InscripcionDetalladaRaw {
  id: string;
  sexo: SexoJugador | null;
  licencia_federativa: string | null;
  handicap_snapshot: number | null;
  es_socio: boolean;
  precio_cents: number;
  estado: EstadoInscripcion;
  created_at: string;
  pedidos_pago: { estado: EstadoPedidoPago } | null;
  jugadores: {
    user_id: string | null;
    nombre: string;
    apellidos: string;
    email: string | null;
    telefono: string | null;
    handicap: number | null;
    sexo: SexoJugador | null;
    licencia_federativa: string | null;
  } | null;
}

/**
 * Lista completa de inscritos de un torneo (para el panel de admin), con
 * todos los estados salvo "carrito" (carritos sin terminar no son
 * inscripciones reales) y "en_lista_espera" (esa va aparte, ver
 * `listarListaEspera` en `lista-espera.ts`). Pensada para verse en tabla y
 * exportarse a XLS.
 */
export async function listarInscritosDetallados(torneoId: string): Promise<InscritoDetallado[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("inscripciones")
    .select(
      "id, sexo, licencia_federativa, handicap_snapshot, es_socio, precio_cents, estado, created_at, pedidos_pago(estado), jugadores(user_id, nombre, apellidos, email, telefono, handicap, sexo, licencia_federativa)",
    )
    .eq("torneo_id", torneoId)
    .not("estado", "in", "(carrito,en_lista_espera)")
    .order("created_at", { ascending: true });

  const filas = (data ?? []) as unknown as InscripcionDetalladaRaw[];

  return filas.map((insc) => {
    const jugador = insc.jugadores;
    return {
      inscripcionId: insc.id,
      nombreCompleto: jugador ? `${jugador.nombre} ${jugador.apellidos}`.trim() : "Jugador",
      nombre: jugador?.nombre ?? "",
      apellidos: jugador?.apellidos ?? "",
      tieneCuenta: Boolean(jugador?.user_id),
      email: jugador?.email ?? null,
      telefono: jugador?.telefono ?? null,
      handicap: insc.handicap_snapshot ?? jugador?.handicap ?? null,
      sexo: insc.sexo ?? jugador?.sexo ?? null,
      licenciaFederativa: insc.licencia_federativa ?? jugador?.licencia_federativa ?? null,
      esSocio: insc.es_socio,
      precioCents: insc.precio_cents,
      estado: insc.estado,
      estadoPago: insc.pedidos_pago?.estado ?? null,
      createdAt: insc.created_at,
    };
  });
}
