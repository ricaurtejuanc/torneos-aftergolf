import type { PremioCategoria, SexoJugador } from "@/types/database";

/**
 * Sugerencia automática de ganadores del cuadro de honor a partir de la
 * clasificación: la usan el formulario del cuadro de honor (para rellenarlo
 * de partida) y la publicación de resultados (para dejarlo relleno sin que
 * el organizador tenga que abrirlo). Solo rellena premios sin ganador: lo
 * que el organizador eligió a mano nunca se pisa.
 *
 * No hay datos para premios por hoyo (bola más cercana, drive más largo),
 * Scratch en Stableford (haría falta el bruto) ni Senior (no se guarda la
 * edad): esos se quedan para elegirlos a mano.
 */

export type ParticipantePremio = {
  nombre: string;
  handicap: number | null;
  sexo: SexoJugador | null;
  /** Puntos Stableford o golpes, según el formato. */
  valor: number | null;
  /** Puesto ya calculado (tabla manual o PDF), para cuando no hay `valor`. */
  posicion: number | null;
  /** Retirado o no presentado: no opta a premios. */
  excluido: boolean;
};

const ORDINALES_PALABRA: [RegExp, number][] = [
  [/\bprimer[oa]?\b/i, 1],
  [/\bsegund[oa]\b/i, 2],
  [/\btercer[oa]?\b/i, 3],
  [/\bcuart[oa]\b/i, 4],
  [/\bquint[oa]\b/i, 5],
  [/\bsext[oa]\b/i, 6],
  [/\bs[eé]ptim[oa]\b/i, 7],
  [/\boctav[oa]\b/i, 8],
  [/\bnoven[oa]\b/i, 9],
  [/\bd[eé]cim[oa]\b/i, 10],
];

/** Puesto al que se refiere el nombre de un premio ("1er Clasificado",
 * "2da Clasificada", "Segunda clasificada", "3º", "1ª Dama"...), o null. */
export function detectarPosicion(nombre: string): number | null {
  const numero = nombre.match(/(?:^|[^\d])(\d{1,2})\s*(?:º|ª|°|er|ra|ro|do|da|to|ta|mo|ma|vo|va|no|na|o|a)?(?![\p{L}\d])/u);
  if (numero) return parseInt(numero[1], 10);
  for (const [regex, posicion] of ORDINALES_PALABRA) {
    if (regex.test(nombre)) return posicion;
  }
  return null;
}

const ES_DAMAS = /\b(dama|damas|femenin[oa]s?|mujer(es)?)\b/i;
const ES_CABALLEROS = /\b(caballeros?|masculin[oa]s?|hombres?)\b/i;
const SIN_DATOS = /\b(scratch|senior|seniors|drive|bola|cercan[oa]|approach|putt)\b/i;

function filtroSexo(texto: string): SexoJugador | null {
  if (ES_DAMAS.test(texto)) return "femenino";
  if (ES_CABALLEROS.test(texto)) return "masculino";
  return null;
}

function enRangoHandicap(cat: PremioCategoria, handicap: number | null): boolean {
  if (cat.categoria_unica || cat.handicap_desde == null) return true;
  if (handicap == null) return false;
  if (handicap < cat.handicap_desde) return false;
  // "Hasta" vacío o menor que "desde" (datos antiguos) = sin límite superior.
  const hasta = cat.handicap_hasta;
  if (hasta == null || hasta < cat.handicap_desde) return true;
  return handicap <= hasta;
}

/** Ordena de mejor a peor: más puntos (Stableford) o menos golpes; en
 * empate, hándicap más bajo en Stableford y más alto en el resto. Sin
 * puntuación, por el puesto ya calculado. */
function ordenar(participantes: ParticipantePremio[], stableford: boolean): ParticipantePremio[] {
  const conValor = participantes.filter((p) => p.valor != null);
  if (conValor.length > 0) {
    return conValor.sort((a, b) => {
      const diferencia = stableford ? b.valor! - a.valor! : a.valor! - b.valor!;
      if (diferencia !== 0) return diferencia;
      const hcpA = a.handicap ?? (stableford ? Infinity : -Infinity);
      const hcpB = b.handicap ?? (stableford ? Infinity : -Infinity);
      return stableford ? hcpA - hcpB : hcpB - hcpA;
    });
  }
  return participantes
    .filter((p) => p.posicion != null)
    .sort((a, b) => a.posicion! - b.posicion!);
}

/**
 * Devuelve los ganadores de los premios de categoría (claves
 * `{categoria}-{premio}`) que se pueden deducir de la clasificación y aún no
 * tienen ganador en `actuales`. No toca los premios por hoyo (`hoyo-N`).
 */
export function sugerirGanadores(args: {
  premios: PremioCategoria[];
  participantes: ParticipantePremio[];
  stableford: boolean;
  actuales: Record<string, string[]>;
  /** false = un jugador solo gana un premio de categoría: el siguiente
   * premio pasa al siguiente clasificado. Se reparte en el orden en que el
   * organizador puso las categorías y sus premios. Por defecto, acumulables. */
  acumulables?: boolean;
}): Record<string, string[]> {
  const { premios, stableford, actuales } = args;
  const acumulables = args.acumulables ?? true;
  const validos = args.participantes.filter((p) => !p.excluido);
  const sugeridos: Record<string, string[]> = {};
  // Quién tiene ya un premio y en qué categoría (elegido a mano o repartido
  // antes en este mismo bucle). Sin premios acumulables, quien ganó en OTRA
  // categoría no opta a este; dentro de la misma categoría los puestos son
  // los de siempre (1º, 2º...). Los premios por hoyo (hoyo-N) van aparte.
  const categoriaDelPremiado = new Map<string, number>();
  for (const [clave, nombres] of Object.entries(actuales)) {
    if (clave.startsWith("hoyo-")) continue;
    const indiceCategoria = Number(clave.split("-")[0]);
    for (const nombre of nombres) {
      if (nombre.trim() && !categoriaDelPremiado.has(nombre.trim())) {
        categoriaDelPremiado.set(nombre.trim(), indiceCategoria);
      }
    }
  }

  premios.forEach((cat, indiceCategoria) => {
    const sexoCategoria = filtroSexo(cat.nombre);
    cat.premios.forEach((nombrePremio, indicePremio) => {
      const clave = `${indiceCategoria}-${indicePremio}`;
      if ((actuales[clave] ?? []).some((n) => n.trim())) return;
      if (SIN_DATOS.test(nombrePremio)) return;

      const sexo = filtroSexo(nombrePremio) ?? sexoCategoria;
      const candidatos = ordenar(
        validos.filter(
          (p) =>
            enRangoHandicap(cat, p.handicap) &&
            (sexo == null || p.sexo === sexo) &&
            (acumulables ||
              (categoriaDelPremiado.get(p.nombre) ?? indiceCategoria) === indiceCategoria),
        ),
        stableford,
      );
      // Sin puesto en el nombre: el primer premio de la categoría (o uno
      // por sexo, como "Mejor dama") es para el primero.
      const puesto = detectarPosicion(nombrePremio) ?? (indicePremio === 0 || sexo ? 1 : null);
      let indice = puesto != null ? puesto - 1 : -1;
      // Sin premios acumulables, si al del puesto ya le tocó otro premio de
      // esta misma categoría (por ejemplo, Scratch y Mejor dama), pasa al
      // siguiente que aún no tenga ninguno.
      if (!acumulables && indice >= 0) {
        while (indice < candidatos.length && categoriaDelPremiado.has(candidatos[indice].nombre)) {
          indice += 1;
        }
      }
      const ganador = indice >= 0 ? candidatos[indice] : undefined;
      if (ganador) {
        sugeridos[clave] = [ganador.nombre];
        if (!categoriaDelPremiado.has(ganador.nombre)) {
          categoriaDelPremiado.set(ganador.nombre, indiceCategoria);
        }
      }
    });
  });

  return sugeridos;
}

type FilaClasificacion = {
  inscripcion_id: string | null;
  nombre_mostrado: string;
  handicap: number | null;
  puntos: number | null;
  golpes: number | null;
  posicion: number | null;
  estado_juego: string | null;
};

type InscritoConfirmado = {
  inscripcionId: string;
  nombreCompleto: string;
  handicap: number | null;
  sexo: SexoJugador | null;
};

/**
 * Participantes a partir de las filas de la clasificación guardada. El
 * nombre es el del inscrito (el que usa el desplegable del cuadro de honor)
 * cuando la fila está ligada a una inscripción; si no, el nombre mostrado.
 */
export function participantesDesdeClasificacion(
  filas: FilaClasificacion[],
  confirmados: InscritoConfirmado[],
  stableford: boolean,
): ParticipantePremio[] {
  const porInscripcion = new Map(confirmados.map((c) => [c.inscripcionId, c]));
  return filas.map((f) => {
    const inscrito = f.inscripcion_id ? porInscripcion.get(f.inscripcion_id) : undefined;
    return {
      nombre: inscrito?.nombreCompleto ?? f.nombre_mostrado,
      handicap: f.handicap ?? inscrito?.handicap ?? null,
      sexo: inscrito?.sexo ?? null,
      valor: stableford ? f.puntos : f.golpes,
      posicion: f.posicion,
      excluido: Boolean(f.estado_juego),
    };
  });
}
