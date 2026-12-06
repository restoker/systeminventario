import { api } from "@/lib/auth";
import db from "@/server";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import SidebarAux, { type UserRole } from "../../_ui/Sidebar";
import SelectSucursal from "../caja/_ui/SelectSucursal";
import AbrirCajaView from "../caja/_ui/AbrirCajaView";
import PosTerminal, { PosStockItem } from "./_ui/PosTerminal";

export const dynamic = 'force-dynamic';

interface PageProps {
    searchParams: Promise<{
        sucursalId?: string;
    }>;
}

export default async function PosPage({ searchParams }: PageProps) {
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

    const [configuraciones, rucPrincipal, sucursales] = await Promise.all([
        db.query.configuracion.findFirst(),
        db.query.rucEmpresa.findFirst({
            where: { esPrincipal: true },
        }),
        // Tanto administradores como vendedores eligen en qué sucursal activa operar el POS
        db.query.sucursal.findMany({
            where: isAdmin ? undefined : { activo: true },
            orderBy: { nombre: 'asc' },
        }),
    ]);

    const selectedSucursal = sucursalId
        ? sucursales.find((s) => s.id === sucursalId)
        : null;

    if (!selectedSucursal) {
        return (
            <SidebarAux role={role}>
                <SelectSucursal
                    sucursales={sucursales}
                    targetUrl="/dashboard/pos"
                    moduleName="Punto de Venta"
                    title="Punto de Venta (POS) - Selección de Local"
                    subtitle="Selecciona la tienda o sucursal donde deseas vender y operar la caja."
                    actionLabel="Ingresar al POS"
                />
            </SidebarAux>
        );
    }

    // Validar si hay una caja abierta para la sucursal seleccionada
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

    // Si NO hay caja abierta en la sucursal elegida, permitir abrir caja o cambiar de sucursal
    if (!cajaAbierta) {
        return (
            <SidebarAux role={role}>
                <AbrirCajaView
                    sucursal={selectedSucursal}
                    sucursales={sucursales}
                    canChangeSucursal={true}
                    returnUrl="/dashboard/pos"
                    moduleName="Punto de Venta"
                    description="Para poder realizar ventas en el Punto de Venta (POS) en esta sucursal, es indispensable abrir la caja primero."
                />
            </SidebarAux>
        );
    }

    // Si hay caja abierta, cargar los productos de la sucursal elegida y los catálogos
    const [stocks, tipoDocumentos, allTiposComprobante, tiposPago] = await Promise.all([
        db.query.stockSucursal.findMany({
            where: { sucursalId: selectedSucursal.id },
            with: {
                producto: {
                    with: {
                        categoria: true,
                        marca: true,
                        unidad: true,
                        proveedor: true,
                        igv: true,
                        imagenes: true,
                    },
                },
            },
            orderBy: { cantidad: 'desc' },
        }),
        db.query.tipoDocumento.findMany({
            where: { estado: true },
            orderBy: { nombre: 'asc' },
        }),
        db.query.tipoComprobante.findMany({
            orderBy: { nombre: 'asc' },
        }),
        db.query.tipoPago.findMany({
            where: { estado: true },
            orderBy: { nombre: 'asc' },
        }),
    ]);

    const tiposComprobante = allTiposComprobante.filter((t) => t.estado !== false);

    return (
        <SidebarAux role={role}>
            <PosTerminal
                sucursal={selectedSucursal}
                sucursales={sucursales}
                caja={cajaAbierta}
                usuario={session.user}
                stocks={stocks as unknown as PosStockItem[]}
                tipoDocumentos={tipoDocumentos}
                tiposComprobante={tiposComprobante}
                tiposPago={tiposPago}
                rucPrincipal={rucPrincipal ?? null}
                recargoTarjeta={configuraciones?.recargoTarjeta ?? 0.05}
                canChangeSucursal={true}
            />
        </SidebarAux>
    );
}
