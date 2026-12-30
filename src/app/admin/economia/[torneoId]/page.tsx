import { redirect } from "next/navigation";

// La economía de cada torneo vive ahora en su ficha (pestaña "Pérdidas y
// ganancias"); esta ruta queda para enlaces antiguos.
export default async function EconomiaTorneoRedirect({ params }: PageProps<"/admin/economia/[torneoId]">) {
  const { torneoId } = await params;
  redirect(`/admin/torneos/${torneoId}/economia`);
}
