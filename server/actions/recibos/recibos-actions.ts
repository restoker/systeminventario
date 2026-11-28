'use server';

import { headers } from 'next/headers';

import { api } from '@/lib/auth';
import db from '@/server';
import {
    getReciboDetalleByVentaId,
    getRecibosForCsvExport,
} from '@/server/queries/recibos';
import type { ReciboDetalleData, RecibosFilters } from '@/interfaces/recibos';

function escapeCsvCell(value: string | number | null | undefined): string {
    const str = value === null || value === undefined ? '' : String(value);
    return `"${str.replace(/"/g, '""')}"`;
}

export async function getReciboDetalleAction(ventaId: string): Promise<{
    ok: boolean;
    data?: ReciboDetalleData;
    error?: string;
}> {
    try {
        const cleanId = ventaId?.trim();
        if (!cleanId) {
            return { ok: false, error: 'Identificador de recibo inválido.' };
        }

        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return { ok: false, error: 'No autorizado. Inicia sesión para ver este recibo.' };
        }

        let scopedSucursalId: string | null = null;
        if (session.user.role === 'saler') {
            const usuarioSucursal = await db.query.usuarioSucursal.findFirst({
                where: { userId: session.user.id },
            });
            if (!usuarioSucursal) {
                return { ok: false, error: 'Tu usuario no tiene una sucursal asignada.' };
            }
            scopedSucursalId = usuarioSucursal.sucursalId;
        }

        const detalle = await getReciboDetalleByVentaId(cleanId, scopedSucursalId);
        if (!detalle) {
            return { ok: false, error: 'No se encontró el recibo solicitado.' };
        }

        return { ok: true, data: detalle };
    } catch (error) {
        console.error('Error en getReciboDetalleAction:', error);
        return { ok: false, error: 'No se pudo cargar el detalle del recibo.' };
    }
}

export async function exportarRecibosCSVAction(filters: Partial<RecibosFilters>) {
    try {
        const session = await api.getSession({ headers: await headers() });
        if (!session?.user) {
            return { success: false, error: 'No autorizado. Por favor inicia sesión.' };
        }

        let scopedSucursalId = filters.sucursalId || 'all';
        if (session.user.role === 'saler') {
            const usuarioSucursal = await db.query.usuarioSucursal.findFirst({
                where: { userId: session.user.id },
            });
            if (!usuarioSucursal) {
                return { success: false, error: 'Usuario vendedor sin sucursal asignada.' };
            }
            scopedSucursalId = usuarioSucursal.sucursalId;
        }

        const rows = await getRecibosForCsvExport({
            search: filters.search ?? '',
            mes: filters.mes ?? '',
            dia: filters.dia ?? '',
            tipoRecibo: filters.tipoRecibo ?? 'all',
            metodoPagoId: filters.metodoPagoId ?? 'all',
            estado: filters.estado ?? 'all',
            sucursalId: scopedSucursalId,
            sortBy: filters.sortBy ?? 'recientes',
        });

        if (rows.length === 0) {
            return {
                success: false,
                error: 'No se encontraron recibos con los filtros aplicados.',
            };
        }

        const headersRow = [
            'N° Recibo',
            'Tipo de Recibo',
            'Fecha',
            'Hora',
            'Cliente',
            'Tipo Doc.',
            'N° Documento',
            'Sucursal',
            'Vendedor',
            'Método de Pago',
            'Estado',
            'Subtotal (S/)',
            'Descuento (S/)',
            'Recargo (S/)',
            'Total (S/)',
            'Saldo Pendiente (S/)',
        ];

        const csvRows = rows.map((row) => {
            const estadoLabel =
                row.comprobanteEstado === false
                    ? 'Anulado'
                    : row.saldoPendiente > 0.009 || !row.pagado
                      ? 'Pendiente'
                      : 'Emitido';

            return [
                escapeCsvCell(row.numeroRecibo),
                escapeCsvCell(row.tipoReciboNombre),
                escapeCsvCell(row.fechaFormateada),
                escapeCsvCell(row.horaFormateada),
                escapeCsvCell(row.clienteNombre),
                escapeCsvCell(row.tipoDocumentoNombre || '-'),
                escapeCsvCell(row.numeroDocumento || 'Sin documento'),
                escapeCsvCell(row.sucursalNombre),
                escapeCsvCell(row.vendedorNombre),
                escapeCsvCell(row.metodoPagoNombre),
                escapeCsvCell(estadoLabel),
                row.subTotal.toFixed(2),
                row.descuento.toFixed(2),
                row.recargo.toFixed(2),
                row.total.toFixed(2),
                row.saldoPendiente.toFixed(2),
            ].join(',');
        });

        const csvContent = '\uFEFF' + [headersRow.join(','), ...csvRows].join('\n');

        return {
            success: true,
            csvContent,
            count: rows.length,
        };
    } catch (error) {
        console.error('Error al exportar recibos CSV:', error);
        return { success: false, error: 'Error inesperado al generar el archivo CSV.' };
    }
}
