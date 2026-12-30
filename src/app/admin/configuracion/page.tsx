import type { Metadata } from "next";
import {
  obtenerBizumNumero,
  obtenerCategoriasExtras,
  obtenerDatosLegales,
  obtenerDatosPago,
  obtenerWhatsappTelefono,
} from "@/lib/data/configuracion";
import { BizumForm } from "./bizum-form";
import { CategoriasExtrasForm } from "./categorias-extras-form";
import { DatosLegalesForm } from "./datos-legales-form";
import { MetodosPagoForm } from "./metodos-pago-form";
import { WhatsappForm } from "./whatsapp-form";
import { VisualizarPantalla } from "@/components/admin/visualizar-pantalla";

export const metadata: Metadata = { title: "Configuración · Admin" };

export default async function AdminConfiguracionPage() {
  const [bizumNumero, categoriasExtras, datosPago, whatsappTelefono, datosLegales] = await Promise.all([
    obtenerBizumNumero(),
    obtenerCategoriasExtras(),
    obtenerDatosPago(),
    obtenerWhatsappTelefono(),
    obtenerDatosLegales(),
  ]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-semibold text-ajag-verde-900">Configuración</h1>
        <VisualizarPantalla href="/aviso-legal" />
      </div>
      <div className="mt-6 flex flex-col gap-6">
        {datosPago && <MetodosPagoForm
          bizumNumero={datosPago.bizum_numero}
          bizumNombre={datosPago.bizum_nombre}
          transferenciaNumero={datosPago.transferencia_numero}
          transferenciaNombre={datosPago.transferencia_nombre}
        />}
        <BizumForm numeroActual={bizumNumero} />
        <WhatsappForm telefonoActual={whatsappTelefono} />
        <CategoriasExtrasForm categoriasIniciales={categoriasExtras} />
        <DatosLegalesForm datosActuales={datosLegales} />
      </div>
    </div>
  );
}
