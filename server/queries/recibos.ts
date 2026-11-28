import {
    and,
    asc,
    count,
    desc,
    eq,
    gte,
    ilike,
    inArray,
    isNull,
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
import { rucEmpresa } from '@/server/schema/ruc';
import { sucursal } from '@/server/schema/sucursal';
import { tipoComprobante } from '@/server/schema/tipo-comprobante';
import { tipoDocumento } from '@/server/schema/tipo-documento';
import { tipoPago } from '@/server/schema/tipo-pago';
import { unidades } from '@/server/schema/unidad';
import { venta } from '@/server/schema/venta';
import type {
    ReciboDetalleData,
    ReciboMetodoPagoOption,
    ReciboRow,
    RecibosFilters,
    RecibosMetrics,
    ReciboTipoOption,
    TipoReciboCountOption,
} from '@/interfaces/recibos';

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

const ticketDateFormatter = new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: TIME_ZONE,
});

const ticketTimeFormatter = new Intl.DateTimeFormat('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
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

function parseDayRange(dia: string): { start: Date; end: Date } | null {
    const match = dia.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;

    const start = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00.000${LIMA_OFFSET}`);
    const end = new Date(`${match[1]}-${match[2]}-${match[3]}T23:59:59.999${LIMA_OFFSET}`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    if (start.getUTCFullYear() < 2000 || year > 2100) return null;
    return { start, end };
}

function parseMonthRange(mes: string): { start: Date; end: Date } | null {
    const match = mes.match(/^(\d{4})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;

    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const lastDayStr = String(lastDay).padStart(2, '0');
    const start = new Date(`${match[1]}-${match[2]}-01T00:00:00.000${LIMA_OFFSET}`);
    const end = new Date(`${match[1]}-${match[2]}-${lastDayStr}T23:59:59.999${LIMA_OFFSET}`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    return { start, end };
}

function buildWhereConditions(
    filters: RecibosFilters,
    options?: { excludeTipoRecibo?: boolean }
): SQL | undefined {
    const conditions: SQL[] = [];

    // 1. Filtro de sucursal
    if (filters.sucursalId && filters.sucursalId !== 'all') {
        conditions.push(eq(venta.sucursalId, filters.sucursalId));
    }

    // 2. Filtro de fecha: día exacto tiene prioridad sobre mes
    if (filters.dia) {
        const range = parseDayRange(filters.dia);
        if (range) {
            conditions.push(gte(venta.createdAt, range.start));
            conditions.push(lte(venta.createdAt, range.end));
        }
    } else if (filters.mes) {
        const range = parseMonthRange(filters.mes);
        if (range) {
            conditions.push(gte(venta.createdAt, range.start));
            conditions.push(lte(venta.createdAt, range.end));
        }
    }

    // 3. Filtro de tipo de recibo
    if (!options?.excludeTipoRecibo && filters.tipoRecibo && filters.tipoRecibo !== 'all') {
        if (filters.tipoRecibo === 'sin_comprobante') {
            conditions.push(isNull(venta.comprobanteId));
        } else {
            conditions.push(eq(comprobante.tipoComprobanteId, filters.tipoRecibo));
        }
    }

    // 4. Filtro de método de pago
    if (filters.metodoPagoId && filters.metodoPagoId !== 'all') {
        conditions.push(eq(venta.metodoPagoId, filters.metodoPagoId));
    }

    // 5. Filtro de estado del recibo
    if (filters.estado === 'anulado') {
        conditions.push(eq(comprobante.estado, false));
    } else if (filters.estado === 'pendiente') {
        conditions.push(
            and(
                sql`coalesce(${comprobante.estado}, true) = true`,
                sql`(${venta.saldoPendiente} > 0.009 OR ${venta.pagado} = false)`
            )!
        );
    } else if (filters.estado === 'pagado') {
        conditions.push(
            and(
                sql`coalesce(${comprobante.estado}, true) = true`,
                eq(venta.pagado, true),
                sql`${venta.saldoPendiente} <= 0.009`
            )!
        );
    }

    // 6. Búsqueda libre (número recibo, cliente, documento, vendedor, teléfono)
    const search = filters.search.trim();
    if (search) {
        const pattern = `%${search}%`;
        conditions.push(
            or(
                ilike(comprobante.numero, pattern),
                ilike(venta.cliente, pattern),
                ilike(comprobante.nombre, pattern),
                ilike(venta.numeroDocumento, pattern),
                ilike(comprobante.numeroDocumento, pattern),
                ilike(venta.telefono, pattern),
                ilike(users.name, pattern),
                ilike(tipoComprobante.nombre, pattern),
                ilike(tipoComprobante.serie, pattern),
                ilike(venta.id, pattern)
            )!
        );
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
}

function resolveOrderBy(sortBy: RecibosFilters['sortBy']) {
    switch (sortBy) {
        case 'antiguos':
            return [asc(venta.createdAt), asc(venta.id)];
        case 'mayor_monto':
            return [desc(venta.total), desc(venta.createdAt)];
        case 'menor_monto':
            return [asc(venta.total), desc(venta.createdAt)];
        case 'recientes':
        default:
            return [desc(venta.createdAt), desc(venta.id)];
    }
}

function splitSerieCorrelativo(numero: string | null | undefined, fallbackSerie: string | null): {
    serie: string | null;
    correlativo: string | null;
} {
    if (!numero) return { serie: fallbackSerie, correlativo: null };
    const match = numero.match(/^([A-Za-z0-9]+)-(\d+)$/);
    if (match) {
        return { serie: match[1], correlativo: match[2] };
    }
    return { serie: fallbackSerie, correlativo: null };
}

function resolveSunatName(
    nombreSunat: string | null | undefined,
    tipoNombre: string | null | undefined,
    sinComprobante: boolean
): string {
    if (sinComprobante) return 'SIN COMPROBANTE';
    if (nombreSunat?.trim()) return nombreSunat.trim();
    const lower = (tipoNombre || '').toLowerCase();
    if (lower.includes('factura')) return 'FACTURA ELECTRÓNICA';
    if (lower.includes('boleta')) return 'BOLETA DE VENTA ELECTRÓNICA';
    if (lower.includes('liquidac')) return 'LIQUIDACIÓN DE COMPRA ELECTRÓNICA';
    return 'TICKET DE VENTA';
}

export async function getRecibosCatalogs(): Promise<{
    tiposRecibo: ReciboTipoOption[];
    metodosPago: ReciboMetodoPagoOption[];
    availableYears: number[];
}> {
    const [tiposRows, pagosRows, yearsRows] = await Promise.all([
        db
            .select({
                id: tipoComprobante.id,
                nombre: tipoComprobante.nombre,
                serie: tipoComprobante.serie,
                nombreSunat: tipoComprobante.nombreSunat,
            })
            .from(tipoComprobante)
            .where(eq(tipoComprobante.estado, true))
            .orderBy(asc(tipoComprobante.nombre), asc(tipoComprobante.serie)),
        db
            .select({
                id: tipoPago.id,
                nombre: tipoPago.nombre,
            })
            .from(tipoPago)
            .where(eq(tipoPago.estado, true))
            .orderBy(asc(tipoPago.nombre)),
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
    const availableYears = Array.from(yearSet).sort((a, b) => b - a);

    return {
        tiposRecibo: tiposRows,
        metodosPago: pagosRows,
        availableYears,
    };
}

export interface GetRecibosPaginatedResult {
    recibos: ReciboRow[];
    totalCount: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
    metrics: RecibosMetrics;
    tipoReciboTabs: TipoReciboCountOption[];
}

export async function getRecibosPaginated(
    filters: RecibosFilters,
    requestedPage: number,
    pageSize: number,
    tiposCatalog: ReciboTipoOption[]
): Promise<GetRecibosPaginatedResult> {
    const whereSql = buildWhereConditions(filters);
    const whereWithoutTipoSql = buildWhereConditions(filters, { excludeTipoRecibo: true });

    // 1. Métricas SQL agregadas + conteos por tipo de recibo (sin traer filas completas a memoria)
    const [[aggregate], tipoCountsRaw] = await Promise.all([
        db
            .select({
                totalCount: count(),
                montoTotal: sql<number>`coalesce(sum(case when coalesce(${comprobante.estado}, true) = true then ${venta.total} else 0 end), 0)::float`,
                recibosPagados: sql<number>`count(*) filter (where coalesce(${comprobante.estado}, true) = true and ${venta.pagado} = true and ${venta.saldoPendiente} <= 0.009)::int`,
                recibosPendientes: sql<number>`count(*) filter (where coalesce(${comprobante.estado}, true) = true and (${venta.saldoPendiente} > 0.009 or ${venta.pagado} = false))::int`,
                recibosAnulados: sql<number>`count(*) filter (where ${comprobante.estado} = false)::int`,
                montoSaldoPendiente: sql<number>`coalesce(sum(case when coalesce(${comprobante.estado}, true) = true then greatest(${venta.saldoPendiente}, 0) else 0 end), 0)::float`,
                montoDescuentos: sql<number>`coalesce(sum(case when coalesce(${comprobante.estado}, true) = true then coalesce(${venta.descuento}, 0) else 0 end), 0)::float`,
                montoRecargos: sql<number>`coalesce(sum(case when coalesce(${comprobante.estado}, true) = true then coalesce(${venta.recargo}, 0) else 0 end), 0)::float`,
            })
            .from(venta)
            .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
            .leftJoin(tipoComprobante, eq(comprobante.tipoComprobanteId, tipoComprobante.id))
            .leftJoin(users, eq(venta.vendedor, users.id))
            .where(whereSql),
        db
            .select({
                tipoComprobanteId: comprobante.tipoComprobanteId,
                total: count(),
            })
            .from(venta)
            .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
            .leftJoin(tipoComprobante, eq(comprobante.tipoComprobanteId, tipoComprobante.id))
            .leftJoin(users, eq(venta.vendedor, users.id))
            .where(whereWithoutTipoSql)
            .groupBy(comprobante.tipoComprobanteId),
    ]);

    const totalCount = Number(aggregate?.totalCount) || 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const currentPage = Math.max(1, Math.min(requestedPage, totalPages));
    const offset = (currentPage - 1) * pageSize;

    // 2. Consulta paginada estrictamente de 20 en 20 (LIMIT / OFFSET en PostgreSQL)
    const rawRows =
        totalCount > 0
            ? await db
                  .select({
                      ventaId: venta.id,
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
                      metodoPagoId: venta.metodoPagoId,
                      metodoPagoNombre: tipoPago.nombre,
                      vendedorNombre: users.name,
                      comprobanteId: comprobante.id,
                      comprobanteNumero: comprobante.numero,
                      comprobanteEstado: comprobante.estado,
                      comprobanteNombre: comprobante.nombre,
                      comprobanteNumDoc: comprobante.numeroDocumento,
                      comprobanteTelefono: comprobante.telefono,
                      comprobanteDireccion: comprobante.direccion,
                      tipoDocumentoNombre: tipoDocumento.nombre,
                      tipoReciboId: tipoComprobante.id,
                      tipoReciboNombre: tipoComprobante.nombre,
                      tipoReciboSerie: tipoComprobante.serie,
                      tipoReciboSunat: tipoComprobante.nombreSunat,
                  })
                  .from(venta)
                  .innerJoin(sucursal, eq(venta.sucursalId, sucursal.id))
                  .innerJoin(tipoPago, eq(venta.metodoPagoId, tipoPago.id))
                  .leftJoin(users, eq(venta.vendedor, users.id))
                  .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
                  .leftJoin(tipoComprobante, eq(comprobante.tipoComprobanteId, tipoComprobante.id))
                  .leftJoin(tipoDocumento, eq(comprobante.tipoDocumentoId, tipoDocumento.id))
                  .where(whereSql)
                  .orderBy(...resolveOrderBy(filters.sortBy))
                  .limit(pageSize)
                  .offset(offset)
            : [];

    // 3. Conteo de productos SOLO para los <=20 recibos de la página actual
    const pageVentaIds = rawRows.map((r) => r.ventaId);
    const itemsSummaryMap = new Map<string, { itemsCount: number; unidadesCount: number }>();

    if (pageVentaIds.length > 0) {
        const itemCounts = await db
            .select({
                ventaId: productoVenta.ventaId,
                itemsCount: count(),
                unidadesCount: sql<number>`coalesce(sum(${productoVenta.cantidad}), 0)::int`,
            })
            .from(productoVenta)
            .where(inArray(productoVenta.ventaId, pageVentaIds))
            .groupBy(productoVenta.ventaId);

        for (const ic of itemCounts) {
            itemsSummaryMap.set(ic.ventaId, {
                itemsCount: Number(ic.itemsCount) || 0,
                unidadesCount: Number(ic.unidadesCount) || 0,
            });
        }
    }

    const recibos: ReciboRow[] = rawRows.map((row) => {
        const createdDate = new Date(row.createdAt);
        const sinComprobante = !row.comprobanteId;
        const codigoCortoVenta = `V-${row.ventaId.slice(0, 6).toUpperCase()}`;
        const numeroRecibo = row.comprobanteNumero || codigoCortoVenta;
        const { serie, correlativo } = splitSerieCorrelativo(
            row.comprobanteNumero,
            row.tipoReciboSerie ?? null
        );
        const docClean = cleanDocumento(row.comprobanteNumDoc || row.ventaNumDoc);
        const itemSummary = itemsSummaryMap.get(row.ventaId);

        return {
            ventaId: row.ventaId,
            comprobanteId: row.comprobanteId ?? null,
            numeroRecibo,
            codigoCortoVenta,
            serie,
            correlativo,
            tipoReciboId: row.tipoReciboId ?? null,
            tipoReciboNombre: sinComprobante
                ? 'Sin comprobante'
                : row.tipoReciboNombre || 'Comprobante',
            tipoReciboSunat: resolveSunatName(
                row.tipoReciboSunat,
                row.tipoReciboNombre,
                sinComprobante
            ),
            sinComprobante,
            fechaIso: createdDate.toISOString(),
            fechaFormateada: dateFormatter.format(createdDate),
            horaFormateada: timeFormatter.format(createdDate),
            clienteNombre: (row.comprobanteNombre || row.cliente || 'CLIENTE VARIOS').trim(),
            tipoDocumentoNombre: row.tipoDocumentoNombre ?? (docClean ? (docClean.length === 11 ? 'RUC' : docClean.length === 8 ? 'DNI' : 'Doc.') : null),
            numeroDocumento: docClean,
            clienteTelefono: (row.comprobanteTelefono || row.telefono)?.trim() || null,
            clienteDireccion: (row.comprobanteDireccion || row.direccion)?.trim() || null,
            sucursalId: row.sucursalId,
            sucursalNombre: row.sucursalNombre,
            sucursalCodigo: row.sucursalCodigo,
            vendedorNombre: row.vendedorNombre || 'Cajero',
            metodoPagoId: row.metodoPagoId,
            metodoPagoNombre: row.metodoPagoNombre || 'Efectivo',
            subTotal: round2(Number(row.subTotal) || 0),
            descuento: round2(Number(row.descuento) || 0),
            recargo: round2(Number(row.recargo) || 0),
            total: round2(Number(row.total) || 0),
            saldoPendiente: round2(Number(row.saldoPendiente) || 0),
            pagado: Boolean(row.pagado),
            comprobanteEstado: row.comprobanteEstado ?? null,
            itemsCount: itemSummary?.itemsCount ?? 0,
            unidadesCount: itemSummary?.unidadesCount ?? 0,
        };
    });

    // 4. Construir pestañas de tipos de recibo con sus conteos reales
    const countByTipoId = new Map<string, number>();
    let sinComprobanteCount = 0;
    let totalAllTipos = 0;

    for (const entry of tipoCountsRaw) {
        const c = Number(entry.total) || 0;
        totalAllTipos += c;
        if (!entry.tipoComprobanteId) {
            sinComprobanteCount += c;
        } else {
            countByTipoId.set(entry.tipoComprobanteId, c);
        }
    }

    const tipoReciboTabs: TipoReciboCountOption[] = [
        {
            id: 'all',
            nombre: 'Todos',
            serie: null,
            count: totalAllTipos,
        },
        ...tiposCatalog
            .filter((t) => !t.nombre.toLowerCase().includes('sin comprobante'))
            .map((t) => ({
                id: t.id,
                nombre: t.nombre,
                serie: t.serie,
                count: countByTipoId.get(t.id) ?? 0,
            })),
    ];

    if (sinComprobanteCount > 0 || filters.tipoRecibo === 'sin_comprobante') {
        tipoReciboTabs.push({
            id: 'sin_comprobante',
            nombre: 'Sin comprobante',
            serie: null,
            count: sinComprobanteCount,
        });
    }

    const activeCount = Math.max(0, totalCount - (Number(aggregate?.recibosAnulados) || 0));
    const montoTotal = round2(Number(aggregate?.montoTotal) || 0);

    const metrics: RecibosMetrics = {
        totalRecibos: totalCount,
        montoTotal,
        ticketPromedio: activeCount > 0 ? round2(montoTotal / activeCount) : 0,
        recibosPagados: Number(aggregate?.recibosPagados) || 0,
        recibosPendientes: Number(aggregate?.recibosPendientes) || 0,
        recibosAnulados: Number(aggregate?.recibosAnulados) || 0,
        montoSaldoPendiente: round2(Number(aggregate?.montoSaldoPendiente) || 0),
        montoDescuentos: round2(Number(aggregate?.montoDescuentos) || 0),
        montoRecargos: round2(Number(aggregate?.montoRecargos) || 0),
    };

    return {
        recibos,
        totalCount,
        currentPage,
        totalPages,
        pageSize,
        metrics,
        tipoReciboTabs,
    };
}

export async function getReciboDetalleByVentaId(
    ventaId: string,
    scopedSucursalId?: string | null
): Promise<ReciboDetalleData | null> {
    const conditions: SQL[] = [eq(venta.id, ventaId)];
    if (scopedSucursalId) {
        conditions.push(eq(venta.sucursalId, scopedSucursalId));
    }

    const [row] = await db
        .select({
            ventaId: venta.id,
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
            ventaRucId: venta.rucId,
            sucursalId: sucursal.id,
            sucursalNombre: sucursal.nombre,
            sucursalCodigo: sucursal.codigo,
            sucursalDireccion: sucursal.direccion,
            sucursalTelefono: sucursal.telefono,
            sucursalEmail: sucursal.email,
            sucursalRazonSocial: sucursal.razonSocial,
            sucursalActivo: sucursal.activo,
            sucursalRucId: sucursal.rucId,
            sucursalCreatedAt: sucursal.createdAt,
            sucursalUpdatedAt: sucursal.updatedAt,
            metodoPagoId: venta.metodoPagoId,
            metodoPagoNombre: tipoPago.nombre,
            vendedorNombre: users.name,
            comprobanteId: comprobante.id,
            comprobanteNumero: comprobante.numero,
            comprobanteEstado: comprobante.estado,
            comprobanteNombre: comprobante.nombre,
            comprobanteNumDoc: comprobante.numeroDocumento,
            comprobanteTelefono: comprobante.telefono,
            comprobanteDireccion: comprobante.direccion,
            comprobanteRucId: comprobante.rucId,
            tipoDocumentoNombre: tipoDocumento.nombre,
            tipoReciboId: tipoComprobante.id,
            tipoReciboNombre: tipoComprobante.nombre,
            tipoReciboSerie: tipoComprobante.serie,
            tipoReciboSunat: tipoComprobante.nombreSunat,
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

    const targetRucId = row.comprobanteRucId || row.ventaRucId || row.sucursalRucId || null;

    const [itemsRaw, rucRow] = await Promise.all([
        db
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
            .where(eq(productoVenta.ventaId, row.ventaId)),
        targetRucId
            ? db
                  .select({
                      id: rucEmpresa.id,
                      numeroRuc: rucEmpresa.numeroRuc,
                      nombre: rucEmpresa.nombre,
                      razonSocial: rucEmpresa.razonSocial,
                      direccionFiscal: rucEmpresa.direccionFiscal,
                  })
                  .from(rucEmpresa)
                  .where(eq(rucEmpresa.id, targetRucId))
                  .limit(1)
                  .then((res) => res[0] ?? null)
            : Promise.resolve(null),
    ]);

    const createdDate = new Date(row.createdAt);
    const sinComprobante = !row.comprobanteId;
    const codigoCortoVenta = `V-${row.ventaId.slice(0, 6).toUpperCase()}`;
    const numeroRecibo = row.comprobanteNumero || codigoCortoVenta;
    const { serie, correlativo } = splitSerieCorrelativo(
        row.comprobanteNumero,
        row.tipoReciboSerie ?? null
    );
    const docClean = cleanDocumento(row.comprobanteNumDoc || row.ventaNumDoc);

    const subTotal = round2(Number(row.subTotal) || 0);
    const descuento = round2(Number(row.descuento) || 0);
    const recargo = round2(Number(row.recargo) || 0);
    const total = round2(Number(row.total) || 0);
    const saldoPendiente = round2(Number(row.saldoPendiente) || 0);

    const subtotalNeto = round2(Math.max(0, subTotal - descuento));
    const opGravada = subtotalNeto > 0 ? round2(subtotalNeto / 1.18) : 0;
    const igv = subtotalNeto > 0 ? round2(subtotalNeto - opGravada) : 0;
    const montoRecibido = round2(Math.max(0, total - saldoPendiente));
    const vuelto = 0;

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
        ventaId: row.ventaId,
        comprobanteId: row.comprobanteId ?? null,
        numeroRecibo,
        codigoCortoVenta,
        serie,
        correlativo,
        tipoReciboId: row.tipoReciboId ?? null,
        tipoReciboNombre: sinComprobante
            ? 'Sin comprobante'
            : row.tipoReciboNombre || 'Comprobante',
        tipoReciboSunat: resolveSunatName(
            row.tipoReciboSunat,
            row.tipoReciboNombre,
            sinComprobante
        ),
        sinComprobante,
        fechaIso: createdDate.toISOString(),
        fechaFormateada: dateFormatter.format(createdDate),
        horaFormateada: timeFormatter.format(createdDate),
        fechaTicket: ticketDateFormatter.format(createdDate),
        horaTicket: ticketTimeFormatter.format(createdDate),
        clienteNombre: (row.comprobanteNombre || row.cliente || 'CLIENTE VARIOS').trim(),
        tipoDocumentoNombre:
            row.tipoDocumentoNombre ??
            (docClean ? (docClean.length === 11 ? 'RUC' : docClean.length === 8 ? 'DNI' : 'Doc.') : null),
        numeroDocumento: docClean,
        clienteTelefono: (row.comprobanteTelefono || row.telefono)?.trim() || null,
        clienteDireccion: (row.comprobanteDireccion || row.direccion)?.trim() || null,
        sucursalId: row.sucursalId,
        sucursalNombre: row.sucursalNombre,
        sucursalCodigo: row.sucursalCodigo,
        vendedorNombre: row.vendedorNombre || 'Cajero',
        metodoPagoId: row.metodoPagoId,
        metodoPagoNombre: row.metodoPagoNombre || 'Efectivo',
        subTotal,
        descuento,
        recargo,
        total,
        saldoPendiente,
        pagado: Boolean(row.pagado),
        comprobanteEstado: row.comprobanteEstado ?? null,
        itemsCount: items.length,
        unidadesCount,
        opGravada,
        igv,
        montoRecibido,
        vuelto,
        rucEmisor: rucRow,
        sucursalDetalle: {
            id: row.sucursalId,
            codigo: row.sucursalCodigo,
            email: row.sucursalEmail,
            createdAt: row.sucursalCreatedAt,
            updatedAt: row.sucursalUpdatedAt,
            nombre: row.sucursalNombre,
            telefono: row.sucursalTelefono,
            direccion: row.sucursalDireccion,
            activo: row.sucursalActivo,
            razonSocial: row.sucursalRazonSocial,
            rucId: row.sucursalRucId,
            rucEmpresa: rucRow
                ? {
                      id: rucRow.id,
                      numeroRuc: rucRow.numeroRuc,
                      nombre: rucRow.nombre,
                      razonSocial: rucRow.razonSocial,
                  }
                : null,
        },
        items,
    };
}

export async function getRecibosForCsvExport(filters: RecibosFilters, limit = 5000): Promise<ReciboRow[]> {
    const whereSql = buildWhereConditions(filters);

    const rawRows = await db
        .select({
            ventaId: venta.id,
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
            metodoPagoId: venta.metodoPagoId,
            metodoPagoNombre: tipoPago.nombre,
            vendedorNombre: users.name,
            comprobanteId: comprobante.id,
            comprobanteNumero: comprobante.numero,
            comprobanteEstado: comprobante.estado,
            comprobanteNombre: comprobante.nombre,
            comprobanteNumDoc: comprobante.numeroDocumento,
            comprobanteTelefono: comprobante.telefono,
            comprobanteDireccion: comprobante.direccion,
            tipoDocumentoNombre: tipoDocumento.nombre,
            tipoReciboId: tipoComprobante.id,
            tipoReciboNombre: tipoComprobante.nombre,
            tipoReciboSerie: tipoComprobante.serie,
            tipoReciboSunat: tipoComprobante.nombreSunat,
        })
        .from(venta)
        .innerJoin(sucursal, eq(venta.sucursalId, sucursal.id))
        .innerJoin(tipoPago, eq(venta.metodoPagoId, tipoPago.id))
        .leftJoin(users, eq(venta.vendedor, users.id))
        .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
        .leftJoin(tipoComprobante, eq(comprobante.tipoComprobanteId, tipoComprobante.id))
        .leftJoin(tipoDocumento, eq(comprobante.tipoDocumentoId, tipoDocumento.id))
        .where(whereSql)
        .orderBy(...resolveOrderBy(filters.sortBy))
        .limit(limit);

    return rawRows.map((row) => {
        const createdDate = new Date(row.createdAt);
        const sinComprobante = !row.comprobanteId;
        const codigoCortoVenta = `V-${row.ventaId.slice(0, 6).toUpperCase()}`;
        const numeroRecibo = row.comprobanteNumero || codigoCortoVenta;
        const { serie, correlativo } = splitSerieCorrelativo(
            row.comprobanteNumero,
            row.tipoReciboSerie ?? null
        );
        const docClean = cleanDocumento(row.comprobanteNumDoc || row.ventaNumDoc);

        return {
            ventaId: row.ventaId,
            comprobanteId: row.comprobanteId ?? null,
            numeroRecibo,
            codigoCortoVenta,
            serie,
            correlativo,
            tipoReciboId: row.tipoReciboId ?? null,
            tipoReciboNombre: sinComprobante
                ? 'Sin comprobante'
                : row.tipoReciboNombre || 'Comprobante',
            tipoReciboSunat: resolveSunatName(
                row.tipoReciboSunat,
                row.tipoReciboNombre,
                sinComprobante
            ),
            sinComprobante,
            fechaIso: createdDate.toISOString(),
            fechaFormateada: dateFormatter.format(createdDate),
            horaFormateada: timeFormatter.format(createdDate),
            clienteNombre: (row.comprobanteNombre || row.cliente || 'CLIENTE VARIOS').trim(),
            tipoDocumentoNombre:
                row.tipoDocumentoNombre ??
                (docClean ? (docClean.length === 11 ? 'RUC' : docClean.length === 8 ? 'DNI' : 'Doc.') : null),
            numeroDocumento: docClean,
            clienteTelefono: (row.comprobanteTelefono || row.telefono)?.trim() || null,
            clienteDireccion: (row.comprobanteDireccion || row.direccion)?.trim() || null,
            sucursalId: row.sucursalId,
            sucursalNombre: row.sucursalNombre,
            sucursalCodigo: row.sucursalCodigo,
            vendedorNombre: row.vendedorNombre || 'Cajero',
            metodoPagoId: row.metodoPagoId,
            metodoPagoNombre: row.metodoPagoNombre || 'Efectivo',
            subTotal: round2(Number(row.subTotal) || 0),
            descuento: round2(Number(row.descuento) || 0),
            recargo: round2(Number(row.recargo) || 0),
            total: round2(Number(row.total) || 0),
            saldoPendiente: round2(Number(row.saldoPendiente) || 0),
            pagado: Boolean(row.pagado),
            comprobanteEstado: row.comprobanteEstado ?? null,
            itemsCount: 0,
            unidadesCount: 0,
        };
    });
}
