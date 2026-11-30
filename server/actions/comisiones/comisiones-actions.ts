'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { eq } from 'drizzle-orm';
import z from 'zod';

import { api } from '@/lib/auth';
import { actionClient } from '@/lib/safe-action';
import db from '@/server';
import { comision } from '@/server/schema/comision';
import {
    getComisionesForCsvExport,
    getComisionesRateConfig,
    getComisionesVentasSlice,
    getLimaToday,
} from '@/server/queries/comisiones';
import type { ComisionVentaRow, ComisionesFilters } from '@/interfaces/comisiones';

const upsertComisionVendedorSchema = z.object({
    vendedorId: z.string().min(1, 'Debes seleccionar un vendedor.'),
    porcentaje: z
        .number()
        .min(0, 'El porcentaje debe ser mayor o igual a 0%.')
        .max(100, 'El porcentaje no puede superar 100%.')
        .nullable(), // null = volver a usar la tasa general del sistema
});

export const upsertComisionVendedorAction = actionClient
    .inputSchema(upsertComisionVendedorSchema)
    .action(async ({ parsedInput: { vendedorId, porcentaje } }) => {
        try {
            const session = await api.getSession({ headers: await headers() });
            if (!session?.user || session.user.role !== 'admin') {
                return {
                    ok: false as const,
                    msg: 'Solo los administradores pueden configurar comisiones por vendedor.',
                };
            }

            if (porcentaje === null) {
                await db.delete(comision).where(eq(comision.vendedorId, vendedorId));
                revalidatePath('/dashboard/comisiones');
                return {
                    ok: true as const,
                    msg: 'El vendedor ahora usa la tasa de comisión general del sistema.',
                };
            }

            const rateDecimal = Number((porcentaje / 100).toFixed(6));

            const existing = await db
                .select({ id: comision.id })
                .from(comision)
                .where(eq(comision.vendedorId, vendedorId))
                .limit(1);

            if (existing[0]) {
                await db
                    .update(comision)
                    .set({ porcentaje: rateDecimal })
                    .where(eq(comision.vendedorId, vendedorId));
            } else {
                await db.insert(comision).values({
                    vendedorId,
                    porcentaje: rateDecimal,
                });
            }

            revalidatePath('/dashboard/comisiones');
            return {
                ok: true as const,
                msg: `Comisión personalizada actualizada a ${porcentaje.toFixed(2)}%.`,
            };
        } catch (error) {
            console.error('Error en upsertComisionVendedorAction:', error);
            return {
                ok: false as const,
                msg: 'No se pudo actualizar la comisión del vendedor.',
            };
        }
    });

/**
 * Carga bajo demanda un lote específico (ej. 20 ventas) del mes activo sin recalcular
 * catálogos ni totales globales del periodo.
 */
export async function loadComisionesVentasBatchAction(input: {
    filters: ComisionesFilters;
    offset: number;
    limit?: number;
}): Promise<{
    ok: boolean;
    rows?: ComisionVentaRow[];
    error?: string;
}> {
    try {
        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return { ok: false, error: 'No autorizado. Inicia sesión nuevamente.' };
        }

        const isAdmin = session.user.role === 'admin';
        const today = getLimaToday();
        const mesValid = /^\d{4}-(0[1-9]|1[0-2])$/.test(input.filters.mes)
            ? input.filters.mes
            : today.isoMonth;

        const scopedFilters: ComisionesFilters = {
            mes: mesValid,
            hastaDia: input.filters.hastaDia,
            vendedorId: isAdmin ? input.filters.vendedorId || 'all' : session.user.id,
            sucursalId: isAdmin ? input.filters.sucursalId || 'all' : 'all',
            search: input.filters.search ?? '',
        };

        const rateConfig = await getComisionesRateConfig();
        const rows = await getComisionesVentasSlice(
            scopedFilters,
            Math.max(0, Math.floor(input.offset) || 0),
            Math.max(1, Math.min(50, Math.floor(input.limit ?? 20) || 20)),
            rateConfig
        );

        return { ok: true, rows };
    } catch (error) {
        console.error('Error en loadComisionesVentasBatchAction:', error);
        return { ok: false, error: 'No se pudieron cargar más ventas del servidor.' };
    }
}

function escapeCsvCell(value: string | number | null | undefined): string {
    const str = value === null || value === undefined ? '' : String(value);
    return `"${str.replace(/"/g, '""')}"`;
}

export async function exportarComisionesCSVAction(filters: Partial<ComisionesFilters>) {
    try {
        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return { success: false, error: 'No autorizado. Por favor inicia sesión.' };
        }

        const today = getLimaToday();
        const isAdmin = session.user.role === 'admin';

        const effectiveFilters: ComisionesFilters = {
            mes: filters.mes?.trim() || today.isoMonth,
            hastaDia: filters.hastaDia || today.day,
            vendedorId: isAdmin ? filters.vendedorId || 'all' : session.user.id,
            sucursalId: isAdmin ? filters.sucursalId || 'all' : 'all',
            search: filters.search ?? '',
        };

        const rateConfig = await getComisionesRateConfig();
        const rows = await getComisionesForCsvExport(effectiveFilters, rateConfig);

        if (rows.length === 0) {
            return {
                success: false,
                error: 'No hay ventas registradas para el periodo y vendedor seleccionados.',
            };
        }

        const headersRow = [
            'Fecha',
            'Hora',
            'N° Recibo',
            'Tipo Recibo',
            'Vendedor',
            'Sucursal',
            'Cliente',
            'Método de Pago',
            'Estado',
            'Total Venta (S/)',
            'Porcentaje Comisión (%)',
            'Origen Tasa',
            'Comisión a Pagar (S/)',
        ];

        let totalVendido = 0;
        let totalComision = 0;

        const csvRows = rows.map((row) => {
            if (!row.anulado) {
                totalVendido += row.totalVenta;
                totalComision += row.montoComision;
            }
            const estadoLabel = row.anulado
                ? 'Anulada'
                : row.saldoPendiente > 0.009 || !row.pagado
                  ? 'Con saldo pendiente'
                  : 'Pagada';

            return [
                escapeCsvCell(row.fechaFormateada),
                escapeCsvCell(row.horaFormateada),
                escapeCsvCell(row.numeroRecibo),
                escapeCsvCell(row.tipoReciboNombre),
                escapeCsvCell(row.vendedorNombre),
                escapeCsvCell(row.sucursalNombre),
                escapeCsvCell(row.clienteNombre),
                escapeCsvCell(row.metodoPagoNombre),
                escapeCsvCell(estadoLabel),
                row.totalVenta.toFixed(2),
                (row.porcentajeComision * 100).toFixed(2),
                escapeCsvCell(row.origenComision === 'personalizada' ? 'Personalizada' : 'General'),
                row.montoComision.toFixed(2),
            ].join(',');
        });

        // Fila resumen final de liquidación
        const summaryRow = [
            escapeCsvCell('TOTAL LIQUIDACIÓN'),
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            totalVendido.toFixed(2),
            '',
            '',
            totalComision.toFixed(2),
        ].join(',');

        const csvContent = '\uFEFF' + [headersRow.join(','), ...csvRows, summaryRow].join('\n');

        return {
            success: true,
            csvContent,
            count: rows.length,
            totalComision: Number(totalComision.toFixed(2)),
        };
    } catch (error) {
        console.error('Error al exportar comisiones CSV:', error);
        return { success: false, error: 'Error inesperado al generar el archivo CSV.' };
    }
}
