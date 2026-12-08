'use server';

import { headers } from 'next/headers';

import { api } from '@/lib/auth';
import db from '@/server';
import {
    getIngresosDiariosMes,
    getLimaToday,
    normalizeIngresosMesParam,
} from '@/server/queries/ingresos';
import type { IngresosMensualesData } from '@/interfaces/ingresos';

export interface GetIngresosMensualesInput {
    mes?: string;
    sucursalId?: string;
}

export async function getIngresosMensualesAction(
    input: GetIngresosMensualesInput
): Promise<{
    ok: boolean;
    data?: IngresosMensualesData;
    error?: string;
}> {
    try {
        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return {
                ok: false,
                error: 'No autorizado. Inicia sesión para consultar los ingresos.',
            };
        }

        const role = session.user.role;
        if (role !== 'admin' && role !== 'saler') {
            return {
                ok: false,
                error: 'No tienes permisos para acceder a los ingresos.',
            };
        }

        const today = getLimaToday();
        const mes = normalizeIngresosMesParam(input.mes, today.isoMonth);

        let scopedSucursalId = input.sucursalId?.trim() || 'all';
        if (role === 'saler') {
            const asignacion = await db.query.usuarioSucursal.findFirst({
                where: { userId: session.user.id },
            });
            if (!asignacion) {
                return {
                    ok: false,
                    error: 'Tu cuenta aún no tiene una sucursal asignada.',
                };
            }
            scopedSucursalId = asignacion.sucursalId;
        }

        const data = await getIngresosDiariosMes(mes, scopedSucursalId);
        return { ok: true, data };
    } catch (error) {
        console.error('Error en getIngresosMensualesAction:', error);
        return {
            ok: false,
            error: 'No se pudieron cargar los ingresos del mes seleccionado.',
        };
    }
}
