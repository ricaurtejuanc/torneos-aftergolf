import Image from "next/image";
import { redirect } from "next/navigation";
import { getUsuarioAdmin } from "@/lib/auth";
import { obtenerOrganizadorActual } from "@/lib/data/organizador";
import { economiaActiva } from "@/lib/data/configuracion";
import { contarPendientesAdmin } from "@/lib/data/avisos-admin";
import { MenuAdmin, type GrupoMenu } from "@/components/admin/menu-admin";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const admin = await getUsuarioAdmin();
  if (!admin) redirect("/login?next=/admin");

  // La cabecera del panel llevaba el logo de AJAG fijo, así que un admin de
  // cualquier otro organizador gestionaba su club bajo una marca ajena.
  const organizador = await obtenerOrganizadorActual();

  // La economía es opcional por organizador (se enciende y apaga en
  // /admin/economia): si está apagada, ni siquiera se ofrece en el menú.
  const conEconomia = admin.organizador_id ? await economiaActiva(admin.organizador_id) : false;
  const { pagosPendientes, consultasSinLeer } = await contarPendientesAdmin();

  // El menú se agrupa por lo que el organizador quiere hacer, no por tabla:
  // cinco grupos en lugar de doce opciones sueltas.
  const grupos: GrupoMenu[] = [
    { clave: "inicio", label: "Inicio", href: "/admin", enlaces: [] },
    {
      clave: "torneos",
      label: "Torneos",
      enlaces: [
        { href: "/admin/torneos", label: "Mis torneos" },
        { href: "/admin/torneos/nuevo", label: "+ Crear torneo" },
        { href: "/admin/ligas", label: "Ligas y Pool" },
      ],
    },
    {
      clave: "personas",
      label: "Personas",
      enlaces: [
        { href: "/admin/usuarios", label: "Jugadores" },
        { href: "/admin/consultas", label: "Mensajes y consultas", aviso: consultasSinLeer },
        { href: "/admin/administradores", label: "Equipo organizador" },
      ],
    },
    {
      clave: "dinero",
      label: "Dinero",
      enlaces: [
        { href: "/admin/pedidos", label: "Pagos por confirmar", aviso: pagosPendientes },
        ...(conEconomia ? [{ href: "/admin/economia", label: "Pérdidas y ganancias" }] : []),
      ],
    },
    {
      clave: "club",
      label: "Mi club",
      enlaces: [
        { href: "/admin/configuracion", label: "Datos, pagos y legal" },
        { href: "/admin/patrocinadores", label: "Patrocinadores" },
        { href: "/admin/campos", label: "Campos de golf" },
        { href: "/admin/manual", label: "Manual de uso" },
      ],
    },
  ];

  return (
    <div className="mx-auto flex max-w-6xl gap-6 px-4 py-8">
      <aside className="hidden w-60 shrink-0 md:block print:hidden">
        <div className="sticky top-24 flex flex-col gap-1">
          <div className="mb-3 flex items-center gap-2 px-2">
            <Image
              src={organizador?.logo_url || "/Logo_AJAG.svg"}
              alt={organizador?.nombre ?? "AJAG Golf"}
              width={28}
              height={28}
            />
            <span className="font-display text-sm font-semibold text-ajag-verde-900">
              Panel admin
            </span>
          </div>
          <MenuAdmin grupos={grupos} />
          <p className="mt-4 px-3 text-xs text-ajag-gris-500">
            Sesión: {admin.nombre}
          </p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="md:hidden">
          <MenuAdmin grupos={grupos} movil />
        </div>
        {children}
      </div>
    </div>
  );
}
