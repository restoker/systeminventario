import React from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { asc, eq } from 'drizzle-orm';

import { api } from '@/lib/auth';
import db from '@/server';
import { sucursal } from '@/server/schema/sucursal';
import {
    getComisionesCatalogs,
    getComisionesData,
    getDaysInMonth,
    getLimaToday,
} from '@/server/queries/comisiones';
import SidebarAux from '@/app/(home)/_ui/Sidebar';
import type {
    ComisionSucursalOption,
    ComisionVistaModo,
    ComisionesFilters,
} from '@/interfaces/comisiones';
import TablaComisiones from './_ui/TablaComisiones';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 20;

function normalizeMonthParam(value: string | undefined, fallback: string): string {
    const trimmed = value?.trim() || '';
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed) ? trimmed : fallback;
}

interface PageProps {
    searchParams: Promise<{
        mes?: string;
        hastaDia?: string;
        vendedorId?: string;
        sucursalId?: string;
        search?: string;
        page?: string;
        vista?: string;
    }>;
}

export default async function ComisionesPage({ searchParams }: PageProps) {
    const session = await api.getSession({ headers: await headers() });

    if (!session?.user) {
        return redirect('/login');
    }

    const isAdmin = session.user.role === 'admin';
    const role = isAdmin ? 'admin' : 'saler';

    const params = await searchParams;
    const today = getLimaToday();

    // Por defecto SOLO consulta el mes en curso; otros meses se cargan bajo demanda al paginar/filtrar
    const rawMes = normalizeMonthParam(params.mes, today.isoMonth);
    const mes = rawMes > today.isoMonth ? today.isoMonth : rawMes;
    const daysInMonth = getDaysInMonth(mes);

    // En el mes actual corta hasta hoy por defecto; en meses anteriores hasta el último día del mes
    const defaultHastaDia = mes === today.isoMonth ? today.day : daysInMonth;
    const parsedHastaDia = params.hastaDia ? parseInt(params.hastaDia, 10) : NaN;
    const hastaDia =
        Number.isFinite(parsedHastaDia) && parsedHastaDia >= 1
            ? Math.min(daysInMonth, parsedHastaDia)
            : defaultHastaDia;

    const requestedPage = Math.max(1, parseInt(params.page || '1', 10) || 1);
    const search = params.search?.trim() || '';
    const vista: ComisionVistaModo = params.vista === 'diario' ? 'diario' : 'detalle';

    // Si es vendedor (saler), solo puede consultar sus propias comisiones
    const vendedorId = isAdmin ? params.vendedorId?.trim() || 'all' : session.user.id;
    const sucursalId = isAdmin ? params.sucursalId?.trim() || 'all' : 'all';

    const [catalogs, sucursales] = await Promise.all([
        getComisionesCatalogs(mes),
        isAdmin
            ? db
                  .select({
                      id: sucursal.id,
                      nombre: sucursal.nombre,
                      codigo: sucursal.codigo,
                  })
                  .from(sucursal)
                  .where(eq(sucursal.activo, true))
                  .orderBy(asc(sucursal.nombre))
            : Promise.resolve<ComisionSucursalOption[]>([]),
    ]);

    const activeFilters: ComisionesFilters = {
        mes,
        hastaDia,
        vendedorId,
        sucursalId,
        search,
    };

    const data = await getComisionesData(activeFilters, requestedPage, PAGE_SIZE, catalogs, vista);

    return (
        <SidebarAux role={role}>
            <TablaComisiones
                ventas={data.ventas}
                resumenPorDia={data.resumenPorDia}
                resumenPorVendedor={data.resumenPorVendedor}
                metrics={data.metrics}
                totalCount={data.totalCount}
                currentPage={data.currentPage}
                totalPages={data.totalPages}
                pageSize={data.pageSize}
                daysInMonth={data.daysInMonth}
                earliestMonthIso={catalogs.earliestMonthIso}
                defaultRate={catalogs.defaultRate}
                vendedores={catalogs.vendedores}
                sucursales={sucursales}
                availableYears={catalogs.availableYears}
                isAdmin={isAdmin}
                vista={vista}
                today={today}
                filters={{
                    ...activeFilters,
                    hastaDia: data.clampedHastaDia,
                }}
            />
        </SidebarAux>
    );
}
