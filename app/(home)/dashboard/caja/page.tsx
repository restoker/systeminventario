import { api } from "@/lib/auth";
import db from "@/server";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import SidebarAux, { type UserRole } from "../../_ui/Sidebar";
import SelectSucursal from "./_ui/SelectSucursal";
import AbrirCajaView from "./_ui/AbrirCajaView";
import CajaAbiertaView from "./_ui/CajaAbiertaView";
import { formatCajaAbiertaData, getCajaAbiertaResumen } from "@/server/queries/caja";

export const dynamic = 'force-dynamic';

interface PageProps {
    searchParams: Promise<{
        sucursalId?: string;
    }>;
}

export default async function CajaPage({ searchParams }: PageProps) {
    const session = await api.getSession({ headers: await headers() });

    if (!session?.user) return redirect("/login");

    const userRole = session.user.role;
    if (userRole !== 'admin' && userRole !== 'saler') {
        return notFound();
    }

    const role: UserRole = userRole;
    const isAdmin = role === 'admin';
    const params = await searchParams;
    const sucursalId = params?.sucursalId;

    // Tanto administradores como vendedores pueden elegir en qué sucursal abrir y gestionar caja
    const sucursales = await db.query.sucursal.findMany({
        where: isAdmin ? undefined : { activo: true },
        orderBy: { nombre: 'asc' },
    });

    const selectedSucursal = sucursalId
        ? sucursales.find((s) => s.id === sucursalId)
        : null;

    if (!selectedSucursal) {
        return (
            <SidebarAux role={role}>
                <SelectSucursal sucursales={sucursales} />
            </SidebarAux>
        );
    }

    const cajaAbierta = await db.query.caja.findFirst({
        where: {
            AND: [
                { estado: 'abierto' },
                { sucursalId: selectedSucursal.id },
            ],
        },
        with: {
            usuario: true,
        },
    });

    if (cajaAbierta) {
        const resumen = await getCajaAbiertaResumen(
            cajaAbierta.id,
            cajaAbierta.montoApertura
        );
        const cajaInfo = formatCajaAbiertaData(cajaAbierta);

        return (
            <SidebarAux role={role}>
                <CajaAbiertaView
                    sucursal={selectedSucursal}
                    sucursales={sucursales}
                    caja={cajaInfo}
                    resumen={resumen}
                    canChangeSucursal={true}
                    isAdmin={isAdmin}
                />
            </SidebarAux>
        );
    }

    return (
        <SidebarAux role={role}>
            <AbrirCajaView
                sucursal={selectedSucursal}
                sucursales={sucursales}
                canChangeSucursal={true}
            />
        </SidebarAux>
    );
}
