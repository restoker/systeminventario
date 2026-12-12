import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { Store } from 'lucide-react';

import { api } from '@/lib/auth';
import db from '@/server';
import {
    getTrasladosAvailableYears,
    getTrasladosList,
    normalizeTrasladoAnioParam,
    normalizeTrasladoDiaParam,
    normalizeTrasladoFechaParam,
    normalizeTrasladoMesParam,
    TRASLADOS_PAGE_SIZE,
} from '@/server/queries/traslados';
import SidebarAux, { type UserRole } from '@/app/(home)/_ui/Sidebar';
import type {
    TrasladoEstadoFiltro,
    TrasladosFilters,
} from '@/interfaces/traslados';
import HistorialTraslados from './_ui/HistorialTraslados';

export const dynamic = 'force-dynamic';

const VALID_ESTADOS = new Set<TrasladoEstadoFiltro>([
    'all',
    'pendiente',
    'recibido',
    'recibido_parcial',
    'cancelado',
]);

interface PageProps {
    searchParams: Promise<{
        page?: string;
        fecha?: string;
        dia?: string;
        mes?: string;
        anio?: string;
        estado?: string;
        search?: string;
    }>;
}

export default async function TrasladosPage({ searchParams }: PageProps) {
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

    let scopedSucursalId: string | null = null;
    let scopedSucursalNombre: string | null = null;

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
                            administrador que te asigne una sede para consultar los traslados.
                        </p>
                    </div>
                </SidebarAux>
            );
        }

        scopedSucursalId = usuarioSucursal.sucursalId;
        scopedSucursalNombre = usuarioSucursal.sucursal.nombre;
    }

    const requestedPage = Math.max(1, parseInt(params.page || '1', 10) || 1);
    const fecha = normalizeTrasladoFechaParam(params.fecha);
    const dia = fecha ? '' : normalizeTrasladoDiaParam(params.dia);
    const mes = fecha ? '' : normalizeTrasladoMesParam(params.mes);
    const anio = fecha ? '' : normalizeTrasladoAnioParam(params.anio);
    const search = params.search?.trim() || '';

    const rawEstado = params.estado?.trim() as TrasladoEstadoFiltro | undefined;
    const estado: TrasladoEstadoFiltro =
        rawEstado && VALID_ESTADOS.has(rawEstado) ? rawEstado : 'all';

    const activeFilters: TrasladosFilters = {
        fecha,
        dia,
        mes,
        anio,
        estado,
        search,
    };

    const [availableYears, initialData] = await Promise.all([
        getTrasladosAvailableYears(),
        getTrasladosList(
            activeFilters,
            requestedPage,
            scopedSucursalId,
            TRASLADOS_PAGE_SIZE
        ),
    ]);

    return (
        <SidebarAux role={role}>
            <HistorialTraslados
                initialData={initialData}
                initialFilters={activeFilters}
                availableYears={availableYears}
                scopedSucursalNombre={scopedSucursalNombre}
            />
        </SidebarAux>
    );
}
