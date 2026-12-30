import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { TorneoForm } from "@/components/admin/torneo-form";
import { listarCamposGolf } from "@/lib/data/campos-golf";
import { obtenerCategoriasExtras } from "@/lib/data/configuracion";
import { actualizarTorneo } from "../../actions";
import { EliminarTorneoButton } from "../../eliminar-button";

export const metadata: Metadata = { title: "Editar torneo · Admin" };

export default async function EditarTorneoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: torneo }, { data: ligas }, camposGolf, categoriasExtras] = await Promise.all([
    supabase.from("torneos").select("*").eq("id", id).maybeSingle(),
    supabase.from("ligas_pool").select("*").eq("activa", true).order("nombre"),
    listarCamposGolf(),
    obtenerCategoriasExtras(),
  ]);

  if (!torneo) notFound();

  const accionConId = actualizarTorneo.bind(null, id);

  return (
    <div className="max-w-2xl">
      <TorneoForm
        torneo={torneo}
        ligas={ligas ?? []}
        camposGolf={camposGolf}
        categoriasExtras={categoriasExtras}
        action={accionConId}
        textoBoton="Guardar cambios"
      />
      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ajag-rojo-600/30 p-4">
        <p className="text-sm text-ajag-gris-500">
          Eliminar el torneo borra también sus inscripciones, horarios y clasificación.
        </p>
        <EliminarTorneoButton torneoId={torneo.id} />
      </div>
    </div>
  );
}
