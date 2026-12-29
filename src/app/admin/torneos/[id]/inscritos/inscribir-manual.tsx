"use client";

import { useRef, useState, useTransition } from "react";
import { Download, FileUp, UserPlus, X } from "lucide-react";
import {
  inscribirJugadoresManual,
  type EstadoInscripcionManualForm,
  type FilaInscripcionManual,
} from "./actions";

const COLUMNAS = [
  "nombre",
  "apellidos",
  "licencia",
  "handicap",
  "sexo",
  "email",
  "telefono",
  "socio",
  "pagado",
  "juega_con",
] as const;

const esAfirmativo = (v: unknown) => /^(s[ií]|x|1|true|yes|ok|pagado)$/i.test(String(v ?? "").trim());

/** Celda de un Excel por nombre de columna, sin distinguir mayúsculas, tildes ni espacios. */
function leerCelda(fila: Record<string, unknown>, ...nombres: string[]): string {
  const normalizar = (t: string) =>
    t
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[\s_]+/g, "");
  const buscados = nombres.map(normalizar);
  for (const [clave, valor] of Object.entries(fila)) {
    if (buscados.includes(normalizar(clave))) return String(valor ?? "").trim();
  }
  return "";
}

const campo =
  "w-full rounded-xl border border-ajag-gris-200 px-3 py-2 text-sm outline-none focus:border-ajag-verde-600";

/**
 * Inscripción hecha por el organizador: para quien se apunta por WhatsApp,
 * por teléfono o en el club. Uno a uno con el formulario, o muchos de una
 * vez con un Excel (hay plantilla para descargar).
 */
export function InscribirManual({
  torneoId,
  tieneSocio,
  tieneCupo,
}: {
  torneoId: string;
  tieneSocio: boolean;
  tieneCupo: boolean;
}) {
  const [modo, setModo] = useState<"cerrado" | "formulario" | "excel">("cerrado");
  const [resultado, setResultado] = useState<EstadoInscripcionManualForm | null>(null);
  const [filasExcel, setFilasExcel] = useState<FilaInscripcionManual[]>([]);
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [forzarPlaza, setForzarPlaza] = useState(false);
  const [enviarEmail, setEnviarEmail] = useState(true);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const inputExcelRef = useRef<HTMLInputElement>(null);

  function abrir(nuevo: "formulario" | "excel") {
    setModo(modo === nuevo ? "cerrado" : nuevo);
    setResultado(null);
  }

  function enviar(filas: FilaInscripcionManual[], alTerminar?: () => void) {
    startTransition(async () => {
      const r = await inscribirJugadoresManual(torneoId, filas, { forzarPlaza, enviarEmail });
      setResultado(r);
      if (r.ok) alTerminar?.();
    });
  }

  function enviarFormulario(formData: FormData) {
    const texto = (n: string) => String(formData.get(n) ?? "").trim();
    enviar(
      [
        {
          nombre: texto("nombre"),
          apellidos: texto("apellidos"),
          licencia: formData.get("sin_licencia") === "on" ? "" : texto("licencia"),
          handicap: texto("handicap"),
          sexo: texto("sexo"),
          email: texto("email"),
          telefono: texto("telefono"),
          socio: formData.get("socio") === "on",
          pagado: formData.get("pagado") === "on",
          juegaCon: texto("juega_con"),
        },
      ],
      () => formRef.current?.reset(),
    );
  }

  async function descargarPlantilla() {
    const XLSX = await import("xlsx");
    const ejemplo = {
      nombre: "Ana",
      apellidos: "García López",
      licencia: "AM12345678",
      handicap: "18,4",
      sexo: "mujer",
      email: "ana@ejemplo.com",
      telefono: "600000000",
      socio: tieneSocio ? "sí" : "",
      pagado: "no",
      juega_con: "",
    };
    const hoja = XLSX.utils.json_to_sheet([ejemplo], { header: [...COLUMNAS] });
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, "Inscritos");
    XLSX.writeFile(libro, "plantilla-inscritos.xlsx");
  }

  async function leerExcel(archivo: File) {
    setResultado(null);
    const XLSX = await import("xlsx");
    const libro = XLSX.read(await archivo.arrayBuffer());
    const hoja = libro.Sheets[libro.SheetNames[0]];
    const filas = XLSX.utils.sheet_to_json<Record<string, unknown>>(hoja, { defval: "", raw: false });
    setNombreArchivo(archivo.name);
    setFilasExcel(
      filas
        .map((f) => ({
          nombre: leerCelda(f, "nombre"),
          apellidos: leerCelda(f, "apellidos", "apellido"),
          licencia: leerCelda(f, "licencia", "licencia federativa"),
          handicap: leerCelda(f, "handicap", "hcp", "hándicap"),
          sexo: leerCelda(f, "sexo"),
          email: leerCelda(f, "email", "correo", "e-mail"),
          telefono: leerCelda(f, "telefono", "teléfono", "movil", "móvil"),
          socio: esAfirmativo(leerCelda(f, "socio")),
          pagado: esAfirmativo(leerCelda(f, "pagado", "pago")),
          juegaCon: leerCelda(f, "juega_con", "juega con"),
        }))
        .filter((f) => f.nombre || f.apellidos),
    );
  }

  const opcionesComunes = (
    <div className="flex flex-col gap-2 text-sm text-ajag-verde-900">
      {tieneCupo ? (
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={forzarPlaza}
            onChange={(e) => setForzarPlaza(e.target.checked)}
            className="mt-0.5 accent-ajag-verde-700"
          />
          <span>
            Darle plaza aunque el cupo esté lleno
            <span className="block text-xs text-ajag-gris-500">
              Si no lo marcas y no quedan plazas, va a la lista de espera.
            </span>
          </span>
        </label>
      ) : null}
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={enviarEmail}
          onChange={(e) => setEnviarEmail(e.target.checked)}
          className="mt-0.5 accent-ajag-verde-700"
        />
        <span>
          Enviar email de confirmación al jugador
          <span className="block text-xs text-ajag-gris-500">Solo a quien tenga email.</span>
        </span>
      </label>
    </div>
  );

  return (
    <div className="mb-6">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => abrir("formulario")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition ${
            modo === "formulario"
              ? "bg-ajag-verde-700 text-white"
              : "border border-ajag-gris-200 text-ajag-verde-900 hover:bg-ajag-verde-50"
          }`}
        >
          <UserPlus size={16} /> Inscribir jugador
        </button>
        <button
          type="button"
          onClick={() => abrir("excel")}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition ${
            modo === "excel"
              ? "bg-ajag-verde-700 text-white"
              : "border border-ajag-gris-200 text-ajag-verde-900 hover:bg-ajag-verde-50"
          }`}
        >
          <FileUp size={16} /> Importar desde Excel
        </button>
      </div>

      {modo !== "cerrado" ? (
        <div className="card-ajag mt-3 p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <p className="text-sm text-ajag-gris-500">
              Para jugadores que se apuntan por WhatsApp, por teléfono o en el club. Ocupan plaza
              igual que una inscripción por la web.
            </p>
            <button
              type="button"
              aria-label="Cerrar"
              onClick={() => setModo("cerrado")}
              className="text-ajag-gris-500 hover:text-ajag-verde-900"
            >
              <X size={18} />
            </button>
          </div>

          {modo === "formulario" ? (
            <form ref={formRef} action={enviarFormulario} className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <input name="nombre" required placeholder="Nombre *" className={campo} />
                <input name="apellidos" required placeholder="Apellidos *" className={campo} />
                <div>
                  <input name="licencia" placeholder="Licencia federativa" className={campo} />
                  <label className="mt-1 flex items-center gap-2 text-xs text-ajag-gris-500">
                    <input type="checkbox" name="sin_licencia" className="accent-ajag-verde-700" />
                    No tiene licencia (se le genera un código)
                  </label>
                </div>
                <input
                  name="handicap"
                  inputMode="decimal"
                  placeholder="Hándicap"
                  className={`${campo} self-start`}
                />
                <input name="email" type="email" placeholder="Email (opcional)" className={campo} />
                <input name="telefono" type="tel" placeholder="Teléfono (opcional)" className={campo} />
                <input
                  name="juega_con"
                  placeholder="Juega con: licencias separadas por comas (opcional)"
                  className={`${campo} sm:col-span-2`}
                />
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ajag-verde-900">
                <span className="flex items-center gap-3">
                  Sexo
                  <label className="flex items-center gap-1.5">
                    <input type="radio" name="sexo" value="hombre" className="accent-ajag-verde-700" />
                    Hombre
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="radio" name="sexo" value="mujer" className="accent-ajag-verde-700" />
                    Mujer
                  </label>
                </span>
                {tieneSocio ? (
                  <label className="flex items-center gap-2">
                    <input type="checkbox" name="socio" className="accent-ajag-verde-700" />
                    Es socio (precio de socio)
                  </label>
                ) : null}
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="pagado" className="accent-ajag-verde-700" />
                  Ya ha pagado
                </label>
              </div>
              <p className="-mt-2 text-xs text-ajag-gris-500">
                &quot;Ya ha pagado&quot; la deja confirmada; si no, queda pendiente de pago y la
                confirmas en Pagos cuando pague.
              </p>
              {opcionesComunes}
              <button
                type="submit"
                disabled={pending}
                className="w-fit rounded-full bg-ajag-verde-700 px-5 py-2 text-sm font-medium text-white hover:bg-ajag-verde-600 disabled:opacity-60"
              >
                {pending ? "Inscribiendo..." : "Inscribir"}
              </button>
            </form>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-ajag-verde-900">
                Una fila por jugador con las columnas: <strong>{COLUMNAS.join(", ")}</strong>. Solo
                nombre y apellidos son obligatorios. En sexo, &quot;hombre&quot; o
                &quot;mujer&quot;; en socio y pagado, &quot;sí&quot; o &quot;no&quot;; sin licencia
                se le genera un código.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={descargarPlantilla}
                  className="flex items-center gap-2 rounded-xl border border-ajag-gris-200 px-4 py-2 text-sm font-medium text-ajag-verde-900 hover:bg-ajag-verde-50"
                >
                  <Download size={16} /> Descargar plantilla
                </button>
                <button
                  type="button"
                  onClick={() => inputExcelRef.current?.click()}
                  className="flex items-center gap-2 rounded-xl border border-ajag-gris-200 px-4 py-2 text-sm font-medium text-ajag-verde-900 hover:bg-ajag-verde-50"
                >
                  <FileUp size={16} /> Elegir archivo
                </button>
                <input
                  ref={inputExcelRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const archivo = e.target.files?.[0];
                    e.target.value = "";
                    if (archivo) void leerExcel(archivo);
                  }}
                />
              </div>
              {nombreArchivo ? (
                <p className="text-sm text-ajag-verde-900">
                  {nombreArchivo}: {filasExcel.length}{" "}
                  {filasExcel.length === 1 ? "jugador" : "jugadores"} para inscribir
                  {filasExcel.length > 0
                    ? ` (${filasExcel.filter((f) => f.pagado).length} ya pagados)`
                    : ""}
                  .
                </p>
              ) : null}
              {opcionesComunes}
              <button
                type="button"
                disabled={pending || filasExcel.length === 0}
                onClick={() =>
                  enviar(filasExcel, () => {
                    setFilasExcel([]);
                    setNombreArchivo("");
                  })
                }
                className="w-fit rounded-full bg-ajag-verde-700 px-5 py-2 text-sm font-medium text-white hover:bg-ajag-verde-600 disabled:opacity-60"
              >
                {pending
                  ? "Inscribiendo..."
                  : `Inscribir ${filasExcel.length || ""} ${filasExcel.length === 1 ? "jugador" : "jugadores"}`}
              </button>
            </div>
          )}

          {resultado ? (
            <div className="mt-4 rounded-xl bg-ajag-gris-100/60 p-3 text-sm">
              {resultado.error ? <p className="mb-1 text-ajag-rojo-600">{resultado.error}</p> : null}
              <ul className="flex flex-col gap-0.5">
                {(resultado.resultados ?? []).map((r) => (
                  <li key={r.fila} className={r.ok ? "text-ajag-verde-700" : "text-ajag-rojo-600"}>
                    {r.ok ? "✓" : "✗"} {r.nombre}: {r.mensaje}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
