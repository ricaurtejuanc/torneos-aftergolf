import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { obtenerJugadoresConfirmados } from "@/lib/data/salidas";
import { claveLicencia, detectarConflictos } from "@/lib/salidas/generar";
import { GenerarSalidasForm } from "./generar-form";
import { GruposGrid, type GrupoVista, type JugadorEnGrupoVista } from "./grupos-grid";
import { PublicarButton } from "./publicar-button";
import { HorariosPdfUploader } from "./horarios-pdf-uploader";
import { ExportarSalidasButtons } from "./exportar-salidas-buttons";
import { SalidasTabs } from "./salidas-tabs";
import type { Salida } from "@/types/database";
import { VisualizarPantalla } from "@/components/admin/visualizar-pantalla";

export const metadata: Metadata = { title: "Salidas · Admin" };

interface GrupoSalidaRaw {
  id: string;
  numero_grupo: number;
  hoyo_salida: number;
  hora_salida: string | null;
  grupo_salida_jugadores: {
    id: string;
    inscripcion_id: string;
    conflicto_juega_con: boolean;
    conflicto_detalle: string | null;
    inscripciones: {
      licencia_federativa: string | null;
      juega_con_licencias: string[];
      handicap_snapshot: number | null;
      jugadores: {
        nombre: string;
        apellidos: string;
        handicap: number | null;
        sexo: string | null;
      } | null;
    } | null;
  }[];
}

type SalidaConGruposRaw = Salida & { grupos_salida: GrupoSalidaRaw[] };

export default async function AdminSalidasPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: torneo } = await supabase
    .from("torneos")
    .select(
      "id, nombre, slug, modo_salida, modo_asignacion_salida, tees_consecutivo, hora_inicio, horarios_pdf_url",
    )
    .eq("id", id)
    .maybeSingle();
  if (!torneo) notFound();

  const [{ data: salidaRaw }, jugadoresConfirmados] = await Promise.all([
    supabase
      .from("salidas")
      .select(
        "*, grupos_salida(id, numero_grupo, hoyo_salida, hora_salida, grupo_salida_jugadores(id, inscripcion_id, conflicto_juega_con, conflicto_detalle, inscripciones(licencia_federativa, juega_con_licencias, handicap_snapshot, jugadores(nombre, apellidos, handicap, sexo))))",
      )
      .eq("torneo_id", id)
      .maybeSingle(),
    obtenerJugadoresConfirmados(id),
  ]);
  const salida = salidaRaw as unknown as SalidaConGruposRaw | null;

  const grupos: GrupoVista[] = (salida?.grupos_salida ?? [])
    .slice()
    .sort((a, b) => a.numero_grupo - b.numero_grupo)
    .map((g) => ({
      id: g.id,
      numeroGrupo: g.numero_grupo,
      hoyoSalida: g.hoyo_salida,
      horaSalida: g.hora_salida,
    }));

  const jugadoresPorGrupo: Record<string, JugadorEnGrupoVista[]> = {};
  const idsAsignados = new Set<string>();

  for (const g of salida?.grupos_salida ?? []) {
    jugadoresPorGrupo[g.id] = (g.grupo_salida_jugadores ?? []).map((gj) => {
      idsAsignados.add(gj.inscripcion_id);
      const insc = gj.inscripciones;
      const jugador = insc?.jugadores;
      return {
        inscripcionId: gj.inscripcion_id,
        nombre: jugador ? `${jugador.nombre} ${jugador.apellidos}`.trim() : "Jugador",
        handicap: insc?.handicap_snapshot ?? jugador?.handicap ?? null,
        sexo: jugador?.sexo ?? null,
        licenciaFederativa: insc?.licencia_federativa ?? null,
        juegaConLicencias: insc?.juega_con_licencias ?? [],
        conflictoJuegaCon: gj.conflicto_juega_con,
        conflictoDetalle: gj.conflicto_detalle,
      };
    });
  }

  const nombresPorLicencia: Record<string, string> = {};
  for (const j of jugadoresConfirmados) {
    if (j.licenciaFederativa) nombresPorLicencia[claveLicencia(j.licenciaFederativa)] = j.nombre;
  }

  // Los avisos de "jugar con" se calculan al mostrar, con los datos de
  // ahora: si el organizador corrige una licencia, el aviso desaparece sin
  // tener que volver a mover a nadie (los guardados podían quedar viejos).
  const porInscripcion = new Map(jugadoresConfirmados.map((j) => [j.inscripcionId, j]));
  const conflictos = detectarConflictos(
    grupos.map((g) => (jugadoresPorGrupo[g.id] ?? []).flatMap((j) => porInscripcion.get(j.inscripcionId) ?? [])),
    jugadoresConfirmados.filter((j) => !idsAsignados.has(j.inscripcionId)),
  );
  for (const lista of Object.values(jugadoresPorGrupo)) {
    for (const j of lista) {
      const base = porInscripcion.get(j.inscripcionId);
      if (base) j.licenciaFederativa = base.licenciaFederativa;
      const c = conflictos.get(j.inscripcionId);
      j.conflictoJuegaCon = c?.conflicto ?? false;
      j.conflictoDetalle = c?.detalle ?? null;
    }
  }

  const sinAsignar: JugadorEnGrupoVista[] = jugadoresConfirmados
    .filter((j) => !idsAsignados.has(j.inscripcionId))
    .map((j) => ({
      inscripcionId: j.inscripcionId,
      nombre: j.nombre,
      handicap: j.handicap,
      sexo: j.sexo,
      licenciaFederativa: j.licenciaFederativa,
      juegaConLicencias: j.juegaConLicencias,
      conflictoJuegaCon: false,
      conflictoDetalle: null,
    }));

  return (
    <div>
      <div className="mb-6 flex items-center justify-between print:hidden">
        <div>
          <Link href="/admin/torneos" className="text-sm text-ajag-gris-500 hover:underline">
            ← Torneos
          </Link>
          <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">
            Salidas
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {salida || torneo.horarios_pdf_url ? (
          <VisualizarPantalla href={`/torneos/${torneo.slug}/salidas`} vistaPrevia />
        ) : null}
        {salida ? (
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              salida.estado === "publicado" ? "bg-ajag-verde-700 text-white" : "bg-ajag-gris-100 text-ajag-verde-900"
            }`}
          >
            {salida.estado === "publicado" ? "Publicado" : "Borrador"}
          </span>
        ) : null}
        </div>
      </div>

      <h1 className="mb-4 hidden font-display text-2xl font-semibold text-ajag-verde-900 print:block">
        Salidas — {torneo.nombre}
      </h1>

      <SalidasTabs
        defaultTab={torneo.horarios_pdf_url && !salida ? "pdf" : "generar"}
        pdfSection={<HorariosPdfUploader torneoId={id} pdfUrlInicial={torneo.horarios_pdf_url} />}
        generarSection={
          <GenerarSalidasForm
            torneoId={id}
            modoSalidaDefecto={torneo.modo_salida}
            modoAsignacionDefecto={torneo.modo_asignacion_salida}
            teesConsecutivoDefecto={torneo.tees_consecutivo}
            horaInicioDefecto={torneo.hora_inicio}
            salidaExistente={salida}
            nJugadoresConfirmados={jugadoresConfirmados.length}
          />
        }
      />

      {salida ? (
        <div className="mt-6">
          {grupos.length > 0 ? (
            <ExportarSalidasButtons
              torneoNombre={torneo.nombre}
              torneoSlug={torneo.slug}
              grupos={grupos}
              jugadoresPorGrupo={jugadoresPorGrupo}
            />
          ) : null}
          <GruposGrid
            torneoId={id}
            grupos={grupos}
            jugadoresPorGrupo={jugadoresPorGrupo}
            sinAsignar={sinAsignar}
            nombresPorLicencia={nombresPorLicencia}
            horaPorDefecto={horaSiguienteGrupo(grupos, torneo.hora_inicio)}
          />
          <div className="mt-6">
            <PublicarButton
              torneoId={id}
              salidaId={salida.id}
              estado={salida.estado}
              yaPublicadoAntes={salida.publicado_at != null}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Hora propuesta para un grupo nuevo: la del último grupo + 10 minutos, o la del torneo. */
function horaSiguienteGrupo(grupos: GrupoVista[], horaTorneo: string | null): string | null {
  const ultima = grupos
    .map((g) => g.horaSalida?.slice(0, 5))
    .filter((h): h is string => Boolean(h))
    .sort()
    .at(-1);
  if (!ultima) return horaTorneo?.slice(0, 5) ?? null;
  const [h, m] = ultima.split(":").map(Number);
  const total = (h * 60 + m + 10) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
