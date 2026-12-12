'use server';

import { headers } from 'next/headers';

import { api } from '@/lib/auth';
import db from '@/server';
import {
    EGRESOS_PAGE_SIZE,
    getEgresosPaginated,
    normalizeEgresoAnioParam,
    normalizeEgresoFechaParam,
    normalizeEgresoMesParam,
} from '@/server/queries/egresos';
import type {
    EgresoEstadoFiltro,
    EgresoMotivoFiltro,
    EgresosFilters,
    EgresosPaginatedResponse,
} from '@/interfaces/egresos';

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

export interface GetEgresosPaginatedActionInput {
    page?: number;
    search?: string;
    fecha?: string;
    mes?: string;
    anio?: string;
    motivo?: string;
    estado?: string;
    sucursalId?: string;
}

export async function getEgresosPaginatedAction(
    input: GetEgresosPaginatedActionInput
): Promise<{
    ok: boolean;
    data?: EgresosPaginatedResponse;
    error?: string;
}> {
    try {
        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return {
                ok: false,
                error: 'No autorizado. Inicia sesión para consultar los egresos.',
            };
        }

        const role = session.user.role;
        if (role !== 'admin' && role !== 'saler') {
            return {
                ok: false,
                error: 'No tienes permisos para acceder a los egresos.',
            };
        }

        const requestedPage = Math.max(1, Number(input.page) || 1);
        const fecha = normalizeEgresoFechaParam(input.fecha);
        const mes = fecha ? '' : normalizeEgresoMesParam(input.mes);
        const anio = fecha ? '' : normalizeEgresoAnioParam(input.anio);
        const search = input.search?.trim() || '';

        const rawMotivo = input.motivo?.trim() as EgresoMotivoFiltro | undefined;
        const motivo: EgresoMotivoFiltro =
            rawMotivo && VALID_MOTIVOS.has(rawMotivo) ? rawMotivo : 'all';

        const rawEstado = input.estado?.trim() as EgresoEstadoFiltro | undefined;
        const estado: EgresoEstadoFiltro =
            rawEstado && VALID_ESTADOS.has(rawEstado) ? rawEstado : 'all';

        let sucursalId = input.sucursalId?.trim() || 'all';
        if (role === 'saler') {
            const asignacion = await db.query.usuarioSucursal.findFirst({
                where: { userId: session.user.id },
            });
            if (asignacion) {
                sucursalId = asignacion.sucursalId;
            }
        }

        const filters: EgresosFilters = {
            search,
            fecha,
            mes,
            anio,
            motivo,
            estado,
            sucursalId,
        };

        const data = await getEgresosPaginated(filters, requestedPage, EGRESOS_PAGE_SIZE);
        return { ok: true, data };
    } catch (error) {
        console.error('Error en getEgresosPaginatedAction:', error);
        return {
            ok: false,
            error: 'No se pudieron cargar los egresos solicitados.',
        };
    }
}
