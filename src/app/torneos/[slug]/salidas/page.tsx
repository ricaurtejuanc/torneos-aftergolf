import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Flag, Clock } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { obtenerTorneoPorSlug } from "@/lib/data/torneos";
import { formatearFecha } from "@/lib/format";
import { PdfPreview } from "@/components/torneos/pdf-preview";
import { AvisoVistaPrevia } from "@/components/torneos/aviso-vista-previa";
import { getUsuarioAdmin } from "@/lib/auth";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const torneo = await obtenerTorneoPorSlug(slug);
  return { title: torneo ? `Salidas — ${torneo.nombre}` : "Salidas" };
}

export default async function SalidasPublicasPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ vista_previa?: string }>;
}) {
  const { slug } = await params;
  const { vista_previa } = await searchParams;
  const torneo = await obtenerTorneoPorSlug(slug);
  if (!torneo) notFound();
  // Un admin del organizador puede ver el cuadro en borrador ("Visualizar
  // pantalla" desde el admin) antes de publicarlo.
  const vistaPrevia = vista_previa === "1" && (await getUsuarioAdmin()) != null;

  // El PDF/foto oficial del club manda si existe: se embebe fijo, igual que
  // la clasificación, en lugar de mostrar el cuadro generado por la app.
  if (torneo.horarios_pdf_url) {
    const esPdf = torneo.horarios_pdf_url.toLowerCase().split("?")[0].endsWith(".pdf");
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        {vistaPrevia ? <AvisoVistaPrevia publicado /> : null}
        <Link href="/horarios" className="text-sm text-ajag-gris-500 hover:underline">
          ← Horarios
        </Link>
        <p className="mt-2 text-xs font-medium uppercase tracking-wide text-ajag-oro-700">
          {formatearFecha(torneo.fecha)}
        </p>
        <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">
          {torneo.nombre}
        </h1>
        <div className="mt-6">
          {esPdf ? (
            <PdfPreview url={torneo.horarios_pdf_url} alt={`Horarios de ${torneo.nombre}`} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={torneo.horarios_pdf_url}
              alt={`Horarios de ${torneo.nombre}`}
              className="w-full rounded-2xl border border-ajag-gris-100"
            />
          )}
        </div>
        <a
          href={torneo.horarios_pdf_url}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-block text-sm font-medium text-ajag-verde-700 hover:underline"
        >
          Abrir en una pestaña nueva ↗
        </a>
      </div>
    );
  }

  const supabase = await createClient();
  const { filas, publicado } = vistaPrevia
    ? await leerCuadroBorrador(supabase, torneo.id)
    : {
        filas:
          (
            await supabase
              .from("salidas_publicadas")
              .select("*")
              .eq("torneo_id", torneo.id)
              .order("numero_grupo", { ascending: true })
          ).data ?? [],
        publicado: true,
      };

  if (filas.length === 0) notFound();

  const modo = filas[0].modo;
  const grupos = new Map<
    string,
    {
      numeroGrupo: number;
      hoyoSalida: number;
      horaSalida: string | null;
      jugadores: { id: string; nombre: string; handicap: number | null }[];
    }
  >();

  for (const fila of filas) {
    if (!grupos.has(fila.grupo_salida_id)) {
      grupos.set(fila.grupo_salida_id, {
        numeroGrupo: fila.numero_grupo,
        hoyoSalida: fila.hoyo_salida,
        horaSalida: fila.hora_salida,
        jugadores: [],
      });
    }
    if (fila.grupo_salida_jugador_id && fila.nombre) {
      grupos.get(fila.grupo_salida_id)!.jugadores.push({
        id: fila.grupo_salida_jugador_id,
        nombre: `${fila.nombre} ${fila.apellidos ?? ""}`.trim(),
        handicap: fila.handicap,
      });
    }
  }

  const gruposOrdenados = Array.from(grupos.values()).sort(
    (a, b) => a.numeroGrupo - b.numeroGrupo,
  );

  const primerGrupo = gruposOrdenados[0];
  const segundoGrupo = gruposOrdenados[1];
  let detalle: string;
  if (modo === "shotgun" || modo === "shotgun_silencioso") {
    const etiqueta = modo === "shotgun_silencioso" ? "Salida a tiro silencioso" : "Salida a tiro (shotgun)";
    detalle = primerGrupo?.horaSalida
      ? `${etiqueta} a partir de las ${primerGrupo.horaSalida.slice(0, 5)}`
      : etiqueta;
  } else {
    const partes = ["Salidas consecutivas"];
    if (primerGrupo?.hoyoSalida) partes.push(`desde el tee #${primerGrupo.hoyoSalida}`);
    if (primerGrupo?.horaSalida) {
      partes.push(`a partir de las ${primerGrupo.horaSalida.slice(0, 5)}`);
    }
    if (primerGrupo?.horaSalida && segundoGrupo?.horaSalida) {
      const [h1, m1] = primerGrupo.horaSalida.split(":").map(Number);
      const [h2, m2] = segundoGrupo.horaSalida.split(":").map(Number);
      const intervalo = h2 * 60 + m2 - (h1 * 60 + m1);
      if (intervalo > 0) partes.push(`con intervalos de ${intervalo}m`);
    }
    detalle = partes.join(" ");
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      {vistaPrevia ? <AvisoVistaPrevia publicado={publicado} /> : null}
      <Link href="/horarios" className="text-sm text-ajag-gris-500 hover:underline">
        ← Horarios
      </Link>
      <p className="mt-2 text-xs font-medium uppercase tracking-wide text-ajag-oro-700">
        {formatearFecha(torneo.fecha)}
      </p>
      <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">{torneo.nombre}</h1>
      <p className="text-sm text-ajag-gris-500">{detalle}</p>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {gruposOrdenados.map((grupo) => (
          <div key={grupo.numeroGrupo} className="card-ajag p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-ajag-verde-900">
                Grupo {grupo.numeroGrupo}
              </span>
              <span className="flex items-center gap-3 text-xs text-ajag-gris-500">
                <span className="flex items-center gap-1 font-medium text-ajag-verde-900">
                  <Flag size={13} /> Tee {grupo.hoyoSalida}
                </span>
                {grupo.horaSalida ? (
                  <span className="flex items-center gap-1">
                    <Clock size={13} /> {grupo.horaSalida.slice(0, 5)}
                  </span>
                ) : null}
              </span>
            </div>
            <ul className="space-y-1">
              {grupo.jugadores.map((j) => (
                <li key={j.id} className="flex items-center justify-between text-sm">
                  <span className="text-ajag-verde-900">{j.nombre}</span>
                  <span className="text-xs text-ajag-gris-500">Hcp {j.handicap ?? "—"}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

type FilaSalida = {
  modo: string;
  grupo_salida_id: string;
  numero_grupo: number;
  hoyo_salida: number;
  hora_salida: string | null;
  grupo_salida_jugador_id: string | null;
  nombre: string | null;
  apellidos: string | null;
  handicap: number | null;
};

/**
 * El cuadro tal y como está ahora, publicado o no, con la misma forma que
 * la vista salidas_publicadas. Solo para la vista previa del admin (RLS
 * solo le deja leer los borradores de su organizador).
 */
async function leerCuadroBorrador(
  supabase: Awaited<ReturnType<typeof createClient>>,
  torneoId: string,
): Promise<{ filas: FilaSalida[]; publicado: boolean }> {
  const { data } = await supabase
    .from("salidas")
    .select(
      "modo, estado, grupos_salida(id, numero_grupo, hoyo_salida, hora_salida, grupo_salida_jugadores(id, orden, inscripciones(handicap_snapshot, jugadores(nombre, apellidos, handicap))))",
    )
    .eq("torneo_id", torneoId)
    .maybeSingle();
  const salida = data as unknown as {
    modo: string;
    estado: string;
    grupos_salida: {
      id: string;
      numero_grupo: number;
      hoyo_salida: number;
      hora_salida: string | null;
      grupo_salida_jugadores: {
        id: string;
        orden: number;
        inscripciones: {
          handicap_snapshot: number | null;
          jugadores: { nombre: string; apellidos: string; handicap: number | null } | null;
        } | null;
      }[];
    }[];
  } | null;
  if (!salida) return { filas: [], publicado: false };

  const filas: FilaSalida[] = [];
  for (const g of salida.grupos_salida ?? []) {
    const base = {
      modo: salida.modo,
      grupo_salida_id: g.id,
      numero_grupo: g.numero_grupo,
      hoyo_salida: g.hoyo_salida,
      hora_salida: g.hora_salida,
    };
    const jugadores = [...(g.grupo_salida_jugadores ?? [])].sort((a, b) => a.orden - b.orden);
    if (jugadores.length === 0) {
      filas.push({ ...base, grupo_salida_jugador_id: null, nombre: null, apellidos: null, handicap: null });
    }
    for (const gj of jugadores) {
      const jugador = gj.inscripciones?.jugadores;
      filas.push({
        ...base,
        grupo_salida_jugador_id: gj.id,
        nombre: jugador?.nombre ?? null,
        apellidos: jugador?.apellidos ?? null,
        handicap: gj.inscripciones?.handicap_snapshot ?? jugador?.handicap ?? null,
      });
    }
  }
  return { filas, publicado: salida.estado === "publicado" };
}
