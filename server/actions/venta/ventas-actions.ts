'use server';

import { headers } from 'next/headers';

import { api } from '@/lib/auth';
import {
    getVentaDetalleById,
    getVentasPaginated,
    normalizeAnioParam,
    normalizeFechaParam,
    normalizeMesParam,
    VENTAS_PAGE_SIZE,
} from '@/server/queries/ventas';
import type {
    VentaDetalleData,
    VentasFilters,
    VentasPaginatedResponse,
} from '@/interfaces/ventas';

export interface GetVentasPaginatedActionInput {
    page?: number;
    fecha?: string;
    mes?: string;
    anio?: string;
    usuarioId?: string;
    search?: string;
}

export async function getVentasPaginatedAction(
    input: GetVentasPaginatedActionInput
): Promise<{
    ok: boolean;
    data?: VentasPaginatedResponse;
    error?: string;
}> {
    try {
        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return { ok: false, error: 'No autorizado. Inicia sesión para consultar las ventas.' };
        }

        const role = session.user.role;
        if (role !== 'admin' && role !== 'saler') {
            return { ok: false, error: 'No tienes permisos para acceder a las ventas.' };
        }

        const requestedPage = Math.max(1, Number(input.page) || 1);
        const fecha = normalizeFechaParam(input.fecha);
        const mes = fecha ? '' : normalizeMesParam(input.mes);
        const anio = fecha ? '' : normalizeAnioParam(input.anio);
        const search = input.search?.trim() || '';
        const usuarioId = role === 'admin' ? input.usuarioId?.trim() || 'all' : session.user.id;

        const filters: VentasFilters = {
            fecha,
            mes,
            anio,
            usuarioId,
            search,
        };

        const data = await getVentasPaginated(filters, requestedPage, VENTAS_PAGE_SIZE);
        return { ok: true, data };
    } catch (error) {
        console.error('Error en getVentasPaginatedAction:', error);
        return { ok: false, error: 'No se pudieron cargar las ventas solicitadas.' };
    }
}

export async function getVentaDetalleAction(ventaId: string): Promise<{
    ok: boolean;
    data?: VentaDetalleData;
    error?: string;
}> {
    try {
        const cleanId = ventaId?.trim();
        if (!cleanId) {
            return { ok: false, error: 'Identificador de venta inválido.' };
        }

        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return { ok: false, error: 'No autorizado. Inicia sesión para ver el detalle.' };
        }

        const role = session.user.role;
        if (role !== 'admin' && role !== 'saler') {
            return { ok: false, error: 'No tienes permisos para acceder a este registro.' };
        }

        const scopedUserId = role === 'saler' ? session.user.id : null;
        const detalle = await getVentaDetalleById(cleanId, scopedUserId);

        if (!detalle) {
            return { ok: false, error: 'No se encontró la venta solicitada.' };
        }

        return { ok: true, data: detalle };
    } catch (error) {
        console.error('Error en getVentaDetalleAction:', error);
        return { ok: false, error: 'No se pudo cargar el detalle de la venta.' };
    }
}
