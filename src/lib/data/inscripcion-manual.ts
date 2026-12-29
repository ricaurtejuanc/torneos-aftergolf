import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, SexoJugador } from "@/types/database";
import { generarLicenciaUnica } from "@/lib/data/jugadores";
import { enviarEmailInscripcionConfirmada, enviarEmailInscripcionRecibida } from "@/lib/email";
import type { OrganizadorEmailInfo } from "@/lib/data/organizador";

/**
 * Inscripción hecha por el organizador desde el panel, a mano o desde un
 * Excel: para jugadores que se apuntan por WhatsApp, por teléfono o en el
 * club, sin pasar por la web.
 *
 * Sigue las mismas reglas que la inscripción de invitado de la web
 * (src/app/torneos/[slug]/inscripcion/actions.ts): reutiliza la ficha del
 * jugador en este organizador por licencia (o por email si no tiene
 * licencia), nunca pisa los datos de un jugador con cuenta, respeta el cupo
 * (lista de espera si está lleno, salvo que el organizador fuerce la plaza)
 * y crea su pedido de pago. Se usa con el cliente de servicio, después de
 * comprobar que quien la hace es admin del organizador del torneo.
 */

export type DatosInscripcionManual = {
  nombre: string;
  apellidos: string;
  /** null: sin licencia federativa, se genera un código AJAG###### */
  licencia: string | null;
  email: string | null;
  telefono: string | null;
  sexo: SexoJugador | null;
  handicap: number | null;
  esSocio: boolean;
  juegaCon: string[];
};

export type TorneoInscripcionManual = {
  id: string;
  nombre: string;
  fecha: string;
  organizador_id: string | null;
  cupo_maximo: number | null;
  precio_cents: number;
  precio_socio_cents: number | null;
  modo_pago: string | null;
};

export type ResultadoInscripcionManual =
  | { ok: true; estado: "confirmada" | "pendiente_pago" | "en_lista_espera"; reactivada: boolean }
  | { ok: false; error: string };

export async function inscribirManualmente(
  admin: SupabaseClient<Database>,
  torneo: TorneoInscripcionManual,
  datos: DatosInscripcionManual,
  opciones: {
    /** Ya ha pagado (en efectivo, Bizum al organizador...): queda confirmada. */
    pagado: boolean;
    /** Darle plaza aunque el cupo esté lleno. */
    forzarPlaza: boolean;
    enviarEmail: boolean;
    /** usuarios_admin.id (pedidos_pago.confirmado_por apunta ahí, no a auth.users). */
    adminUserId: string;
    organizador: OrganizadorEmailInfo | null;
  },
): Promise<ResultadoInscripcionManual> {
  const organizadorId = torneo.organizador_id ?? "";

  // Ficha del jugador en ESTE organizador: por licencia; sin licencia, por
  // email entre los jugadores sin cuenta (mismo criterio que la web).
  const { data: existente } = datos.licencia
    ? await admin
        .from("jugadores")
        .select("id, user_id, licencia_federativa")
        .eq("licencia_federativa", datos.licencia)
        .eq("organizador_id", organizadorId)
        .maybeSingle()
    : datos.email
      ? await admin
          .from("jugadores")
          .select("id, user_id, licencia_federativa")
          .is("user_id", null)
          .eq("email", datos.email)
          .eq("organizador_id", organizadorId)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle()
      : { data: null };

  let jugadorId: string;
  let licencia: string;
  if (existente) {
    jugadorId = existente.id;
    licencia = existente.licencia_federativa ?? (await generarLicenciaUnica(admin));
    // Un jugador con cuenta mantiene sus datos; a uno sin cuenta se le
    // actualiza lo que el organizador haya escrito (sin borrar lo que deje
    // en blanco).
    if (existente.user_id == null) {
      const cambios: Database["public"]["Tables"]["jugadores"]["Update"] = {
        nombre: datos.nombre,
        apellidos: datos.apellidos,
        licencia_federativa: licencia,
      };
      if (datos.email) cambios.email = datos.email;
      if (datos.telefono) cambios.telefono = datos.telefono;
      if (datos.sexo) cambios.sexo = datos.sexo;
      if (datos.handicap != null) cambios.handicap = datos.handicap;
      await admin.from("jugadores").update(cambios).eq("id", jugadorId);
    }
  } else {
    licencia = datos.licencia ?? (await generarLicenciaUnica(admin));
    const { data: nuevo, error } = await admin
      .from("jugadores")
      .insert({
        nombre: datos.nombre,
        apellidos: datos.apellidos,
        email: datos.email,
        telefono: datos.telefono,
        licencia_federativa: licencia,
        sexo: datos.sexo,
        handicap: datos.handicap,
        user_id: null,
        organizador_id: torneo.organizador_id,
      })
      .select("id")
      .single();
    if (error || !nuevo) {
      console.error("Error creando jugador (inscripción manual):", error);
      return { ok: false, error: "No se ha podido crear la ficha del jugador." };
    }
    jugadorId = nuevo.id;
  }

  const { data: inscripcionPrevia } = await admin
    .from("inscripciones")
    .select("id, estado")
    .eq("torneo_id", torneo.id)
    .eq("jugador_id", jugadorId)
    .maybeSingle();
  if (inscripcionPrevia && inscripcionPrevia.estado !== "cancelada" && inscripcionPrevia.estado !== "carrito") {
    return { ok: false, error: "Ya está inscrito en este torneo." };
  }

  let hayHueco = true;
  if (torneo.cupo_maximo != null && !opciones.forzarPlaza) {
    const { data: cupo } = await admin
      .from("torneos_cupo")
      .select("inscritos")
      .eq("torneo_id", torneo.id)
      .maybeSingle();
    hayHueco = (cupo?.inscritos ?? 0) < torneo.cupo_maximo;
  }

  const precio =
    datos.esSocio && torneo.precio_socio_cents != null ? torneo.precio_socio_cents : torneo.precio_cents;
  const base = {
    sexo: datos.sexo,
    licencia_federativa: licencia,
    handicap_snapshot: datos.handicap,
    juega_con_licencias: datos.juegaCon.filter((l) => l.toUpperCase() !== licencia.toUpperCase()),
    es_socio: datos.esSocio && torneo.precio_socio_cents != null,
    precio_cents: precio,
    nota_cancelacion: null,
  };

  let estado: "confirmada" | "pendiente_pago" | "en_lista_espera";
  let pedidoId: string | null = null;
  if (!hayHueco) {
    estado = "en_lista_espera";
  } else {
    const pagaEnClub = torneo.modo_pago === "club";
    const confirmado = opciones.pagado || pagaEnClub;
    estado = confirmado ? "confirmada" : "pendiente_pago";
    const ahora = new Date().toISOString();
    const { data: pedido, error } = await admin
      .from("pedidos_pago")
      .insert({
        user_id: null,
        torneo_id: torneo.id,
        metodo_pago: pagaEnClub || opciones.pagado ? "club" : "bizum",
        estado: confirmado ? "confirmado" : "pendiente_confirmacion",
        total_cents: precio,
        confirmado_at: confirmado ? ahora : null,
        confirmado_por: confirmado ? opciones.adminUserId : null,
        notas_admin: opciones.pagado
          ? "Inscrito por el organizador · pagado fuera de la web"
          : "Inscrito por el organizador",
      })
      .select("id")
      .single();
    if (error || !pedido) {
      console.error("Error creando pedido (inscripción manual):", error);
      return { ok: false, error: "No se ha podido crear el pago de la inscripción." };
    }
    pedidoId = pedido.id;
  }

  // Una inscripción cancelada se reactiva (solo puede haber una por jugador
  // y torneo).
  const { error: errorInscripcion } = inscripcionPrevia
    ? await admin
        .from("inscripciones")
        .update({ ...base, estado, pedido_pago_id: pedidoId })
        .eq("id", inscripcionPrevia.id)
    : await admin.from("inscripciones").insert({
        ...base,
        torneo_id: torneo.id,
        jugador_id: jugadorId,
        estado,
        pedido_pago_id: pedidoId,
      });
  if (errorInscripcion) {
    console.error("Error creando inscripción manual:", errorInscripcion);
    return { ok: false, error: "No se ha podido guardar la inscripción." };
  }

  if (opciones.enviarEmail && datos.email && estado !== "en_lista_espera") {
    const args = {
      destinatario: datos.email,
      nombre: datos.nombre,
      items: [{ torneoNombre: torneo.nombre, torneoFecha: torneo.fecha, precioCents: precio }],
      organizador: opciones.organizador,
    };
    if (estado === "confirmada") await enviarEmailInscripcionConfirmada(args);
    else await enviarEmailInscripcionRecibida(args);
  }

  return { ok: true, estado, reactivada: Boolean(inscripcionPrevia) };
}

export function leerSexo(valor: unknown): SexoJugador | null {
  const t = String(valor ?? "").trim().toLowerCase();
  if (["f", "d", "mujer", "femenino", "dama"].includes(t)) return "femenino";
  if (["h", "c", "v", "hombre", "masculino", "caballero", "varon", "varón"].includes(t)) return "masculino";
  return null; // "M" es ambiguo (mujer / masculino): mejor sin sexo que con el equivocado.
}
