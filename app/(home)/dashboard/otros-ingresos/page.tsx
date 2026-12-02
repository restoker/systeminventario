import React from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { asc, eq } from 'drizzle-orm';
import { Store } from 'lucide-react';

import { api } from '@/lib/auth';
import db from '@/server';
import { sucursal } from '@/server/schema/sucursal';
import {
    getOtrosIngresosCatalogs,
    getOtrosIngresosPaginated,
    OTROS_INGRESOS_PAGE_SIZE,
} from '@/server/queries/otros-ingresos';
import SidebarAux from '@/app/(home)/_ui/Sidebar';
import type {
    OtroIngresoEstadoFiltro,
    OtroIngresoOrdenFiltro,
    OtroIngresoSucursalOption,
    OtrosIngresosFilters,
} from '@/interfaces/otros-ingresos';
import TablaOtrosIngresos from './_ui/TablaOtrosIngresos';

export const dynamic = 'force-dynamic';

const VALID_ESTADOS = new Set<OtroIngresoEstadoFiltro>(['all', 'activo', 'anulado']);

const VALID_SORTS = new Set<OtroIngresoOrdenFiltro>([
    'recientes',
    'antiguos',
    'mayor_monto',
    'menor_monto',
]);

function normalizeMonthParam(value: string | undefined): string {
    const trimmed = value?.trim() || '';
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed) ? trimmed : '';
}

function normalizeDayParam(value: string | undefined): string {
    const trimmed = value?.trim() || '';
    return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(trimmed) ? trimmed : '';
}

interface PageProps {
    searchParams: Promise<{
        page?: string;
        search?: string;
        estado?: string;
        tipoPagoId?: string;
        sucursalId?: string;
        mes?: string;
        dia?: string;
        sortBy?: string;
    }>;
}

export default async function OtrosIngresosPage({ searchParams }: PageProps) {
    const session = await api.getSession({ headers: await headers() });

    if (!session?.user) {
        return redirect('/login');
    }

    const isAdmin = session.user.role === 'admin';
    const role = isAdmin ? 'admin' : 'saler';

    const params = await searchParams;
    const requestedPage = Math.max(1, parseInt(params.page || '1', 10) || 1);
    const search = params.search?.trim() || '';
    const dia = normalizeDayParam(params.dia);
    const mes = dia ? '' : normalizeMonthParam(params.mes);
    const tipoPagoId = params.tipoPagoId?.trim() || 'all';

    const rawEstado = params.estado?.trim() as OtroIngresoEstadoFiltro | undefined;
    const estado: OtroIngresoEstadoFiltro =
        rawEstado && VALID_ESTADOS.has(rawEstado) ? rawEstado : 'all';

    const rawSortBy = params.sortBy?.trim() as OtroIngresoOrdenFiltro | undefined;
    const sortBy: OtroIngresoOrdenFiltro =
        rawSortBy && VALID_SORTS.has(rawSortBy) ? rawSortBy : 'recientes';

    let sucursalId = params.sucursalId?.trim() || 'all';
    let sucursales: OtroIngresoSucursalOption[] = [];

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
                            Tu cuenta aún no tiene una sucursal asignada. Solicita a un administrador que te asigne una sede para consultar los otros ingresos.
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

    const activeFilters: OtrosIngresosFilters = {
        search,
        estado,
        tipoPagoId,
        sucursalId,
        mes,
        dia,
        sortBy,
    };

    const [catalogs, paginated] = await Promise.all([
        getOtrosIngresosCatalogs(),
        getOtrosIngresosPaginated(activeFilters, requestedPage, OTROS_INGRESOS_PAGE_SIZE),
    ]);

    return (
        <SidebarAux role={role}>
            <TablaOtrosIngresos
                ingresos={paginated.ingresos}
                totalCount={paginated.totalCount}
                currentPage={paginated.currentPage}
                totalPages={paginated.totalPages}
                pageSize={paginated.pageSize}
                metrics={paginated.metrics}
                estadoCounts={paginated.estadoCounts}
                metodosPago={catalogs.metodosPago}
                sucursales={sucursales}
                availableYears={catalogs.availableYears}
                isAdmin={isAdmin}
                filters={activeFilters}
            />
        </SidebarAux>
    );
}
