"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { inscribirse, type EstadoInscripcionForm } from "./actions";
import { formatearPrecio } from "@/lib/format";
import { CamposAntispam } from "@/components/antispam/campos-antispam";
import type { Jugador } from "@/types/database";

const MAX_ACOMPANANTES = 3;

export function InscripcionForm({
  torneoSlug,
  jugador,
  precioCents,
  precioSocioCents,
  whatsappTelefono,
  listaEspera,
  cupoCompleto,
}: {
  torneoSlug: string;
  jugador: Jugador | null;
  precioCents: number;
  precioSocioCents: number | null;
  whatsappTelefono?: string | null;
  listaEspera?: boolean;
  cupoCompleto?: boolean;
}) {
  const accionConSlug = inscribirse.bind(null, torneoSlug);
  const [state, formAction, pending] = useActionState<EstadoInscripcionForm, FormData>(
    accionConSlug,
    { ok: false, error: null },
  );

  // Con sesión se puede inscribir a otra persona: el formulario sale vacío y
  // la inscripción se guarda como la de un invitado (no aparece en la cuenta
  // de quien la hace, pero ocupa plaza y deja el pago pendiente).
  const [paraOtra, setParaOtra] = useState(false);
  const datos = paraOtra ? null : jugador;
  const enListaEspera = paraOtra ? Boolean(cupoCompleto) : Boolean(listaEspera);
  const [sinLicencia, setSinLicencia] = useState(
    jugador?.licencia_federativa?.startsWith("AJAG") ?? false,
  );
  const [juegaConAlguien, setJuegaConAlguien] = useState(false);
  const [acompanantes, setAcompanantes] = useState<number[]>([0]);
  const [esSocio, setEsSocio] = useState<"si" | "no" | null>(null);
  const tieneDistincionSocio = precioSocioCents != null;
  const precioMostrado =
    tieneDistincionSocio && esSocio === "si" ? precioSocioCents! : precioCents;

  function elegirDestinatario(otra: boolean) {
    setParaOtra(otra);
    setSinLicencia(otra ? false : (jugador?.licencia_federativa?.startsWith("AJAG") ?? false));
    setEsSocio(null);
    setJuegaConAlguien(false);
    setAcompanantes([0]);
  }

  return (
    <div className="flex flex-col gap-4">
      {jugador ? (
        <div className="card-ajag p-4">
          <p className="text-sm font-medium text-ajag-verde-900">¿Para quién es la inscripción?</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {[
              { otra: false, texto: "Para mí" },
              { otra: true, texto: "Para otra persona" },
            ].map((opcion) => (
              <button
                key={opcion.texto}
                type="button"
                onClick={() => elegirDestinatario(opcion.otra)}
                aria-pressed={paraOtra === opcion.otra}
                className={`rounded-xl border px-3 py-2 text-sm font-medium transition ${
                  paraOtra === opcion.otra
                    ? "border-ajag-verde-700 bg-ajag-verde-700 text-white"
                    : "border-ajag-gris-200 text-ajag-verde-900 hover:border-ajag-verde-600"
                }`}
              >
                {opcion.texto}
              </button>
            ))}
          </div>
          {paraOtra ? (
            <p className="mt-2 text-xs text-ajag-gris-500">
              Escribe sus datos. Esta inscripción no aparecerá en tu cuenta: los emails le llegarán
              a la dirección que indiques y, al terminar, verás cómo pagarla.
            </p>
          ) : null}
        </div>
      ) : null}
      <form key={paraOtra ? "otra" : "yo"} action={formAction} className="card-ajag flex flex-col gap-5 p-6">
        <CamposAntispam />
        <input type="hidden" name="para_otra_persona" value={paraOtra ? "1" : ""} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="nombre" className="block text-sm font-medium text-ajag-verde-900">
              Nombre *
            </label>
            <input
              id="nombre"
              name="nombre"
              required
              defaultValue={datos?.nombre}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          </div>
          <div>
            <label htmlFor="apellidos" className="block text-sm font-medium text-ajag-verde-900">
              Apellidos *
            </label>
            <input
              id="apellidos"
              name="apellidos"
              required
              defaultValue={datos?.apellidos}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-ajag-verde-900">
              Email *
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              defaultValue={datos?.email ?? ""}
              className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
            />
          </div>
          <div>
            <label htmlFor="licencia_federativa" className="block text-sm font-medium text-ajag-verde-900">
              Licencia federativa {sinLicencia ? "" : "*"}
            </label>
            {sinLicencia ? (
              // Sin "name": el valor es solo informativo (se genera en el
              // servidor, ver actions.ts), así que no debe ir en el FormData.
              // readOnly y no disabled: un campo disabled queda fuera del
              // FormData igualmente, pero además rompería el desplazamiento
              // de índices si este patrón se copia alguna vez a una tabla
              // dinámica (ver CLAUDE.md).
              <input
                id="licencia_federativa"
                readOnly
                value={
                  datos?.licencia_federativa?.startsWith("AJAG")
                    ? datos.licencia_federativa
                    : "Se generará automáticamente al confirmar"
                }
                className="mt-1 w-full cursor-not-allowed rounded-xl border border-ajag-gris-200 bg-ajag-gris-100 px-4 py-2.5 text-sm text-ajag-gris-500 outline-none"
              />
            ) : (
              <input
                id="licencia_federativa"
                name="licencia_federativa"
                required
                defaultValue={datos?.licencia_federativa ?? ""}
                className="mt-1 w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
              />
            )}
            <label className="mt-1.5 flex items-center gap-2 text-xs text-ajag-gris-500">
              <input
                type="checkbox"
                name="sin_licencia"
                checked={sinLicencia}
                onChange={(e) => setSinLicencia(e.target.checked)}
              />
              No tengo licencia federativa
            </label>
          </div>
        </div>

        <div>
          <label htmlFor="handicap" className="block text-sm font-medium text-ajag-verde-900">
            Hándicap
          </label>
          <input
            id="handicap"
            name="handicap"
            type="number"
            step="0.1"
            placeholder="Ej. 18.4"
            defaultValue={datos?.handicap ?? ""}
            className="mt-1 w-full max-w-[10rem] rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
          />
          <p className="mt-1 text-xs text-ajag-gris-500">
            Se usa para formar los grupos de salida por nivel.
          </p>
        </div>

        {tieneDistincionSocio ? (
          <div>
            <span className="text-sm font-medium text-ajag-verde-900">
              ¿Eres socio del club? *
            </span>
            <div className="mt-1 flex gap-4">
              <label className="flex items-center gap-2 text-sm text-ajag-gris-500">
                <input
                  type="radio"
                  name="es_socio"
                  value="si"
                  required
                  checked={esSocio === "si"}
                  onChange={() => setEsSocio("si")}
                />
                Sí, soy socio ({formatearPrecio(precioSocioCents!)})
              </label>
              <label className="flex items-center gap-2 text-sm text-ajag-gris-500">
                <input
                  type="radio"
                  name="es_socio"
                  value="no"
                  required
                  checked={esSocio === "no"}
                  onChange={() => setEsSocio("no")}
                />
                No ({formatearPrecio(precioCents)})
              </label>
            </div>
          </div>
        ) : null}

        <div>
          <span className="text-sm font-medium text-ajag-verde-900">Sexo *</span>
          <div className="mt-1 flex gap-4">
            {(["masculino", "femenino"] as const).map((valor) => (
              <label key={valor} className="flex items-center gap-2 text-sm text-ajag-gris-500">
                <input
                  type="radio"
                  name="sexo"
                  value={valor}
                  required
                  defaultChecked={datos?.sexo === valor}
                />
                {valor === "masculino" ? "Masculino" : "Femenino"}
              </label>
            ))}
          </div>
        </div>

        <div className="border-t border-ajag-gris-100 pt-4">
          <span className="text-sm font-medium text-ajag-verde-900">
            ¿Juegas con alguien en la partida?
          </span>
          <div className="mt-1 flex gap-4">
            <label className="flex items-center gap-2 text-sm text-ajag-gris-500">
              <input
                type="radio"
                name="juega_con_alguien_ui"
                checked={juegaConAlguien}
                onChange={() => setJuegaConAlguien(true)}
              />
              Sí
            </label>
            <label className="flex items-center gap-2 text-sm text-ajag-gris-500">
              <input
                type="radio"
                name="juega_con_alguien_ui"
                checked={!juegaConAlguien}
                onChange={() => setJuegaConAlguien(false)}
              />
              No
            </label>
          </div>

          {juegaConAlguien ? (
            <div className="mt-3 flex flex-col gap-2">
              <p className="text-xs text-ajag-gris-500">
                Indica la licencia federativa de con quién quieres jugar. El
                organizador intentará agruparos, pero puede requerir ajustes
                según el criterio de handicap del torneo. Si aún no se ha
                inscrito, no pasa nada: basta con que uno de los dos lo indique,
                y con cuenta puedes añadirlo después desde Mi cuenta.
              </p>
              {acompanantes.map((key) => (
                <div key={key} className="flex items-center gap-2">
                  <input
                    name="juega_con_licencia"
                    placeholder="Licencia federativa del acompañante"
                    className="w-full rounded-xl border border-ajag-gris-200 px-4 py-2.5 text-sm outline-none focus:border-ajag-verde-600"
                  />
                  {acompanantes.length > 1 ? (
                    <button
                      type="button"
                      aria-label="Quitar"
                      onClick={() =>
                        setAcompanantes((prev) => prev.filter((k) => k !== key))
                      }
                      className="text-ajag-gris-500 hover:text-ajag-rojo-600"
                    >
                      <X size={18} />
                    </button>
                  ) : null}
                </div>
              ))}
              {acompanantes.length < MAX_ACOMPANANTES ? (
                <button
                  type="button"
                  onClick={() =>
                    setAcompanantes((prev) => [...prev, (prev.at(-1) ?? 0) + 1])
                  }
                  className="flex w-fit items-center gap-1 text-sm font-medium text-ajag-verde-700 hover:underline"
                >
                  <Plus size={16} /> Añadir otro jugador
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {state.error ? <p className="text-sm text-ajag-rojo-600">{state.error}</p> : null}

        <div className="flex items-center justify-between border-t border-ajag-gris-100 pt-4">
          <span className="text-sm text-ajag-gris-500">
            {enListaEspera ? "Precio si se libera tu plaza" : "Precio de la inscripción"}
          </span>
          <span className="font-display text-lg font-semibold text-ajag-verde-900">
            {formatearPrecio(precioMostrado)}
          </span>
        </div>

        <p className="text-xs text-ajag-gris-500">
          {paraOtra
            ? "Al inscribir a otra persona confirmas que te ha autorizado y que acepta los "
            : "Al inscribirte aceptas los "}
          <Link href="/terminos" target="_blank" className="text-ajag-verde-700 underline">
            Términos y condiciones
          </Link>{" "}
          y la{" "}
          <Link href="/privacidad" target="_blank" className="text-ajag-verde-700 underline">
            Política de privacidad
          </Link>
          , incluida la publicación de {paraOtra ? "su" : "tu"} nombre, hándicap y resultado en horarios y
          clasificaciones.
        </p>

        <button
          type="submit"
          disabled={pending}
          className={`rounded-xl px-5 py-3 text-sm font-medium transition disabled:opacity-60 ${
            enListaEspera
              ? "bg-ajag-oro-500 text-ajag-verde-950 hover:bg-ajag-oro-600"
              : "bg-ajag-verde-700 text-white hover:bg-ajag-verde-600"
          }`}
        >
          {enListaEspera
            ? pending
              ? "Apuntando..."
              : "Apuntarme a la lista de espera"
            : pending
              ? "Enviando..."
              : "Confirmar inscripción"}
        </button>

        {whatsappTelefono ? (
          <button
            type="button"
            onClick={() =>
              alert(
                `Las inscripciones de este torneo se gestionan vía WhatsApp en el teléfono ${whatsappTelefono}.`,
              )
            }
            className="text-center text-sm font-medium text-ajag-rojo-600 hover:underline"
          >
            Gestionar la inscripción fuera de la web vía WhatsApp
          </button>
        ) : null}
      </form>
    </div>
  );
}
