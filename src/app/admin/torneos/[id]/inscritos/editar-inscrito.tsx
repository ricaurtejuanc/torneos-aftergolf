"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, X } from "lucide-react";
import { editarInscrito, type DatosEdicionInscrito } from "./actions";

export interface InscritoEditable {
  inscripcionId: string;
  nombre: string;
  apellidos: string;
  email: string | null;
  telefono: string | null;
  licenciaFederativa: string | null;
  handicap: number | null;
  sexo: string | null;
  tieneCuenta: boolean;
}

const claseInput =
  "mt-1 w-full rounded-lg border border-ajag-gris-200 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-ajag-verde-600";

/**
 * Botón "Editar" de un inscrito: abre un recuadro para corregir sus datos
 * (un email mal escrito, una licencia mal puesta, el hándicap...).
 */
export function EditarInscrito({ inscrito }: { inscrito: InscritoEditable }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inicial: DatosEdicionInscrito = {
    nombre: inscrito.nombre,
    apellidos: inscrito.apellidos,
    email: inscrito.email ?? "",
    telefono: inscrito.telefono ?? "",
    licencia: inscrito.licenciaFederativa ?? "",
    handicap: inscrito.handicap == null ? "" : String(inscrito.handicap),
    sexo: inscrito.sexo ?? "",
  };
  const [datos, setDatos] = useState(inicial);

  function abrir() {
    setDatos(inicial);
    setError(null);
    setAbierto(true);
  }

  function campo(clave: keyof DatosEdicionInscrito) {
    return {
      value: datos[clave],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setDatos((d) => ({ ...d, [clave]: e.target.value })),
    };
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = await editarInscrito(inscrito.inscripcionId, datos);
      if (!r.ok) {
        setError(r.error ?? "No se ha podido guardar.");
        return;
      }
      setAbierto(false);
      router.refresh();
    });
  }

  const cambiaLicencia =
    (inscrito.licenciaFederativa ?? "") !== "" &&
    datos.licencia.replace(/\s+/g, "").toUpperCase() !== (inscrito.licenciaFederativa ?? "").toUpperCase();

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-ajag-verde-700 transition hover:bg-ajag-verde-50"
      >
        <Pencil size={12} /> Editar
      </button>

      {abierto ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => !pending && setAbierto(false)}
        >
          <form
            onSubmit={guardar}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Editar datos del inscrito"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 text-left shadow-xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-ajag-verde-900">Editar inscrito</h2>
                <p className="text-xs text-ajag-gris-500">
                  Corrige los datos que el jugador puso mal al inscribirse.
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setAbierto(false)}
                disabled={pending}
                className="rounded-full p-1 text-ajag-gris-500 hover:bg-ajag-gris-100"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-ajag-verde-900">
                Nombre
                <input required maxLength={100} className={claseInput} {...campo("nombre")} />
              </label>
              <label className="text-xs font-medium text-ajag-verde-900">
                Apellidos
                <input required maxLength={150} className={claseInput} {...campo("apellidos")} />
              </label>
              <label className="text-xs font-medium text-ajag-verde-900 sm:col-span-2">
                Email
                <input type="email" maxLength={254} className={claseInput} {...campo("email")} />
                {inscrito.tieneCuenta ? (
                  <span className="mt-1 block font-normal text-ajag-gris-500">
                    Tiene cuenta en la web: cambia el email de contacto, no con el que entra.
                  </span>
                ) : null}
              </label>
              <label className="text-xs font-medium text-ajag-verde-900">
                Licencia federativa
                <input required maxLength={30} className={`${claseInput} uppercase`} {...campo("licencia")} />
              </label>
              <label className="text-xs font-medium text-ajag-verde-900">
                Hándicap
                <input inputMode="decimal" maxLength={6} className={claseInput} {...campo("handicap")} />
              </label>
              <label className="text-xs font-medium text-ajag-verde-900">
                Teléfono
                <input type="tel" maxLength={30} className={claseInput} {...campo("telefono")} />
              </label>
              <label className="text-xs font-medium text-ajag-verde-900">
                Sexo
                <select className={claseInput} {...campo("sexo")}>
                  <option value="">Sin indicar</option>
                  <option value="masculino">Hombre</option>
                  <option value="femenino">Mujer</option>
                </select>
              </label>
            </div>

            {cambiaLicencia ? (
              <p className="mt-3 rounded-lg bg-ajag-oro-500/15 px-3 py-2 text-xs text-ajag-oro-700">
                Se cambiará la licencia también en sus otras inscripciones y resultados, y en los
                &quot;juego con&quot; de este torneo que usaban la antigua.
              </p>
            ) : null}
            {error ? <p className="mt-3 text-sm text-ajag-rojo-600">{error}</p> : null}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAbierto(false)}
                disabled={pending}
                className="rounded-full px-4 py-2 text-sm font-medium text-ajag-gris-500 hover:bg-ajag-gris-100"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={pending}
                className="rounded-full bg-ajag-verde-700 px-4 py-2 text-sm font-medium text-white hover:bg-ajag-verde-600 disabled:opacity-60"
              >
                {pending ? "Guardando..." : "Guardar cambios"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
