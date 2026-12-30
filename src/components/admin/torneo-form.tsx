"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { PosterUploader } from "./poster-uploader";
import { TeesInput } from "./tees-input";
import { CampoGolfInput } from "./campo-golf-input";
import { PremiosEditor } from "./premios-editor";
import { PremiosHoyoEditor } from "./premios-hoyo-editor";
import type { EstadoTorneoForm } from "@/app/admin/torneos/actions";
import type {
  CategoriaExtra,
  FormatoPuntuacion,
  LigaPool,
  ModoJuego,
  ModoSalida,
  Torneo,
} from "@/types/database";

const OPCIONES_FORMATO: Record<ModoJuego, { value: FormatoPuntuacion; label: string }[]> = {
  individual: [
    { value: "stableford", label: "Stableford" },
    { value: "medal_play", label: "Medal Play" },
    { value: "matchplay", label: "Match Play" },
  ],
  parejas: [
    { value: "mejor_bola", label: "Mejor bola" },
    { value: "scramble", label: "Scramble" },
    { value: "matchplay", label: "Match Play" },
  ],
};

const TITULOS_PASO = [
  "Datos básicos",
  "Formato de juego",
  "Precio e inscripción",
  "Premios y cartel",
];

export function TorneoForm({
  torneo,
  ligas,
  camposGolf,
  categoriasExtras,
  action,
  textoBoton,
}: {
  torneo?: Torneo;
  ligas: LigaPool[];
  camposGolf: { nombre: string; recorrido: string }[];
  categoriasExtras: CategoriaExtra[];
  action: (prevState: EstadoTorneoForm, formData: FormData) => Promise<EstadoTorneoForm>;
  /** Solo al editar: al crear, el asistente tiene sus propios botones. */
  textoBoton?: string;
}) {
  const [state, formAction, pending] = useActionState(action, { ok: false, error: null });
  // Al crear, el formulario es un asistente por pasos; al editar, todo seguido.
  const porPasos = !torneo;
  const [paso, setPaso] = useState(1);
  const [modoSalida, setModoSalida] = useState<ModoSalida>(torneo?.modo_salida ?? "consecutivo");
  const [teesConsecutivo, setTeesConsecutivo] = useState<Set<number>>(
    new Set(torneo?.tees_consecutivo && torneo.tees_consecutivo.length > 0 ? torneo.tees_consecutivo : [1]),
  );
  const [modoJuego, setModoJuego] = useState<ModoJuego>(torneo?.modo_juego ?? "individual");
  const [formatoPuntuacion, setFormatoPuntuacion] = useState<FormatoPuntuacion>(
    torneo?.formato_puntuacion ?? "stableford",
  );
  const [inscripcionExterna, setInscripcionExterna] = useState(
    !!torneo?.inscripcion_url_externa,
  );

  function cambiarModoJuego(nuevoModo: ModoJuego) {
    setModoJuego(nuevoModo);
    // Si el formato actual no tiene sentido en la nueva modalidad (ej.
    // "Stableford" al pasar a Por parejas), se cambia al primero válido.
    if (!OPCIONES_FORMATO[nuevoModo].some((o) => o.value === formatoPuntuacion)) {
      setFormatoPuntuacion(OPCIONES_FORMATO[nuevoModo][0].value);
    }
  }

  // Los campos de los pasos ocultos siguen montados (solo se esconden), así
  // que al enviar van todos en el FormData.
  function primerInvalido(form: HTMLFormElement, numero: number) {
    return form.querySelector<HTMLInputElement>(`[data-paso="${numero}"] :invalid`);
  }

  function mostrarInvalido(form: HTMLFormElement, numero: number) {
    // flushSync: el campo tiene que estar visible antes de enseñar su aviso.
    flushSync(() => setPaso(numero));
    primerInvalido(form, numero)?.reportValidity();
  }

  /** Avanza (o retrocede) validando antes los pasos que se dejan atrás. */
  function irAPaso(form: HTMLFormElement, destino: number) {
    for (let n = paso; n < destino; n++) {
      if (primerInvalido(form, n)) return mostrarInvalido(form, n);
    }
    setPaso(destino);
    form.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  function validarTodo(e: MouseEvent<HTMLButtonElement>) {
    const form = e.currentTarget.form!;
    for (let n = 1; n <= TITULOS_PASO.length; n++) {
      if (primerInvalido(form, n)) {
        e.preventDefault();
        return mostrarInvalido(form, n);
      }
    }
  }

  // Se envía a mano (y no con action={...}) porque React vacía el formulario
  // al terminar una action: con un error del servidor se perdía lo escrito.
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => formAction(datos));
  }

  // En el asistente, Enter pasa al siguiente paso en vez de crear el torneo.
  function alPulsarEnter(e: KeyboardEvent<HTMLFormElement>) {
    if (!porPasos || e.key !== "Enter" || e.defaultPrevented) return;
    if (!(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    if (paso < TITULOS_PASO.length) irAPaso(e.currentTarget, paso + 1);
  }

  const claseSecundario =
    "rounded-xl border border-ajag-verde-700 px-6 py-2.5 text-sm font-medium text-ajag-verde-700 transition hover:bg-ajag-verde-50 disabled:opacity-60";
  const clasePrincipal =
    "rounded-xl bg-ajag-verde-700 px-6 py-2.5 text-sm font-medium text-white transition hover:bg-ajag-verde-600 disabled:opacity-60";

  return (
    <form onSubmit={enviar} onKeyDown={alPulsarEnter} className="card-ajag flex scroll-mt-24 flex-col gap-5 p-6">
      {porPasos ? (
        <ol className="grid grid-cols-4 gap-2">
          {TITULOS_PASO.map((titulo, i) => (
            <li key={titulo}>
              <button
                type="button"
                onClick={(e) => irAPaso(e.currentTarget.form!, i + 1)}
                aria-current={paso === i + 1 ? "step" : undefined}
                className="w-full text-left"
              >
                <span
                  className={`block h-1.5 rounded-full ${i < paso ? "bg-ajag-verde-700" : "bg-ajag-gris-200"}`}
                />
                <span
                  className={`mt-1.5 block text-xs font-semibold ${
                    paso === i + 1 ? "text-ajag-verde-900" : "text-ajag-gris-500"
                  }`}
                >
                  {i + 1}
                  <span className="hidden sm:inline">. {titulo}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <Select
          id="estado"
          label="Estado"
          defaultValue={torneo?.estado ?? "borrador"}
          options={[
            { value: "borrador", label: "Borrador (oculto)" },
            { value: "publicado", label: "Publicado" },
            { value: "cerrado", label: "Completo" },
            { value: "finalizado", label: "Finalizado" },
            { value: "cancelado", label: "Cancelado" },
          ]}
        />
      )}

      <Seccion numero={1} titulo={TITULOS_PASO[0]} porPasos={porPasos} paso={paso}>
        <div>
          <label htmlFor="nombre" className="text-sm font-medium text-ajag-verde-900">
            Nombre *
          </label>
          <input
            id="nombre"
            name="nombre"
            required
            defaultValue={torneo?.nombre}
            className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
          />
        </div>

        <CampoGolfInput
          campos={camposGolf}
          campoInicial={torneo?.campo_golf}
          recorridoInicial={torneo?.recorrido}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <TeesInput
            name="tees_masculino"
            label="Tees caballeros"
            placeholder="Tee 54"
            valoresIniciales={torneo?.tees_masculino ?? []}
          />
          <TeesInput
            name="tees_femenino"
            label="Tees damas"
            placeholder="Tee 51"
            valoresIniciales={torneo?.tees_femenino ?? []}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="fecha" className="block text-sm font-medium text-ajag-verde-900">
              Fecha *
            </label>
            <input
              id="fecha"
              name="fecha"
              type="date"
              required
              defaultValue={torneo?.fecha}
              className="mt-1 w-full min-w-0 rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="hora_inicio" className="block text-sm font-medium text-ajag-verde-900">
              Hora de inicio
            </label>
            <input
              id="hora_inicio"
              name="hora_inicio"
              type="time"
              defaultValue={torneo?.hora_inicio ?? ""}
              className="mt-1 w-full min-w-0 rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          </div>
        </div>
      </Seccion>

      <Seccion numero={2} titulo={TITULOS_PASO[1]} porPasos={porPasos} paso={paso}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="modo_juego" className="block text-sm font-medium text-ajag-verde-900">
              Modalidad
            </label>
            <select
              id="modo_juego"
              name="modo_juego"
              value={modoJuego}
              onChange={(e) => cambiarModoJuego(e.target.value as ModoJuego)}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            >
              <option value="individual">Individual</option>
              <option value="parejas">Por parejas</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="formato_puntuacion"
              className="block text-sm font-medium text-ajag-verde-900"
            >
              Formato
            </label>
            <select
              id="formato_puntuacion"
              name="formato_puntuacion"
              value={formatoPuntuacion}
              onChange={(e) => setFormatoPuntuacion(e.target.value as FormatoPuntuacion)}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            >
              {OPCIONES_FORMATO[modoJuego].map((opcion) => (
                <option key={opcion.value} value={opcion.value}>
                  {opcion.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="modo_salida" className="block text-sm font-medium text-ajag-verde-900">
              Modo de salida
            </label>
            <select
              id="modo_salida"
              name="modo_salida"
              value={modoSalida}
              onChange={(e) => setModoSalida(e.target.value as ModoSalida)}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            >
              <option value="consecutivo">Consecutivo</option>
              <option value="shotgun">A tiro (shotgun)</option>
              <option value="shotgun_silencioso">A tiro silencioso</option>
            </select>
          </div>
        </div>

        {modoSalida === "consecutivo" ? (
          <div>
            <span className="text-sm font-medium text-ajag-verde-900">
              Tee de salida (consecutivo)
            </span>
            <div className="mt-1 flex gap-4">
              {[1, 10].map((tee) => (
                <label key={tee} className="flex items-center gap-2 text-sm text-ajag-gris-500">
                  <input
                    type="checkbox"
                    name="tees_consecutivo"
                    value={tee}
                    checked={teesConsecutivo.has(tee)}
                    onChange={() =>
                      setTeesConsecutivo((prev) => {
                        const copia = new Set(prev);
                        if (copia.has(tee)) copia.delete(tee);
                        else copia.add(tee);
                        return copia;
                      })
                    }
                  />
                  Tee {tee}
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-ajag-gris-500">
              Se usa como valor por defecto al generar el cuadro de salidas; se puede cambiar ahí.
            </p>
          </div>
        ) : null}

        <div>
          <label htmlFor="liga_pool_id" className="text-sm font-medium text-ajag-verde-900">
            Puntúa para liga/ranking/pool
          </label>
          <select
            id="liga_pool_id"
            name="liga_pool_id"
            disabled={ligas.length === 0}
            defaultValue={torneo?.liga_pool_id ?? ""}
            className="mt-1 w-full rounded-xl border border-ajag-gris-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600 disabled:bg-ajag-gris-100 disabled:text-ajag-gris-500"
          >
            <option value="">Ninguna</option>
            {ligas.map((liga) => (
              <option key={liga.id} value={liga.id}>
                {liga.nombre}
              </option>
            ))}
          </select>
          {ligas.length === 0 ? (
            <p className="mt-1 text-xs text-ajag-gris-500">
              No hay ninguna liga dada de alta todavía. Ve a Admin → Ligas y Pool para crear una.
            </p>
          ) : null}
        </div>
      </Seccion>

      <Seccion numero={3} titulo={TITULOS_PASO[2]} porPasos={porPasos} paso={paso}>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="precio_euros" className="text-sm font-medium text-ajag-verde-900">
              Precio no socio (€) *
            </label>
            <input
              id="precio_euros"
              name="precio_euros"
              type="number"
              min={0}
              step="0.01"
              required
              defaultValue={torneo ? (torneo.precio_cents / 100).toFixed(2) : "0"}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          </div>
          <div>
            <label htmlFor="precio_socio_euros" className="text-sm font-medium text-ajag-verde-900">
              Precio socio (€)
            </label>
            <input
              id="precio_socio_euros"
              name="precio_socio_euros"
              type="number"
              min={0}
              step="0.01"
              placeholder="Sin distinción"
              defaultValue={
                torneo?.precio_socio_cents != null
                  ? (torneo.precio_socio_cents / 100).toFixed(2)
                  : ""
              }
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
            <p className="mt-1 text-xs text-ajag-gris-500">
              Déjalo vacío si el torneo tiene un precio único.
            </p>
          </div>
          <div>
            <label htmlFor="cupo_maximo" className="text-sm font-medium text-ajag-verde-900">
              Cupo máximo
            </label>
            <input
              id="cupo_maximo"
              name="cupo_maximo"
              type="number"
              min={1}
              placeholder="Sin límite"
              defaultValue={torneo?.cupo_maximo ?? ""}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
            <label className="mt-2 flex items-center gap-2 text-xs text-ajag-gris-500">
              <input
                type="checkbox"
                name="lista_espera_automatica"
                defaultChecked={torneo?.lista_espera_automatica ?? false}
              />
              Cubrir plazas liberadas automáticamente (por orden de llegada)
            </label>
            <p className="mt-1 text-xs text-ajag-gris-500">
              Con el cupo lleno, la web deja apuntarse a una lista de espera en vez de bloquear la
              inscripción. Desmarcado, tú eliges a mano quién cubre cada plaza que se libere, desde
              Inscritos.
            </p>
          </div>
        </div>

        <div>
          <span className="text-sm font-medium text-ajag-verde-900">¿Cómo se paga?</span>
          <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:gap-4">
            <label className="flex items-center gap-2 text-sm text-ajag-gris-500">
              <input
                type="radio"
                name="modo_pago"
                value="organizador"
                defaultChecked={(torneo?.modo_pago ?? "organizador") === "organizador"}
              />
              Al organizador
            </label>
            <label className="flex items-center gap-2 text-sm text-ajag-gris-500">
              <input
                type="radio"
                name="modo_pago"
                value="club"
                defaultChecked={torneo?.modo_pago === "club"}
              />
              En el club
            </label>
          </div>
        </div>

        <div>
          <label className="flex items-center gap-2 text-sm font-medium text-ajag-verde-900">
            <input
              type="checkbox"
              checked={inscripcionExterna}
              onChange={(e) => setInscripcionExterna(e.target.checked)}
            />
            Inscripciones en plataforma externa
          </label>
          <p className="mt-1 text-xs text-ajag-gris-500">
            Actívalo si este torneo exige inscribirse en la web del propio campo, Golfdirecto,
            NextCaddy... En vez del formulario de aquí, el botón &quot;Inscribirme&quot; llevará
            directamente a esa web.
          </p>
          {inscripcionExterna ? (
            <input
              type="url"
              name="inscripcion_url_externa"
              required
              placeholder="https://..."
              defaultValue={torneo?.inscripcion_url_externa ?? ""}
              className="mt-2 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          ) : null}
        </div>

        <div>
          <label className="flex items-center gap-2 text-sm font-medium text-ajag-verde-900">
            <input
              type="checkbox"
              name="gestion_whatsapp"
              defaultChecked={torneo?.gestion_whatsapp ?? false}
            />
            Gestionar inscripciones por WhatsApp
          </label>
          <p className="mt-1 text-xs text-ajag-gris-500">
            Muestra en el formulario de inscripción de este torneo, en rojo, la opción de gestionar
            la inscripción por WhatsApp al teléfono configurado en Configuración. Los ingresos de
            este torneo se añaden entonces a mano en su Economía (categoría &quot;Inscripciones
            cobradas aparte&quot;).
          </p>
        </div>
      </Seccion>

      <Seccion numero={4} titulo={TITULOS_PASO[3]} porPasos={porPasos} paso={paso}>
        <PremiosEditor premiosIniciales={torneo?.premios ?? []} />

        <PremiosHoyoEditor premiosIniciales={torneo?.premios_hoyo ?? []} />

        <div>
          <label htmlFor="descripcion" className="text-sm font-medium text-ajag-verde-900">
            Descripción
          </label>
          <textarea
            id="descripcion"
            name="descripcion"
            rows={4}
            defaultValue={torneo?.descripcion ?? ""}
            className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
          />
        </div>

        <div>
          <label htmlFor="info_adicional" className="block text-sm font-medium text-ajag-verde-900">
            Información adicional
          </label>
          <textarea
            id="info_adicional"
            name="info_adicional"
            rows={3}
            defaultValue={torneo?.info_adicional ?? ""}
            className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
          />
        </div>

        <div>
          <label htmlFor="normas" className="block text-sm font-medium text-ajag-verde-900">
            Normas del torneo
          </label>
          <textarea
            id="normas"
            name="normas"
            rows={6}
            placeholder="Reglas de juego, desempates, condiciones de campo..."
            defaultValue={torneo?.normas ?? ""}
            className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
          />
          <p className="mt-1 text-xs text-ajag-gris-500">
            Texto tan largo como haga falta. En la ficha pública del torneo se muestra en una
            ventana emergente, no en la página en sí. Si lo dejas vacío, esa ventana avisa de que
            el torneo no tiene normas específicas.
          </p>
        </div>

        <div>
          <span className="text-sm font-medium text-ajag-verde-900">
            Extras que se mostrarán en la ficha del torneo
          </span>
          <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categoriasExtras.map((cat) => (
              <div key={cat.categoria}>
                <p className="text-xs font-medium uppercase tracking-wide text-ajag-gris-500">
                  {cat.categoria}
                </p>
                <div className="mt-1.5 flex flex-col gap-1.5">
                  {cat.opciones.map((opcion) => (
                    <label
                      key={opcion.value}
                      className="flex items-start gap-2 text-sm text-ajag-gris-500"
                    >
                      <input
                        type="checkbox"
                        name="extras"
                        value={opcion.value}
                        defaultChecked={torneo?.extras.includes(opcion.value)}
                        className="mt-0.5 shrink-0"
                      />
                      {opcion.label}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <PosterUploader
          posterUrlInicial={torneo?.poster_url ?? null}
          focalXInicial={torneo?.poster_focal_x}
          focalYInicial={torneo?.poster_focal_y}
        />
      </Seccion>

      {state.error ? <p className="text-sm text-ajag-rojo-600">{state.error}</p> : null}

      <div className="flex flex-wrap items-center gap-3 border-t border-ajag-gris-100 pt-5">
        {porPasos ? (
          <>
            {paso > 1 ? (
              <button key="atras" type="button" onClick={() => setPaso(paso - 1)} className={claseSecundario}>
                Atrás
              </button>
            ) : null}
            {/* Las `key` evitan que React reutilice "Siguiente" como botón de envío. */}
            {paso < TITULOS_PASO.length ? (
              <button
                key="siguiente"
                type="button"
                onClick={(e) => irAPaso(e.currentTarget.form!, paso + 1)}
                className={clasePrincipal}
              >
                Siguiente
              </button>
            ) : (
              <>
                <button
                  key="borrador"
                  type="submit"
                  name="estado"
                  value="borrador"
                  onClick={validarTodo}
                  disabled={pending}
                  className={claseSecundario}
                >
                  Guardar borrador
                </button>
                <button
                  key="publicar"
                  type="submit"
                  name="estado"
                  value="publicado"
                  onClick={validarTodo}
                  disabled={pending}
                  className={clasePrincipal}
                >
                  {pending ? "Guardando..." : "Publicar torneo"}
                </button>
              </>
            )}
          </>
        ) : (
          <button type="submit" disabled={pending} className={clasePrincipal}>
            {pending ? "Guardando..." : textoBoton}
          </button>
        )}
        <Link
          href={torneo ? `/admin/torneos/${torneo.id}` : "/admin/torneos"}
          className="rounded-xl px-6 py-2.5 text-sm font-medium text-ajag-gris-500 transition hover:bg-ajag-gris-100"
        >
          Cancelar
        </Link>
      </div>
    </form>
  );
}

function Seccion({
  numero,
  titulo,
  porPasos,
  paso,
  children,
}: {
  numero: number;
  titulo: string;
  porPasos: boolean;
  paso: number;
  children: ReactNode;
}) {
  return (
    <div data-paso={numero} className={porPasos && paso !== numero ? "hidden" : "flex flex-col gap-5"}>
      <h2
        className={`font-display text-lg font-semibold text-ajag-verde-900 ${
          !porPasos && numero > 1 ? "border-t border-ajag-gris-100 pt-5" : ""
        }`}
      >
        {titulo}
      </h2>
      {children}
    </div>
  );
}

function Select({
  id,
  label,
  defaultValue,
  options,
}: {
  id: string;
  label: string;
  defaultValue: string;
  options: { value: string; label: string }[];
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-ajag-verde-900">
        {label}
      </label>
      <select
        id={id}
        name={id}
        defaultValue={defaultValue}
        className="mt-1 w-full rounded-xl border border-ajag-gris-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
