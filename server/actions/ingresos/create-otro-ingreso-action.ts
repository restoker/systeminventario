'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { and, desc, eq } from 'drizzle-orm';

import { api } from '@/lib/auth';
import { actionClient } from '@/lib/safe-action';
import db from '@/server';
import { caja } from '@/server/schema/caja';
import { ingresos } from '@/server/schema/ingreso';
import { tipoPago } from '@/server/schema/tipo-pago';
import { nuevoOtroIngresoSchema } from '@/types/otro-ingreso-schema';

function round2(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

export const createOtroIngresoAction = actionClient
    .inputSchema(nuevoOtroIngresoSchema)
    .action(async ({ parsedInput }) => {
        try {
            const session = await api.getSession({ headers: await headers() });
            if (!session?.user) {
                return {
                    ok: false as const,
                    code: 'UNAUTHORIZED' as const,
                    msg: 'No autorizado para registrar ingresos.',
                };
            }

            const isAdmin = session.user.role === 'admin';
            const isSaler = session.user.role === 'saler';

            if (!isAdmin && !isSaler) {
                return {
                    ok: false as const,
                    code: 'FORBIDDEN' as const,
                    msg: 'Tu usuario no tiene permisos para registrar otros ingresos.',
                };
            }

            const { descripcion, monto, tipoPagoId, sucursalId: requestedSucursalId } = parsedInput;

            // 1. Validar que el tipo de pago exista y esté activo en la base de datos
            const [tipoPagoTarget] = await db
                .select({
                    id: tipoPago.id,
                    nombre: tipoPago.nombre,
                    estado: tipoPago.estado,
                })
                .from(tipoPago)
                .where(eq(tipoPago.id, tipoPagoId))
                .limit(1);

            if (!tipoPagoTarget || tipoPagoTarget.estado === false) {
                return {
                    ok: false as const,
                    code: 'INVALID_PAYMENT_TYPE' as const,
                    msg: 'El tipo de pago seleccionado no existe o se encuentra inactivo.',
                };
            }

            // 2. Determinar alcance de sucursal según rol
            let scopedSucursalId: string | null =
                requestedSucursalId && requestedSucursalId !== 'all' ? requestedSucursalId : null;

            if (!isAdmin) {
                const asignacion = await db.query.usuarioSucursal.findFirst({
                    where: { userId: session.user.id },
                });

                if (!asignacion) {
                    return {
                        ok: false as const,
                        code: 'NO_BRANCH' as const,
                        msg: 'Tu cuenta no tiene una sucursal asignada para registrar ingresos.',
                    };
                }

                scopedSucursalId = asignacion.sucursalId;
            }

            // 3. Resolver la caja abierta activa (priorizando la del usuario y la sucursal en contexto)
            const [cajaDelUsuario] = await db
                .select({ id: caja.id, sucursalId: caja.sucursalId })
                .from(caja)
                .where(
                    scopedSucursalId
                        ? and(
                              eq(caja.estado, 'abierto'),
                              eq(caja.userId, session.user.id),
                              eq(caja.sucursalId, scopedSucursalId)
                          )
                        : and(eq(caja.estado, 'abierto'), eq(caja.userId, session.user.id))
                )
                .orderBy(desc(caja.fechaApertura), desc(caja.createdAt))
                .limit(1);

            let cajaAbierta = cajaDelUsuario;

            if (!cajaAbierta) {
                const [cajaSede] = await db
                    .select({ id: caja.id, sucursalId: caja.sucursalId })
                    .from(caja)
                    .where(
                        scopedSucursalId
                            ? and(eq(caja.estado, 'abierto'), eq(caja.sucursalId, scopedSucursalId))
                            : eq(caja.estado, 'abierto')
                    )
                    .orderBy(desc(caja.fechaApertura), desc(caja.createdAt))
                    .limit(1);

                cajaAbierta = cajaSede;
            }

            if (!cajaAbierta) {
                return {
                    ok: false as const,
                    code: 'NO_OPEN_CAJA' as const,
                    msg: 'No hay una caja abierta disponible para asociar este ingreso. Abre una caja antes de registrar otros ingresos.',
                };
            }

            // 4. Registrar el ingreso marcado estrictamente con `otros = true` y fecha del servidor
            const [nuevoIngreso] = await db
                .insert(ingresos)
                .values({
                    monto: round2(monto),
                    descripcion: descripcion.trim(),
                    estado: 'activo',
                    otros: true,
                    isfromAdelanto: false,
                    cajaId: cajaAbierta.id,
                    createdByUserId: session.user.id,
                    tipoPagoId: tipoPagoTarget.id,
                    comprobanteId: null,
                })
                .returning({
                    id: ingresos.id,
                    monto: ingresos.monto,
                    createdAt: ingresos.createdAt,
                });

            revalidatePath('/dashboard/otros-ingresos');
            revalidatePath('/dashboard/ingresos');
            revalidatePath('/dashboard/caja');

            return {
                ok: true as const,
                msg: 'Otro ingreso registrado correctamente.',
                data: {
                    id: nuevoIngreso.id,
                    monto: nuevoIngreso.monto,
                },
            };
        } catch (error) {
            console.error('Error en createOtroIngresoAction:', error);
            return {
                ok: false as const,
                code: 'SERVER_ERROR' as const,
                msg: 'Ocurrió un error al registrar el ingreso. Intenta nuevamente.',
            };
        }
    });
