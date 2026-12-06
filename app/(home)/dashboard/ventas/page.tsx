import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';

import { api } from '@/lib/auth';
import SidebarAux, { type UserRole } from '@/app/(home)/_ui/Sidebar';
import {
    getVentasCatalogs,
    getVentasPaginated,
    normalizeAnioParam,
    normalizeFechaParam,
    normalizeMesParam,
    VENTAS_PAGE_SIZE,
} from '@/server/queries/ventas';
import type { VentasFilters } from '@/interfaces/ventas';
import TablaVentas from './_ui/TablaVentas';

export const dynamic = 'force-dynamic';

interface PageProps {
    searchParams: Promise<{
        page?: string;
        fecha?: string;
        mes?: string;
        anio?: string;
        usuarioId?: string;
        search?: string;
    }>;
}

export default async function VentasPage({ searchParams }: PageProps) {
    const session = await api.getSession({ headers: await headers() });
    if (!session?.user) {
        return redirect('/login');
    }

    const user = session.user;
    if (user.role !== 'admin' && user.role !== 'saler') {
        return notFound();
    }

    const role: UserRole = user.role;
    const isAdmin = role === 'admin';
    const params = await searchParams;

    const requestedPage = Math.max(1, parseInt(params.page || '1', 10) || 1);
    const fecha = normalizeFechaParam(params.fecha);
    const mes = fecha ? '' : normalizeMesParam(params.mes);
    const anio = fecha ? '' : normalizeAnioParam(params.anio);
    const search = params.search?.trim() || '';
    const usuarioId = isAdmin ? params.usuarioId?.trim() || 'all' : user.id;

    const activeFilters: VentasFilters = {
        fecha,
        mes,
        anio,
        usuarioId,
        search,
    };

    const [catalogs, initialData] = await Promise.all([
        getVentasCatalogs(),
        getVentasPaginated(activeFilters, requestedPage, VENTAS_PAGE_SIZE),
    ]);

    return (
        <SidebarAux role={role}>
            <TablaVentas
                initialData={initialData}
                initialFilters={activeFilters}
                usuarios={isAdmin ? catalogs.usuarios : []}
                availableYears={catalogs.availableYears}
                isAdmin={isAdmin}
                currentUserName={user.name?.trim() || 'Mi cuenta'}
            />
        </SidebarAux>
    );
}
