'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { and, eq } from 'drizzle-orm';

import { api } from '@/lib/auth';
import { actionClient } from '@/lib/safe-action';
import db from '@/server';
import { caja } from '@/server/schema/caja';
import { egresos } from '@/server/schema/egreso';
import { nuevoEgresoSchema } from '@/types/egreso-schema';

const LIMA_OFFSET = '-05:00';

function round2(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

function buildFechaTimestamp(fechaIso: string): Date {
    const now = new Date();
    const todayLima = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'America/Lima',
    }).format(now);

    // Si es hoy, preserva la hora actual real; si es otra fecha, usa mediodía Lima para evitar desfaces de zona horaria
    if (fechaIso === todayLima) {
        return now;
    }

    const parsed = new Date(`${fechaIso}T12:00:00.000${LIMA_OFFSET}`);
    return Number.isNaN(parsed.getTime()) ? now : parsed;
}

export const createEgresoAction = actionClient
    .inputSchema(nuevoEgresoSchema)
    .action(async ({ parsedInput }) => {
        try {
            const session = await api.getSession({ headers: await headers() });
            if (!session?.user) {
                return {
                    ok: false as const,
                    code: 'UNAUTHORIZED' as const,
                    msg: 'No autorizado para registrar egresos.',
                };
            }

            const role = session.user.role;
            if (role !== 'admin' && role !== 'saler') {
                return {
                    ok: false as const,
                    code: 'FORBIDDEN' as const,
                    msg: 'Tu usuario no tiene permisos para registrar egresos.',
                };
            }

            const {
                motivo,
                tipoDocumento,
                serie,
                numero,
                fecha,
                descripcion,
                monto,
                cajaId,
            } = parsedInput;

            // Validar que la caja seleccionada exista y esté abierta
            const [cajaTarget] = await db
                .select({
                    id: caja.id,
                    sucursalId: caja.sucursalId,
                    estado: caja.estado,
                })
                .from(caja)
                .where(and(eq(caja.id, cajaId), eq(caja.estado, 'abierto')))
                .limit(1);

            if (!cajaTarget) {
                return {
                    ok: false as const,
                    code: 'NO_OPEN_CAJA' as const,
                    msg: 'La caja seleccionada no se encuentra abierta. Abre una caja antes de registrar egresos.',
                };
            }

            // Si es vendedor con sucursal asignada, validar correspondencia de sucursal
            if (role === 'saler') {
                const asignacion = await db.query.usuarioSucursal.findFirst({
                    where: { userId: session.user.id },
                });
                if (asignacion && asignacion.sucursalId !== cajaTarget.sucursalId) {
                    return {
                        ok: false as const,
                        code: 'FORBIDDEN_BRANCH' as const,
                        msg: 'Solo puedes registrar egresos en la caja de tu sucursal asignada.',
                    };
                }
            }

            const sinComprobante = tipoDocumento === 'sin comprobante';
            const cleanSerie = !sinComprobante && serie?.trim() ? serie.trim().toUpperCase() : null;
            const cleanNumero = !sinComprobante && numero?.trim() ? numero.trim() : null;

            const [nuevo] = await db
                .insert(egresos)
                .values({
                    tipoDocumento,
                    motivo,
                    serie: cleanSerie,
                    numero: cleanNumero,
                    fecha: buildFechaTimestamp(fecha),
                    descripcion: descripcion.trim(),
                    monto: round2(monto),
                    estado: 'activo',
                    cajaId: cajaTarget.id,
                    createdByUserId: session.user.id,
                })
                .returning({
                    id: egresos.id,
                    monto: egresos.monto,
                });

            revalidatePath('/dashboard/egresos');
            revalidatePath('/dashboard/caja');

            return {
                ok: true as const,
                msg: 'Egreso registrado correctamente.',
                data: {
                    id: nuevo.id,
                    monto: nuevo.monto,
                },
            };
        } catch (error) {
            console.error('Error en createEgresoAction:', error);
            return {
                ok: false as const,
                code: 'SERVER_ERROR' as const,
                msg: 'Ocurrió un error al registrar el egreso. Intenta nuevamente.',
            };
        }
    });
