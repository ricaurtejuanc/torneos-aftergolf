import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Link2, Mail, MessageCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { construirMensajeWhatsapp, urlCompartirWhatsapp } from "@/lib/whatsapp";
import { CopiarTexto } from "./copiar-enlace";

export const metadata: Metadata = { title: "Compartir torneo · Admin" };

/** Pestaña "Compartir" de la ficha: difundir el torneo y avisar a los jugadores. */
export default async function CompartirTorneoPage({ params }: PageProps<"/admin/torneos/[id]/compartir">) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: torneo } = await supabase.from("torneos").select("*").eq("id", id).maybeSingle();
  if (!torneo) notFound();

  // El dominio actual es el del organizador (proxy.ts ya lo resolvió).
  const host = (await headers()).get("host");
  const url = `https://${host}/torneos/${torneo.slug}`;
  const mensaje = construirMensajeWhatsapp(torneo, url);
  const publicado = torneo.estado !== "borrador";

  return (
    <div className="flex flex-col gap-4">
      {!publicado ? (
        <div className="rounded-2xl border border-ajag-oro-500 bg-ajag-oro-500/10 px-4 py-3 text-sm text-ajag-oro-700">
          El torneo está en borrador: los jugadores no podrán ver la página hasta que lo publiques
          en{" "}
          <Link href={`/admin/torneos/${id}/editar`} className="font-semibold underline">
            Cartel y datos
          </Link>
          .
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card-ajag flex flex-col gap-3 p-5">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ajag-verde-900">
            <MessageCircle size={18} /> WhatsApp
          </h2>
          <p className="text-sm text-ajag-gris-500">
            Mensaje listo con fecha, campo, precio y enlace de inscripción. Elige tú el grupo al que
            enviarlo.
          </p>
          <pre className="whitespace-pre-wrap rounded-xl bg-ajag-verde-50 p-3 font-sans text-xs text-ajag-verde-900">
            {mensaje}
          </pre>
          <div className="flex flex-wrap gap-2">
            <a
              href={urlCompartirWhatsapp(mensaje)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-ajag-verde-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-ajag-verde-600"
            >
              <MessageCircle size={15} /> Abrir WhatsApp
            </a>
            <CopiarTexto texto={mensaje} etiqueta="Copiar mensaje" />
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="card-ajag flex flex-col gap-3 p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ajag-verde-900">
              <Link2 size={18} /> Enlace del torneo
            </h2>
            <p className="break-all rounded-xl bg-ajag-gris-100 px-3 py-2 text-sm text-ajag-verde-900">{url}</p>
            <div>
              <CopiarTexto texto={url} etiqueta="Copiar enlace" />
            </div>
          </div>

          <div className="card-ajag flex flex-col gap-2 p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ajag-verde-900">
              <Mail size={18} /> Avisar a los inscritos por email
            </h2>
            <p className="text-sm text-ajag-gris-500">
              El aviso se envía al publicar: marca &quot;Avisar por email a los participantes&quot; al
              publicar los{" "}
              <Link href={`/admin/torneos/${id}/salidas`} className="font-semibold text-ajag-verde-700 underline">
                horarios
              </Link>{" "}
              o la{" "}
              <Link href={`/admin/torneos/${id}/resultados`} className="font-semibold text-ajag-verde-700 underline">
                clasificación
              </Link>
              .
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
