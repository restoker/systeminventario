'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { and, eq } from 'drizzle-orm';

import { api } from '@/lib/auth';
import { actionClient } from '@/lib/safe-action';
import db from '@/server';
import { caja } from '@/server/schema/caja';
import { getCajaAbiertaResumen } from '@/server/queries/caja';
import { cerrarCajaSchema } from '@/types/cerrar-caja-schema';

function round2(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

export const cerrarCajaAction = actionClient
    .inputSchema(cerrarCajaSchema)
    .action(async ({ parsedInput }) => {
        const { cajaId, montoCierre } = parsedInput;

        try {
            const session = await api.getSession({ headers: await headers() });
            if (!session?.user) {
                return { ok: false as const, msg: 'No tienes permiso para realizar esta acción.' };
            }

            const role = session.user.role;
            if (role !== 'admin' && role !== 'saler') {
                return { ok: false as const, msg: 'No tienes permiso para cerrar la caja.' };
            }

            const cajaExistente = await db.query.caja.findFirst({
                where: {
                    AND: [{ id: cajaId }, { estado: 'abierto' }],
                },
            });

            if (!cajaExistente) {
                return {
                    ok: false as const,
                    msg: 'La caja no existe o ya fue cerrada anteriormente.',
                };
            }

            const resumenActual = await getCajaAbiertaResumen(
                cajaExistente.id,
                cajaExistente.montoApertura
            );

            const montoFinal =
                montoCierre !== undefined && Number.isFinite(montoCierre)
                    ? round2(montoCierre)
                    : resumenActual.saldoNetoCaja;

            const fechaCierre = new Date();

            const [updated] = await db
                .update(caja)
                .set({
                    estado: 'cerrado',
                    fechaCierre,
                    montoCierre: montoFinal,
                    updatedAt: fechaCierre,
                })
                .where(and(eq(caja.id, cajaExistente.id), eq(caja.estado, 'abierto')))
                .returning({ id: caja.id, montoCierre: caja.montoCierre });

            if (!updated) {
                return {
                    ok: false as const,
                    msg: 'La caja ya fue cerrada por otro usuario.',
                };
            }

            revalidatePath('/dashboard/caja');
            revalidatePath('/dashboard/pos');
            revalidatePath('/dashboard/inventario/reabastecer');
            revalidatePath('/dashboard/inventario');
            revalidatePath('/dashboard/devoluciones');
            revalidatePath('/dashboard/proveedores/transacciones');
            revalidatePath('/dashboard/otros-ingresos');

            return {
                ok: true as const,
                msg: 'Caja cerrada exitosamente.',
                montoCierre: updated.montoCierre ?? montoFinal,
            };
        } catch (error) {
            console.error('Error en cerrarCajaAction:', error);
            return {
                ok: false as const,
                msg: 'Error en el servidor al intentar cerrar la caja.',
            };
        }
    });
