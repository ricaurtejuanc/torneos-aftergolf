import type { PremioCategoria, SexoJugador } from "@/types/database";

/**
 * Categorías de la clasificación de un torneo.
 *
 * Son las categorías que el organizador definió al crear el torneo (sus
 * premios: "Categoría Hombre" y "Categoría Mujer", "Primera" / "Segunda" /
 * "Scratch"...), no una lista fija: la clasificación solo deja repartir a
 * los jugadores en esas. Un torneo sin categorías tiene una sola,
 * "Categoría Única".
 *
 * En `resultados.categoria` y `resultados_pdf_uploads.categoria` se guarda el
 * nombre de la categoría tal cual (`clave`). Lo guardado antes de este cambio
 * usa las claves de la antigua lista fija ("primera", "segunda", "damas",
 * "senior", "scratch", "unica"): se siguen mostrando con su nombre de
 * siempre, y al editar la clasificación se pasan a la categoría del torneo
 * equivalente.
 */

export const CATEGORIA_UNICA = "unica";

const ETIQUETAS_ANTIGUAS: Record<string, string> = {
  primera: "Primera Categoría",
  segunda: "Segunda Categoría",
  senior: "Senior",
  damas: "Damas",
  scratch: "Scratch",
  unica: "Categoría Única",
};
const ORDEN_ANTIGUO = Object.keys(ETIQUETAS_ANTIGUAS);

const ES_DAMAS = /\b(dama|damas|femenin[oa]s?|mujer(es)?|chicas)\b/i;
const ES_CABALLEROS = /\b(caballeros?|masculin[oa]s?|hombres?|chicos)\b/i;

export type OpcionCategoria = {
  /** Lo que se guarda en la base de datos. */
  clave: string;
  /** Lo que se muestra. */
  etiqueta: string;
  handicapDesde: number | null;
  /** null: sin límite superior. */
  handicapHasta: number | null;
  /** La categoría es solo de damas o solo de caballeros (por su nombre). */
  sexo: SexoJugador | null;
};

export function etiquetaCategoriaClasificacion(clave: string): string {
  return ETIQUETAS_ANTIGUAS[clave] ?? clave;
}

/** Categorías de clasificación de un torneo, en el orden en que se crearon. */
export function categoriasDeClasificacion(premios: PremioCategoria[] | null | undefined): OpcionCategoria[] {
  const opciones: OpcionCategoria[] = [];
  const vistas = new Set<string>();
  for (const cat of premios ?? []) {
    const nombre = (cat.nombre ?? "").trim();
    if (!nombre || vistas.has(nombre.toLowerCase())) continue;
    vistas.add(nombre.toLowerCase());
    const conRango = !cat.categoria_unica && cat.handicap_desde != null;
    const hasta = cat.handicap_hasta;
    opciones.push({
      clave: nombre,
      etiqueta: nombre,
      handicapDesde: conRango ? cat.handicap_desde : null,
      // Un "hasta" vacío o menor que el "desde" (p. ej. "desde 12,1 hasta 0")
      // es una categoría abierta por arriba.
      handicapHasta:
        conRango && hasta != null && hasta >= (cat.handicap_desde as number) ? hasta : null,
      sexo: ES_DAMAS.test(nombre) ? "femenino" : ES_CABALLEROS.test(nombre) ? "masculino" : null,
    });
  }
  if (opciones.length === 0) {
    opciones.push({
      clave: CATEGORIA_UNICA,
      etiqueta: ETIQUETAS_ANTIGUAS[CATEGORIA_UNICA],
      handicapDesde: null,
      handicapHasta: null,
      sexo: null,
    });
  }
  return opciones;
}

/** Busca la categoría del torneo por su clave o su nombre (sin distinguir mayúsculas). */
export function buscarCategoria(texto: string, opciones: OpcionCategoria[]): OpcionCategoria | null {
  const t = texto.trim().toLowerCase();
  if (!t) return null;
  return (
    opciones.find((o) => o.clave.toLowerCase() === t || o.etiqueta.toLowerCase() === t) ??
    // Clave antigua ("primera") o su nombre ("Primera Categoría") escritos
    // en un XLS viejo: se traducen a la categoría del torneo que encaje.
    traducirClaveAntigua(
      ORDEN_ANTIGUO.find((k) => k === t || ETIQUETAS_ANTIGUAS[k].toLowerCase() === t) ?? "",
      opciones,
    )
  );
}

const PALABRAS_ANTIGUAS: Record<string, RegExp> = {
  primera: /\b(primera|1ª|1a)\b/i,
  segunda: /\b(segunda|2ª|2a)\b/i,
  senior: /\b(s[eé]nior|seniors|veteran[oa]s?)\b/i,
  damas: ES_DAMAS,
  scratch: /\bscratch\b/i,
};

function traducirClaveAntigua(clave: string, opciones: OpcionCategoria[]): OpcionCategoria | null {
  if (!clave) return null;
  if (clave === CATEGORIA_UNICA) return opciones.length === 1 ? opciones[0] : null;
  const patron = PALABRAS_ANTIGUAS[clave];
  return (patron && opciones.find((o) => patron.test(o.etiqueta))) || null;
}

function encajaHandicap(o: OpcionCategoria, handicap: number | null): boolean {
  if (o.handicapDesde == null) return true;
  if (handicap == null || Number.isNaN(handicap)) return false;
  return handicap >= o.handicapDesde && (o.handicapHasta == null || handicap <= o.handicapHasta);
}

/**
 * Categoría de partida de un jugador: la primera del torneo que encaja con
 * su hándicap y su sexo (las de su sexo antes que las de solo hándicap). Las categorías sin tramo ni sexo ("Scratch",
 * "Otros"...) solo se usan si no encaja ninguna otra, y si el hándicap cae
 * en un hueco entre tramos se usa el tramo más cercano. El organizador
 * siempre puede cambiarla fila a fila.
 */
export function asignarCategoria(
  handicap: number | null,
  sexo: SexoJugador | null,
  opciones: OpcionCategoria[],
): string {
  const especificas = opciones.filter((o) => o.handicapDesde != null || o.sexo != null);
  // Primero las de su sexo ("Damas" antes que "Primera Categoría" para una
  // jugadora), luego las de solo tramo de hándicap.
  const encaja =
    especificas.find((o) => o.sexo != null && o.sexo === sexo && encajaHandicap(o, handicap)) ??
    especificas.find((o) => o.sexo == null && encajaHandicap(o, handicap));
  if (encaja) return encaja.clave;

  const generica = opciones.find((o) => o.handicapDesde == null && o.sexo == null);
  if (generica) return generica.clave;

  if (handicap != null && !Number.isNaN(handicap)) {
    let mejor: OpcionCategoria | null = null;
    let distanciaMinima = Infinity;
    for (const o of especificas) {
      if (o.handicapDesde == null || (o.sexo != null && sexo != null && o.sexo !== sexo)) continue;
      const distancia = Math.min(
        Math.abs(handicap - o.handicapDesde),
        o.handicapHasta != null ? Math.abs(handicap - o.handicapHasta) : Infinity,
      );
      if (distancia < distanciaMinima) {
        distanciaMinima = distancia;
        mejor = o;
      }
    }
    if (mejor) return mejor.clave;
  }
  return opciones[0].clave;
}

/**
 * Categoría con la que se edita una fila ya guardada: la suya si es del
 * torneo; si es de la antigua lista fija o de una categoría que ya no
 * existe en el torneo, la equivalente o la que le toca por hándicap y sexo.
 */
export function categoriaParaEditar(
  guardada: string,
  handicap: number | null,
  sexo: SexoJugador | null,
  opciones: OpcionCategoria[],
): string {
  if (opciones.some((o) => o.clave === guardada)) return guardada;
  return traducirClaveAntigua(guardada, opciones)?.clave ?? asignarCategoria(handicap, sexo, opciones);
}

/**
 * Orden de presentación: el de las categorías del torneo; lo que no sea del
 * torneo (datos antiguos) después, en el orden de la antigua lista fija.
 */
export function ordenCategoria(clave: string, opciones: OpcionCategoria[]): number {
  const i = opciones.findIndex((o) => o.clave === clave);
  if (i !== -1) return i;
  const j = ORDEN_ANTIGUO.indexOf(clave);
  return opciones.length + (j === -1 ? ORDEN_ANTIGUO.length : j);
}
