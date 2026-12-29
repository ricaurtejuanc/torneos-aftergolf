"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * "Ya he pagado" desde la página de confirmación de la inscripción.
 *
 * Esa página la ven tanto los invitados como los jugadores con sesión, y
 * antes solo actualizaba pedidos de invitado (user_id null): con sesión no
 * se guardaba nada aunque la pantalla dijera que sí, y el organizador seguía
 * viendo "Inscripción realizada". Ahora:
 * - con sesión, se marca SU pedido con su propio cliente (RLS + el trigger
 *   de la migración 070 solo le dejan pasar de pendiente a marcado_pagado);
 * - sin sesión, el pedido de invitado, con el cliente de servicio.
 * Devuelve si de verdad se actualizó algo, para no mentir en la pantalla.
 */
export async function marcarPedidoComoPagadoDesdeConfirmacion(pedidoId: string): Promise<boolean> {
  const cambios = { estado: "marcado_pagado" as const, marcado_pagado_at: new Date().toISOString() };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let actualizado = false;
  if (user) {
    const { data, error } = await supabase
      .from("pedidos_pago")
      .update(cambios)
      .eq("id", pedidoId)
      .eq("user_id", user.id)
      .eq("estado", "pendiente_confirmacion")
      .select("id");
    if (error) throw error;
    actualizado = (data?.length ?? 0) > 0;
  }

  // Invitado (o un pedido de invitado abierto con la sesión iniciada).
  if (!actualizado) {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("pedidos_pago")
      .update(cambios)
      .eq("id", pedidoId)
      .is("user_id", null)
      .eq("estado", "pendiente_confirmacion")
      .select("id");
    if (error) throw error;
    actualizado = (data?.length ?? 0) > 0;
  }

  if (actualizado) {
    revalidatePath("/admin/pedidos");
    revalidatePath("/cuenta");
  }
  return actualizado;
}
