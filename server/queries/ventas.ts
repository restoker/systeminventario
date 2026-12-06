import {
    and,
    asc,
    count,
    desc,
    eq,
    gte,
    ilike,
    inArray,
    lte,
    or,
    sql,
    type SQL,
} from 'drizzle-orm';

import db from '@/server';
import { users } from '@/server/schema/auth-schema';
import { comprobante } from '@/server/schema/comprobante';
import { productoVenta } from '@/server/schema/producto-venta';
import { products } from '@/server/schema/products';
import { sucursal } from '@/server/schema/sucursal';
import { tipoComprobante } from '@/server/schema/tipo-comprobante';
import { tipoDocumento } from '@/server/schema/tipo-documento';
import { tipoPago } from '@/server/schema/tipo-pago';
import { unidades } from '@/server/schema/unidad';
import { venta } from '@/server/schema/venta';
import type {
    VentaDetalleData,
    VentaRow,
    VentasFilters,
    VentasMetrics,
    VentasPaginatedResponse,
    VentaUsuarioOption,
} from '@/interfaces/ventas';

export const VENTAS_PAGE_SIZE = 15;

const TIME_ZONE = 'America/Lima';
const LIMA_OFFSET = '-05:00';

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: TIME_ZONE,
});

const timeFormatter = new Intl.DateTimeFormat('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: TIME_ZONE,
});

const PLACEHOLDER_DOCS = new Set([
    '0',
    '00000000',
    '00000000000',
    '-',
    '--',
    's/d',
    'sd',
    'n/a',
    'na',
    'sin documento',
]);

function round2(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

function cleanDocumento(value: string | null | undefined): string | null {
    if (!value) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (PLACEHOLDER_DOCS.has(trimmed.toLowerCase())) return null;
    return trimmed;
}

export function normalizeFechaParam(value: string | undefined | null): string {
    const trimmed = value?.trim() || '';
    return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(trimmed) ? trimmed : '';
}

export function normalizeMesParam(value: string | undefined | null): string {
    const trimmed = value?.trim() || '';
    if (/^(0[1-9]|1[0-2])$/.test(trimmed)) return trimmed;
    if (/^[1-9]$/.test(trimmed)) return `0${trimmed}`;
    return '';
}

export function normalizeAnioParam(value: string | undefined | null): string {
    const trimmed = value?.trim() || '';
    if (!/^\d{4}$/.test(trimmed)) return '';
    const num = Number(trimmed);
    return num >= 2000 && num <= 2100 ? trimmed : '';
}

function parseDayRange(fecha: string): { start: Date; end: Date } | null {
    const match = fecha.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
        return null;
    }

    const start = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00.000${LIMA_OFFSET}`);
    const end = new Date(`${match[1]}-${match[2]}-${match[3]}T23:59:59.999${LIMA_OFFSET}`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    return { start, end };
}

function parseMonthRange(yearStr: string, monthStr: string): { start: Date; end: Date } | null {
    const year = Number(yearStr);
    const month = Number(monthStr);
    if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
    if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;

    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const lastDayStr = String(lastDay).padStart(2, '0');
    const start = new Date(`${yearStr}-${monthStr}-01T00:00:00.000${LIMA_OFFSET}`);
    const end = new Date(`${yearStr}-${monthStr}-${lastDayStr}T23:59:59.999${LIMA_OFFSET}`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    return { start, end };
}

function parseYearRange(yearStr: string): { start: Date; end: Date } | null {
    const year = Number(yearStr);
    if (!Number.isFinite(year) || year < 2000 || year > 2100) return null;

    const start = new Date(`${yearStr}-01-01T00:00:00.000${LIMA_OFFSET}`);
    const end = new Date(`${yearStr}-12-31T23:59:59.999${LIMA_OFFSET}`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    return { start, end };
}

function buildWhereConditions(filters: VentasFilters): SQL | undefined {
    const conditions: SQL[] = [];

    // 1. Filtro temporal: Fecha exacta > (Año + Mes) | Solo Año | Solo Mes
    if (filters.fecha) {
        const range = parseDayRange(filters.fecha);
        if (range) {
            conditions.push(gte(venta.createdAt, range.start));
            conditions.push(lte(venta.createdAt, range.end));
        }
    } else if (filters.anio && filters.mes) {
        const range = parseMonthRange(filters.anio, filters.mes);
        if (range) {
            conditions.push(gte(venta.createdAt, range.start));
            conditions.push(lte(venta.createdAt, range.end));
        }
    } else if (filters.anio) {
        const range = parseYearRange(filters.anio);
        if (range) {
            conditions.push(gte(venta.createdAt, range.start));
            conditions.push(lte(venta.createdAt, range.end));
        }
    } else if (filters.mes) {
        const monthNum = Number(filters.mes);
        if (Number.isFinite(monthNum) && monthNum >= 1 && monthNum <= 12) {
            conditions.push(
                sql`extract(month from (${venta.createdAt} AT TIME ZONE 'America/Lima'))::int = ${monthNum}`
            );
        }
    }

    // 2. Filtro por usuario (vendedor)
    if (filters.usuarioId && filters.usuarioId !== 'all') {
        conditions.push(eq(venta.vendedor, filters.usuarioId));
    }

    // 3. Búsqueda libre (cliente, documento, comprobante, vendedor, sucursal, id)
    const search = filters.search.trim();
    if (search) {
        const pattern = `%${search}%`;
        conditions.push(
            or(
                ilike(venta.cliente, pattern),
                ilike(comprobante.nombre, pattern),
                ilike(venta.numeroDocumento, pattern),
                ilike(comprobante.numeroDocumento, pattern),
                ilike(comprobante.numero, pattern),
                ilike(users.name, pattern),
                ilike(sucursal.nombre, pattern),
                ilike(tipoPago.nombre, pattern),
                ilike(venta.id, pattern)
            )!
        );
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function getVentasCatalogs(): Promise<{
    usuarios: VentaUsuarioOption[];
    availableYears: number[];
}> {
    const [usersRows, yearsRows] = await Promise.all([
        db
            .select({
                id: users.id,
                name: users.name,
                username: users.username,
                role: users.role,
            })
            .from(users)
            .orderBy(asc(users.name)),
        db
            .selectDistinct({
                year: sql<number>`extract(year from (${venta.createdAt} AT TIME ZONE 'America/Lima'))::int`,
            })
            .from(venta),
    ]);

    const currentLimaYear = Number(
        new Intl.DateTimeFormat('en-CA', { year: 'numeric', timeZone: TIME_ZONE }).format(new Date())
    );
    const yearSet = new Set<number>([currentLimaYear]);
    for (const row of yearsRows) {
        if (Number.isFinite(row.year) && row.year >= 2000 && row.year <= 2100) {
            yearSet.add(row.year);
        }
    }

    return {
        usuarios: usersRows,
        availableYears: Array.from(yearSet).sort((a, b) => b - a),
    };
}

export async function getVentasPaginated(
    filters: VentasFilters,
    requestedPage: number,
    pageSize: number = VENTAS_PAGE_SIZE
): Promise<VentasPaginatedResponse> {
    const safePageSize = Math.max(1, Math.min(50, pageSize));
    const whereSql = buildWhereConditions(filters);

    // 1. Agregados SQL sobre el universo filtrado (sin cargar todas las ventas en memoria)
    const [aggregate] = await db
        .select({
            totalCount: count(),
            montoTotal: sql<number>`coalesce(sum(case when coalesce(${comprobante.estado}, true) = true then ${venta.total} else 0 end), 0)::float`,
            ventasPagadas: sql<number>`count(*) filter (where coalesce(${comprobante.estado}, true) = true and ${venta.pagado} = true and ${venta.saldoPendiente} <= 0.009)::int`,
            ventasPendientes: sql<number>`count(*) filter (where coalesce(${comprobante.estado}, true) = true and (${venta.saldoPendiente} > 0.009 or ${venta.pagado} = false))::int`,
            ventasAnuladas: sql<number>`count(*) filter (where ${comprobante.estado} = false)::int`,
            montoSaldoPendiente: sql<number>`coalesce(sum(case when coalesce(${comprobante.estado}, true) = true then greatest(${venta.saldoPendiente}, 0) else 0 end), 0)::float`,
            montoDescuentos: sql<number>`coalesce(sum(case when coalesce(${comprobante.estado}, true) = true then coalesce(${venta.descuento}, 0) else 0 end), 0)::float`,
        })
        .from(venta)
        .innerJoin(sucursal, eq(venta.sucursalId, sucursal.id))
        .innerJoin(tipoPago, eq(venta.metodoPagoId, tipoPago.id))
        .leftJoin(users, eq(venta.vendedor, users.id))
        .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
        .where(whereSql);

    const totalCount = Number(aggregate?.totalCount) || 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / safePageSize));
    const currentPage = Math.max(1, Math.min(requestedPage, totalPages));
    const offset = (currentPage - 1) * safePageSize;

    // 2. Consulta paginada estrictamente de 15 en 15 (LIMIT / OFFSET en PostgreSQL)
    const rawRows =
        totalCount > 0
            ? await db
                  .select({
                      id: venta.id,
                      createdAt: venta.createdAt,
                      cliente: venta.cliente,
                      ventaNumDoc: venta.numeroDocumento,
                      telefono: venta.telefono,
                      pagado: venta.pagado,
                      recargo: venta.recargo,
                      subTotal: venta.subTotal,
                      descuento: venta.descuento,
                      total: venta.total,
                      saldoPendiente: venta.saldoPendiente,
                      sucursalId: venta.sucursalId,
                      sucursalNombre: sucursal.nombre,
                      sucursalCodigo: sucursal.codigo,
                      vendedorId: venta.vendedor,
                      vendedorNombre: users.name,
                      metodoPagoId: venta.metodoPagoId,
                      metodoPagoNombre: tipoPago.nombre,
                      comprobanteId: comprobante.id,
                      comprobanteNumero: comprobante.numero,
                      comprobanteEstado: comprobante.estado,
                      comprobanteNombre: comprobante.nombre,
                      comprobanteNumDoc: comprobante.numeroDocumento,
                      comprobanteTelefono: comprobante.telefono,
                      tipoDocumentoNombre: tipoDocumento.nombre,
                      tipoComprobanteNombre: tipoComprobante.nombre,
                  })
                  .from(venta)
                  .innerJoin(sucursal, eq(venta.sucursalId, sucursal.id))
                  .innerJoin(tipoPago, eq(venta.metodoPagoId, tipoPago.id))
                  .leftJoin(users, eq(venta.vendedor, users.id))
                  .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
                  .leftJoin(tipoComprobante, eq(comprobante.tipoComprobanteId, tipoComprobante.id))
                  .leftJoin(tipoDocumento, eq(comprobante.tipoDocumentoId, tipoDocumento.id))
                  .where(whereSql)
                  .orderBy(desc(venta.createdAt), desc(venta.id))
                  .limit(safePageSize)
                  .offset(offset)
            : [];

    // 3. Conteo de ítems y unidades únicamente para las <= 15 ventas de la página actual
    const pageIds = rawRows.map((row) => row.id);
    const itemsSummaryMap = new Map<string, { itemsCount: number; unidadesCount: number }>();

    if (pageIds.length > 0) {
        const itemCounts = await db
            .select({
                ventaId: productoVenta.ventaId,
                itemsCount: count(),
                unidadesCount: sql<number>`coalesce(sum(${productoVenta.cantidad}), 0)::int`,
            })
            .from(productoVenta)
            .where(inArray(productoVenta.ventaId, pageIds))
            .groupBy(productoVenta.ventaId);

        for (const ic of itemCounts) {
            itemsSummaryMap.set(ic.ventaId, {
                itemsCount: Number(ic.itemsCount) || 0,
                unidadesCount: Number(ic.unidadesCount) || 0,
            });
        }
    }

    const ventas: VentaRow[] = rawRows.map((row) => {
        const createdDate = new Date(row.createdAt);
        const docClean = cleanDocumento(row.comprobanteNumDoc || row.ventaNumDoc);
        const summary = itemsSummaryMap.get(row.id);

        return {
            id: row.id,
            codigoCorto: `V-${row.id.slice(0, 6).toUpperCase()}`,
            comprobanteId: row.comprobanteId ?? null,
            numeroComprobante: row.comprobanteNumero ?? null,
            tipoComprobanteNombre: row.comprobanteId
                ? row.tipoComprobanteNombre || 'Comprobante'
                : 'Nota interna',
            comprobanteEstado: row.comprobanteEstado ?? null,
            fechaIso: createdDate.toISOString(),
            fechaFormateada: dateFormatter.format(createdDate),
            horaFormateada: timeFormatter.format(createdDate),
            clienteNombre: (row.comprobanteNombre || row.cliente || 'Cliente varios').trim(),
            tipoDocumentoNombre:
                row.tipoDocumentoNombre ??
                (docClean
                    ? docClean.length === 11
                        ? 'RUC'
                        : docClean.length === 8
                          ? 'DNI'
                          : 'Doc.'
                    : null),
            numeroDocumento: docClean,
            clienteTelefono: (row.comprobanteTelefono || row.telefono)?.trim() || null,
            sucursalId: row.sucursalId,
            sucursalNombre: row.sucursalNombre,
            sucursalCodigo: row.sucursalCodigo,
            vendedorId: row.vendedorId,
            vendedorNombre: row.vendedorNombre?.trim() || 'Sin asignar',
            metodoPagoId: row.metodoPagoId,
            metodoPagoNombre: row.metodoPagoNombre || 'Efectivo',
            subTotal: round2(Number(row.subTotal) || 0),
            descuento: round2(Number(row.descuento) || 0),
            recargo: round2(Number(row.recargo) || 0),
            total: round2(Number(row.total) || 0),
            saldoPendiente: round2(Number(row.saldoPendiente) || 0),
            pagado: Boolean(row.pagado),
            itemsCount: summary?.itemsCount ?? 0,
            unidadesCount: summary?.unidadesCount ?? 0,
        };
    });

    const ventasAnuladas = Number(aggregate?.ventasAnuladas) || 0;
    const activeCount = Math.max(0, totalCount - ventasAnuladas);
    const montoTotal = round2(Number(aggregate?.montoTotal) || 0);

    const metrics: VentasMetrics = {
        totalVentas: totalCount,
        montoTotal,
        ticketPromedio: activeCount > 0 ? round2(montoTotal / activeCount) : 0,
        ventasPagadas: Number(aggregate?.ventasPagadas) || 0,
        ventasPendientes: Number(aggregate?.ventasPendientes) || 0,
        ventasAnuladas,
        montoSaldoPendiente: round2(Number(aggregate?.montoSaldoPendiente) || 0),
        montoDescuentos: round2(Number(aggregate?.montoDescuentos) || 0),
    };

    return {
        ventas,
        totalCount,
        currentPage,
        totalPages,
        pageSize: safePageSize,
        hasNextPage: currentPage < totalPages,
        hasPreviousPage: currentPage > 1,
        metrics,
    };
}

export async function getVentaDetalleById(
    ventaId: string,
    scopedUserId?: string | null
): Promise<VentaDetalleData | null> {
    const conditions: SQL[] = [eq(venta.id, ventaId)];
    if (scopedUserId) {
        conditions.push(eq(venta.vendedor, scopedUserId));
    }

    const [row] = await db
        .select({
            id: venta.id,
            createdAt: venta.createdAt,
            cliente: venta.cliente,
            ventaNumDoc: venta.numeroDocumento,
            telefono: venta.telefono,
            direccion: venta.direccion,
            pagado: venta.pagado,
            recargo: venta.recargo,
            subTotal: venta.subTotal,
            descuento: venta.descuento,
            total: venta.total,
            saldoPendiente: venta.saldoPendiente,
            sucursalId: venta.sucursalId,
            sucursalNombre: sucursal.nombre,
            sucursalCodigo: sucursal.codigo,
            vendedorId: venta.vendedor,
            vendedorNombre: users.name,
            metodoPagoId: venta.metodoPagoId,
            metodoPagoNombre: tipoPago.nombre,
            comprobanteId: comprobante.id,
            comprobanteNumero: comprobante.numero,
            comprobanteEstado: comprobante.estado,
            comprobanteNombre: comprobante.nombre,
            comprobanteNumDoc: comprobante.numeroDocumento,
            comprobanteTelefono: comprobante.telefono,
            comprobanteDireccion: comprobante.direccion,
            tipoDocumentoNombre: tipoDocumento.nombre,
            tipoComprobanteNombre: tipoComprobante.nombre,
        })
        .from(venta)
        .innerJoin(sucursal, eq(venta.sucursalId, sucursal.id))
        .innerJoin(tipoPago, eq(venta.metodoPagoId, tipoPago.id))
        .leftJoin(users, eq(venta.vendedor, users.id))
        .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
        .leftJoin(tipoComprobante, eq(comprobante.tipoComprobanteId, tipoComprobante.id))
        .leftJoin(tipoDocumento, eq(comprobante.tipoDocumentoId, tipoDocumento.id))
        .where(and(...conditions))
        .limit(1);

    if (!row) return null;

    const itemsRaw = await db
        .select({
            id: productoVenta.id,
            productoId: productoVenta.productId,
            cantidad: productoVenta.cantidad,
            precio: productoVenta.precio,
            descuento: productoVenta.descuento,
            precioTotal: productoVenta.precioTotal,
            nombre: products.name,
            codigo: products.codigo,
            unidad: unidades.abreviatura,
        })
        .from(productoVenta)
        .innerJoin(products, eq(productoVenta.productId, products.id))
        .leftJoin(unidades, eq(products.unidadId, unidades.id))
        .where(eq(productoVenta.ventaId, row.id));

    const createdDate = new Date(row.createdAt);
    const docClean = cleanDocumento(row.comprobanteNumDoc || row.ventaNumDoc);
    const total = round2(Number(row.total) || 0);
    const saldoPendiente = round2(Number(row.saldoPendiente) || 0);

    const items = itemsRaw.map((item) => ({
        id: item.id,
        productoId: item.productoId,
        nombre: item.nombre,
        codigo: item.codigo,
        unidad: item.unidad || 'UND',
        cantidad: item.cantidad,
        precio: round2(Number(item.precio) || 0),
        descuento: round2(Number(item.descuento) || 0),
        precioTotal: round2(Number(item.precioTotal) || 0),
    }));

    const unidadesCount = items.reduce((acc, item) => acc + item.cantidad, 0);

    return {
        id: row.id,
        codigoCorto: `V-${row.id.slice(0, 6).toUpperCase()}`,
        comprobanteId: row.comprobanteId ?? null,
        numeroComprobante: row.comprobanteNumero ?? null,
        tipoComprobanteNombre: row.comprobanteId
            ? row.tipoComprobanteNombre || 'Comprobante'
            : 'Nota interna',
        comprobanteEstado: row.comprobanteEstado ?? null,
        fechaIso: createdDate.toISOString(),
        fechaFormateada: dateFormatter.format(createdDate),
        horaFormateada: timeFormatter.format(createdDate),
        clienteNombre: (row.comprobanteNombre || row.cliente || 'Cliente varios').trim(),
        tipoDocumentoNombre:
            row.tipoDocumentoNombre ??
            (docClean
                ? docClean.length === 11
                    ? 'RUC'
                    : docClean.length === 8
                      ? 'DNI'
                      : 'Doc.'
                : null),
        numeroDocumento: docClean,
        clienteTelefono: (row.comprobanteTelefono || row.telefono)?.trim() || null,
        clienteDireccion: (row.comprobanteDireccion || row.direccion)?.trim() || null,
        sucursalId: row.sucursalId,
        sucursalNombre: row.sucursalNombre,
        sucursalCodigo: row.sucursalCodigo,
        vendedorId: row.vendedorId,
        vendedorNombre: row.vendedorNombre?.trim() || 'Sin asignar',
        metodoPagoId: row.metodoPagoId,
        metodoPagoNombre: row.metodoPagoNombre || 'Efectivo',
        subTotal: round2(Number(row.subTotal) || 0),
        descuento: round2(Number(row.descuento) || 0),
        recargo: round2(Number(row.recargo) || 0),
        total,
        saldoPendiente,
        montoCobrado: round2(Math.max(0, total - saldoPendiente)),
        pagado: Boolean(row.pagado),
        itemsCount: items.length,
        unidadesCount,
        items,
    };
}
