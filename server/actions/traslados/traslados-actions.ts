'use server';

import { headers } from 'next/headers';

import { api } from '@/lib/auth';
import db from '@/server';
import {
    getTrasladoDetalleById,
    getTrasladosList,
    normalizeTrasladoAnioParam,
    normalizeTrasladoDiaParam,
    normalizeTrasladoFechaParam,
    normalizeTrasladoMesParam,
    TRASLADOS_PAGE_SIZE,
} from '@/server/queries/traslados';
import type {
    TrasladoDetalleData,
    TrasladoEstadoFiltro,
    TrasladosFilters,
    TrasladosListResponse,
} from '@/interfaces/traslados';

const VALID_ESTADOS = new Set<TrasladoEstadoFiltro>([
    'all',
    'pendiente',
    'recibido',
    'recibido_parcial',
    'cancelado',
]);

export interface GetTrasladosActionInput {
    page?: number;
    fecha?: string;
    dia?: string;
    mes?: string;
    anio?: string;
    estado?: string;
    search?: string;
}

export async function getTrasladosAction(
    input: GetTrasladosActionInput
): Promise<{
    ok: boolean;
    data?: TrasladosListResponse;
    error?: string;
}> {
    try {
        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return {
                ok: false,
                error: 'No autorizado. Inicia sesión para consultar los traslados.',
            };
        }

        const role = session.user.role;
        if (role !== 'admin' && role !== 'saler') {
            return {
                ok: false,
                error: 'No tienes permisos para acceder a los traslados.',
            };
        }

        let scopedSucursalId: string | null = null;
        if (role === 'saler') {
            const asignacion = await db.query.usuarioSucursal.findFirst({
                where: { userId: session.user.id },
            });
            if (asignacion) {
                scopedSucursalId = asignacion.sucursalId;
            }
        }

        const requestedPage = Math.max(1, Number(input.page) || 1);
        const fecha = normalizeTrasladoFechaParam(input.fecha);
        const dia = fecha ? '' : normalizeTrasladoDiaParam(input.dia);
        const mes = fecha ? '' : normalizeTrasladoMesParam(input.mes);
        const anio = fecha ? '' : normalizeTrasladoAnioParam(input.anio);
        const search = input.search?.trim() || '';

        const rawEstado = input.estado?.trim() as TrasladoEstadoFiltro | undefined;
        const estado: TrasladoEstadoFiltro =
            rawEstado && VALID_ESTADOS.has(rawEstado) ? rawEstado : 'all';

        const filters: TrasladosFilters = {
            fecha,
            dia,
            mes,
            anio,
            estado,
            search,
        };

        const data = await getTrasladosList(
            filters,
            requestedPage,
            scopedSucursalId,
            TRASLADOS_PAGE_SIZE
        );

        return { ok: true, data };
    } catch (error) {
        console.error('Error en getTrasladosAction:', error);
        return {
            ok: false,
            error: 'No se pudieron cargar los traslados solicitados.',
        };
    }
}

export async function getTrasladoDetalleAction(trasladoId: string): Promise<{
    ok: boolean;
    data?: TrasladoDetalleData;
    error?: string;
}> {
    try {
        const cleanId = trasladoId?.trim();
        if (!cleanId) {
            return { ok: false, error: 'Identificador de traslado inválido.' };
        }

        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return {
                ok: false,
                error: 'No autorizado. Inicia sesión para ver este traslado.',
            };
        }

        const role = session.user.role;
        if (role !== 'admin' && role !== 'saler') {
            return {
                ok: false,
                error: 'No tienes permisos para ver este traslado.',
            };
        }

        let scopedSucursalId: string | null = null;
        if (role === 'saler') {
            const asignacion = await db.query.usuarioSucursal.findFirst({
                where: { userId: session.user.id },
            });
            if (asignacion) {
                scopedSucursalId = asignacion.sucursalId;
            }
        }

        const detalle = await getTrasladoDetalleById(cleanId, scopedSucursalId);
        if (!detalle) {
            return { ok: false, error: 'No se encontró el traslado solicitado.' };
        }

        return { ok: true, data: detalle };
    } catch (error) {
        console.error('Error en getTrasladoDetalleAction:', error);
        return {
            ok: false,
            error: 'No se pudo cargar el detalle del traslado.',
        };
    }
}
