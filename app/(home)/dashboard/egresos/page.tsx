import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { asc, eq } from 'drizzle-orm';
import { Store } from 'lucide-react';

import { api } from '@/lib/auth';
import db from '@/server';
import { sucursal } from '@/server/schema/sucursal';
import {
    EGRESOS_PAGE_SIZE,
    getEgresosCatalogs,
    getEgresosPaginated,
    normalizeEgresoAnioParam,
    normalizeEgresoFechaParam,
    normalizeEgresoMesParam,
} from '@/server/queries/egresos';
import SidebarAux, { type UserRole } from '@/app/(home)/_ui/Sidebar';
import type {
    EgresoEstadoFiltro,
    EgresoMotivoFiltro,
    EgresosFilters,
    EgresoSucursalOption,
} from '@/interfaces/egresos';
import TablaEgresos from './_ui/TablaEgresos';

export const dynamic = 'force-dynamic';

const VALID_MOTIVOS = new Set<EgresoMotivoFiltro>([
    'all',
    'compras',
    'servicios',
    'remuneracion',
    'administrativo',
    'comision',
    'otros',
]);

const VALID_ESTADOS = new Set<EgresoEstadoFiltro>(['all', 'activo', 'anulado']);

interface PageProps {
    searchParams: Promise<{
        page?: string;
        search?: string;
        fecha?: string;
        mes?: string;
        anio?: string;
        motivo?: string;
        estado?: string;
        sucursalId?: string;
    }>;
}

export default async function EgresosPage({ searchParams }: PageProps) {
    const session = await api.getSession({ headers: await headers() });
    if (!session?.user) {
        return redirect('/login');
    }

    const userRole = session.user.role;
    if (userRole !== 'admin' && userRole !== 'saler') {
        return notFound();
    }

    const role: UserRole = userRole;
    const isAdmin = role === 'admin';
    const params = await searchParams;

    const requestedPage = Math.max(1, parseInt(params.page || '1', 10) || 1);
    const search = params.search?.trim() || '';
    const fecha = normalizeEgresoFechaParam(params.fecha);
    const mes = fecha ? '' : normalizeEgresoMesParam(params.mes);
    const anio = fecha ? '' : normalizeEgresoAnioParam(params.anio);

    const rawMotivo = params.motivo?.trim() as EgresoMotivoFiltro | undefined;
    const motivo: EgresoMotivoFiltro =
        rawMotivo && VALID_MOTIVOS.has(rawMotivo) ? rawMotivo : 'all';

    const rawEstado = params.estado?.trim() as EgresoEstadoFiltro | undefined;
    const estado: EgresoEstadoFiltro =
        rawEstado && VALID_ESTADOS.has(rawEstado) ? rawEstado : 'all';

    let sucursalId = params.sucursalId?.trim() || 'all';
    let sucursales: EgresoSucursalOption[] = [];

    if (!isAdmin) {
        const usuarioSucursal = await db.query.usuarioSucursal.findFirst({
            where: { userId: session.user.id },
            with: {
                sucursal: true,
            },
        });

        if (!usuarioSucursal || !usuarioSucursal.sucursal) {
            return (
                <SidebarAux role={role}>
                    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                        <div className="rounded-full bg-amber-500/12 p-3 text-amber-700 dark:text-amber-300 mb-3">
                            <Store className="size-6" />
                        </div>
                        <h1 className="text-xl font-semibold text-foreground">
                            Sin sucursal asignada
                        </h1>
                        <p className="text-[15px] text-muted-foreground mt-1.5 max-w-md leading-relaxed">
                            Tu cuenta aún no tiene una sucursal asignada. Solicita a un
                            administrador que te asigne una sede para gestionar egresos.
                        </p>
                    </div>
                </SidebarAux>
            );
        }

        sucursalId = usuarioSucursal.sucursalId;
        sucursales = [
            {
                id: usuarioSucursal.sucursal.id,
                nombre: usuarioSucursal.sucursal.nombre,
                codigo: usuarioSucursal.sucursal.codigo,
            },
        ];
    } else {
        sucursales = await db
            .select({
                id: sucursal.id,
                nombre: sucursal.nombre,
                codigo: sucursal.codigo,
            })
            .from(sucursal)
            .where(eq(sucursal.activo, true))
            .orderBy(asc(sucursal.nombre));
    }

    const activeFilters: EgresosFilters = {
        search,
        fecha,
        mes,
        anio,
        motivo,
        estado,
        sucursalId,
    };

    const [catalogs, initialData] = await Promise.all([
        getEgresosCatalogs(isAdmin ? null : sucursalId),
        getEgresosPaginated(activeFilters, requestedPage, EGRESOS_PAGE_SIZE),
    ]);

    return (
        <SidebarAux role={role}>
            <TablaEgresos
                initialData={initialData}
                initialFilters={activeFilters}
                sucursales={sucursales}
                cajasAbiertas={catalogs.cajasAbiertas}
                availableYears={catalogs.availableYears}
                isAdmin={isAdmin}
            />
        </SidebarAux>
    );
}
