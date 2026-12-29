import { createClient } from "@/lib/supabase/server";
import { obtenerOrganizadorIdActual } from "@/lib/data/organizador";
import type { CategoriaExtra } from "@/types/database";

/**
 * Número de Bizum del organizador actual, o "" si no lo ha configurado.
 * Antes devolvía el número de AJAG como valor por defecto, así que un club
 * nuevo sin Bizum configurado enseñaba a sus jugadores el número de otro.
 */
export async function obtenerBizumNumero(): Promise<string> {
  const organizadorId = await obtenerOrganizadorIdActual();
  if (!organizadorId) return "";

  const supabase = await createClient();
  const { data } = await supabase
    .from("configuracion")
    .select("valor")
    .eq("clave", "bizum_numero")
    .eq("organizador_id", organizadorId)
    .maybeSingle();

  return typeof data?.valor === "string" ? data.valor.trim() : "";
}

/** Teléfono de WhatsApp para gestionar inscripciones fuera de la web, si el organizador lo ha configurado. */
export async function obtenerWhatsappTelefono(): Promise<string | null> {
  const organizadorId = await obtenerOrganizadorIdActual();
  if (!organizadorId) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("configuracion")
    .select("valor")
    .eq("clave", "whatsapp_telefono")
    .eq("organizador_id", organizadorId)
    .maybeSingle();

  return typeof data?.valor === "string" && data.valor.trim() ? data.valor : null;
}

export async function obtenerDatosPago() {
  const organizadorId = await obtenerOrganizadorIdActual();
  if (!organizadorId) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("organizadores")
    .select("bizum_numero, bizum_nombre, transferencia_numero, transferencia_nombre")
    .eq("id", organizadorId)
    .maybeSingle();

  return data ?? null;
}

export async function obtenerCategoriasExtras(): Promise<CategoriaExtra[]> {
  const organizadorId = await obtenerOrganizadorIdActual();
  if (!organizadorId) return [];

  const supabase = await createClient();
  const { data } = await supabase
    .from("configuracion")
    .select("valor")
    .eq("clave", "categorias_extras")
    .eq("organizador_id", organizadorId)
    .maybeSingle();

  return Array.isArray(data?.valor) ? (data.valor as CategoriaExtra[]) : [];
}

/**
 * Si este organizador lleva o no la economía (ingresos/gastos) en la
 * plataforma. Por defecto sí: la sección ya existía cuando se añadió el
 * interruptor, así que un club que no haya tocado nada la sigue viendo igual;
 * quien no quiera llevarla la apaga desde /admin/economia.
 */
export async function economiaActiva(organizadorId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("configuracion")
    .select("valor")
    .eq("clave", "economia_activa")
    .eq("organizador_id", organizadorId)
    .maybeSingle();

  return typeof data?.valor === "boolean" ? data.valor : true;
}

/** Datos identificativos del titular del sitio (LSSI art. 10), que se
 * muestran en Aviso legal / Privacidad. Cada organizador rellena los suyos
 * en /admin/configuracion. */
export type DatosLegales = { razon_social: string; nif: string; domicilio: string; email: string };

export async function obtenerDatosLegales(): Promise<DatosLegales | null> {
  const organizadorId = await obtenerOrganizadorIdActual();
  if (!organizadorId) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("configuracion")
    .select("valor")
    .eq("clave", "datos_legales")
    .eq("organizador_id", organizadorId)
    .maybeSingle();

  const valor = data?.valor as Partial<DatosLegales> | null | undefined;
  if (!valor || typeof valor !== "object") return null;
  return {
    razon_social: typeof valor.razon_social === "string" ? valor.razon_social : "",
    nif: typeof valor.nif === "string" ? valor.nif : "",
    domicilio: typeof valor.domicilio === "string" ? valor.domicilio : "",
    email: typeof valor.email === "string" ? valor.email : "",
  };
}
