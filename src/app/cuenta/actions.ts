"use server";

import { revalidatePath } from "next/cache";
import { claveLicencia } from "@/lib/salidas/generar";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { obtenerOrganizadorIdActual } from "@/lib/data/organizador";

export async function cerrarSesion() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function marcarPedidoComoPagado(pedidoId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Sesión no válida.");

  const { error } = await supabase
    .from("pedidos_pago")
    .update({ estado: "marcado_pagado", marcado_pagado_at: new Date().toISOString() })
    .eq("id", pedidoId)
    .eq("user_id", user.id)
    .eq("estado", "pendiente_confirmacion");

  if (error) throw error;
  revalidatePath("/cuenta");
}

export async function actualizarPerfil(
  _prevState: { ok: boolean; error: string | null },
  formData: FormData,
): Promise<{ ok: boolean; error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sesión no válida." };

  const nombre = String(formData.get("nombre") ?? "").trim();
  const apellidos = String(formData.get("apellidos") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim() || null;
  const licencia_federativa = String(formData.get("licencia_federativa") ?? "").trim() || null;
  const telefono = String(formData.get("telefono") ?? "").trim() || null;
  const sexoRaw = String(formData.get("sexo") ?? "");
  const sexo = sexoRaw === "masculino" || sexoRaw === "femenino" ? sexoRaw : null;
  const handicapRaw = String(formData.get("handicap") ?? "").trim().replace(",", ".");
  const handicap = handicapRaw ? Number(handicapRaw) : null;

  if (!nombre) return { ok: false, error: "El nombre es obligatorio." };
  if (handicapRaw && Number.isNaN(handicap)) {
    return { ok: false, error: "El hándicap debe ser un número." };
  }

  // Cada organizador es independiente: sin este filtro, .update() modifica
  // TODAS las fichas de este usuario en TODOS los clubes en los que tenga
  // una (jugadores ya no es único solo por user_id, sino por
  // user_id+organizador_id).
  const organizadorIdActual = await obtenerOrganizadorIdActual();
  let queryUpdate = supabase
    .from("jugadores")
    .update({ nombre, apellidos, email, licencia_federativa, telefono, sexo, handicap })
    .eq("user_id", user.id);
  queryUpdate = organizadorIdActual
    ? queryUpdate.eq("organizador_id", organizadorIdActual)
    : queryUpdate.is("organizador_id", null);
  const { error } = await queryUpdate;

  if (error) {
    if (error.code === "23505" && error.message.includes("licencia_federativa")) {
      return {
        ok: false,
        error: "Ya existe un jugador registrado con esa licencia federativa. Revisa el número e inténtalo de nuevo.",
      };
    }
    return { ok: false, error: error.message };
  }

  revalidatePath("/cuenta");
  return { ok: true, error: null };
}

export type EstadoJuegaCon = {
  ok: boolean;
  error: string | null;
  /** Por cada licencia guardada, el nombre del inscrito en ese torneo (o null si aún no lo está). */
  companeros?: { licencia: string; nombre: string | null }[];
};

const MAX_COMPANEROS = 3;

/**
 * El jugador indica, después de inscribirse, con quién quiere jugar (por
 * ejemplo, un amigo que se apunta más tarde). Se guarda igual que en el
 * formulario de inscripción (inscripciones.juega_con_licencias), y el
 * generador de salidas agrupa en los dos sentidos: basta con que uno de los
 * dos lo indique.
 */
export async function actualizarJuegaCon(
  inscripcionId: string,
  licenciasEscritas: string[],
): Promise<EstadoJuegaCon> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sesión no válida." };

  // RLS solo deja leer y actualizar las inscripciones del propio jugador.
  const { data: inscripcionRaw } = await supabase
    .from("inscripciones")
    .select("id, estado, torneo_id, licencia_federativa, jugadores(user_id), torneos(fecha)")
    .eq("id", inscripcionId)
    .maybeSingle();
  const inscripcion = inscripcionRaw as unknown as {
    id: string;
    estado: string;
    torneo_id: string;
    licencia_federativa: string | null;
    jugadores: { user_id: string | null } | null;
    torneos: { fecha: string } | null;
  } | null;

  if (!inscripcion || inscripcion.jugadores?.user_id !== user.id) {
    return { ok: false, error: "No se ha encontrado la inscripción." };
  }
  if (inscripcion.estado === "cancelada") {
    return { ok: false, error: "Esta inscripción está cancelada." };
  }
  const hoy = new Date().toISOString().slice(0, 10);
  if (!inscripcion.torneos || inscripcion.torneos.fecha < hoy) {
    return { ok: false, error: "El torneo ya se ha jugado." };
  }

  const propia = inscripcion.licencia_federativa?.trim().toUpperCase();
  const licencias = [
    ...new Set(licenciasEscritas.map(claveLicencia).filter((l) => l && l !== claveLicencia(propia))),
  ].slice(0, MAX_COMPANEROS);

  const { error } = await supabase
    .from("inscripciones")
    .update({ juega_con_licencias: licencias })
    .eq("id", inscripcionId);
  if (error) return { ok: false, error: "No se ha podido guardar. Inténtalo de nuevo." };

  // Confirmación para el jugador: quién de esas licencias está ya inscrito en
  // el torneo. Un jugador no puede leer las inscripciones de otros (RLS), así
  // que se consulta con el cliente de servicio y solo se devuelve el nombre
  // de las licencias que él mismo ha escrito.
  let companeros: { licencia: string; nombre: string | null }[] = licencias.map((licencia) => ({
    licencia,
    nombre: null,
  }));
  if (licencias.length > 0) {
    const admin = createAdminClient();
    const { data: inscritos } = await admin
      .from("inscripciones")
      .select("licencia_federativa, jugadores(nombre, apellidos)")
      .eq("torneo_id", inscripcion.torneo_id)
      .neq("estado", "cancelada")
      .not("licencia_federativa", "is", null);
    const nombrePorLicencia = new Map(
      ((inscritos ?? []) as unknown as {
        licencia_federativa: string | null;
        jugadores: { nombre: string; apellidos: string } | null;
      }[]).map((i) => [
        claveLicencia(i.licencia_federativa),
        i.jugadores ? `${i.jugadores.nombre} ${i.jugadores.apellidos}`.trim() : null,
      ]),
    );
    companeros = licencias.map((licencia) => ({ licencia, nombre: nombrePorLicencia.get(licencia) ?? null }));
  }

  revalidatePath("/cuenta");
  return { ok: true, error: null, companeros };
}

