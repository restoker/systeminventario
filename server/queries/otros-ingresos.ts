import {
    and,
    asc,
    count,
    desc,
    eq,
    gte,
    ilike,
    lte,
    or,
    sql,
    type SQL,
} from 'drizzle-orm';

import db from '@/server';
import { users } from '@/server/schema/auth-schema';
import { caja } from '@/server/schema/caja';
import { comprobante } from '@/server/schema/comprobante';
import { ingresos } from '@/server/schema/ingreso';
import { sucursal } from '@/server/schema/sucursal';
import { tipoPago } from '@/server/schema/tipo-pago';
import type {
    OtroIngresoEstado,
    OtroIngresoEstadoCounts,
    OtroIngresoMetodoPagoOption,
    OtroIngresoRow,
    OtrosIngresosFilters,
    OtrosIngresosMetrics,
} from '@/interfaces/otros-ingresos';

export const OTROS_INGRESOS_PAGE_SIZE = 15;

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

function round2(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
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
    filters: OtrosIngresosFilters,
    options?: { excludeEstado?: boolean }
): SQL {
    // Regla obligatoria: consultar exclusivamente ingresos marcados con `otros = true`
    const conditions: SQL[] = [eq(ingresos.otros, true)];

    if (filters.sucursalId && filters.sucursalId !== 'all') {
        conditions.push(eq(caja.sucursalId, filters.sucursalId));
    }

    if (filters.dia) {
        const range = parseDayRange(filters.dia);
        if (range) {
            conditions.push(gte(ingresos.createdAt, range.start));
            conditions.push(lte(ingresos.createdAt, range.end));
        }
    } else if (filters.mes) {
        const range = parseMonthRange(filters.mes);
        if (range) {
            conditions.push(gte(ingresos.createdAt, range.start));
            conditions.push(lte(ingresos.createdAt, range.end));
        }
    }

    if (filters.tipoPagoId && filters.tipoPagoId !== 'all') {
        conditions.push(eq(ingresos.tipoPagoId, filters.tipoPagoId));
    }

    if (!options?.excludeEstado && filters.estado !== 'all') {
        conditions.push(eq(ingresos.estado, filters.estado));
    }

    const search = filters.search.trim();
    if (search) {
        const pattern = `%${search}%`;
        conditions.push(
            or(
                ilike(ingresos.descripcion, pattern),
                ilike(users.name, pattern),
                ilike(tipoPago.nombre, pattern),
                ilike(sucursal.nombre, pattern),
                ilike(comprobante.numero, pattern),
                ilike(comprobante.nombre, pattern),
                ilike(ingresos.id, pattern)
            )!
        );
    }

    return and(...conditions)!;
}

function resolveOrderBy(sortBy: OtrosIngresosFilters['sortBy']) {
    switch (sortBy) {
        case 'antiguos':
            return [asc(ingresos.createdAt), asc(ingresos.id)];
        case 'mayor_monto':
            return [desc(ingresos.monto), desc(ingresos.createdAt), desc(ingresos.id)];
        case 'menor_monto':
            return [asc(ingresos.monto), desc(ingresos.createdAt), desc(ingresos.id)];
        case 'recientes':
        default:
            return [desc(ingresos.createdAt), desc(ingresos.id)];
    }
}

export async function getOtrosIngresosCatalogs(): Promise<{
    metodosPago: OtroIngresoMetodoPagoOption[];
    availableYears: number[];
}> {
    const [pagosRows, yearsRows] = await Promise.all([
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
                year: sql<number>`extract(year from (${ingresos.createdAt} AT TIME ZONE 'America/Lima'))::int`,
            })
            .from(ingresos)
            .where(eq(ingresos.otros, true)),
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
        metodosPago: pagosRows,
        availableYears: Array.from(yearSet).sort((a, b) => b - a),
    };
}

export interface GetOtrosIngresosPaginatedResult {
    ingresos: OtroIngresoRow[];
    totalCount: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
    metrics: OtrosIngresosMetrics;
    estadoCounts: OtroIngresoEstadoCounts;
}

export async function getOtrosIngresosPaginated(
    filters: OtrosIngresosFilters,
    requestedPage: number,
    pageSize: number = OTROS_INGRESOS_PAGE_SIZE
): Promise<GetOtrosIngresosPaginatedResult> {
    const safePageSize = Math.max(1, pageSize);
    const whereSql = buildWhereConditions(filters);
    const whereWithoutEstadoSql = buildWhereConditions(filters, { excludeEstado: true });

    // 1. Agregados SQL (nunca trae todas las filas a memoria)
    const [[aggregate], [estadoAgg]] = await Promise.all([
        db
            .select({
                totalCount: count(),
                montoTotalActivo: sql<number>`coalesce(sum(case when ${ingresos.estado} = 'activo' then ${ingresos.monto} else 0 end), 0)::float`,
                montoAnulado: sql<number>`coalesce(sum(case when ${ingresos.estado} = 'anulado' then ${ingresos.monto} else 0 end), 0)::float`,
                registrosActivos: sql<number>`count(*) filter (where ${ingresos.estado} = 'activo')::int`,
                registrosAnulados: sql<number>`count(*) filter (where ${ingresos.estado} = 'anulado')::int`,
            })
            .from(ingresos)
            .innerJoin(caja, eq(ingresos.cajaId, caja.id))
            .innerJoin(tipoPago, eq(ingresos.tipoPagoId, tipoPago.id))
            .leftJoin(sucursal, eq(caja.sucursalId, sucursal.id))
            .leftJoin(users, eq(ingresos.createdByUserId, users.id))
            .leftJoin(comprobante, eq(ingresos.comprobanteId, comprobante.id))
            .where(whereSql),
        db
            .select({
                totalAll: count(),
                totalActivo: sql<number>`count(*) filter (where ${ingresos.estado} = 'activo')::int`,
                totalAnulado: sql<number>`count(*) filter (where ${ingresos.estado} = 'anulado')::int`,
            })
            .from(ingresos)
            .innerJoin(caja, eq(ingresos.cajaId, caja.id))
            .innerJoin(tipoPago, eq(ingresos.tipoPagoId, tipoPago.id))
            .leftJoin(sucursal, eq(caja.sucursalId, sucursal.id))
            .leftJoin(users, eq(ingresos.createdByUserId, users.id))
            .leftJoin(comprobante, eq(ingresos.comprobanteId, comprobante.id))
            .where(whereWithoutEstadoSql),
    ]);

    const totalCount = Number(aggregate?.totalCount) || 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / safePageSize));
    const currentPage = Math.max(1, Math.min(requestedPage, totalPages));
    const offset = (currentPage - 1) * safePageSize;

    // 2. Consulta paginada estrictamente de 15 en 15 (LIMIT / OFFSET en PostgreSQL)
    const rawRows =
        totalCount > 0
            ? await db
                  .select({
                      id: ingresos.id,
                      createdAt: ingresos.createdAt,
                      monto: ingresos.monto,
                      descripcion: ingresos.descripcion,
                      estado: ingresos.estado,
                      isfromAdelanto: ingresos.isfromAdelanto,
                      cajaId: ingresos.cajaId,
                      cajaEstado: caja.estado,
                      sucursalId: caja.sucursalId,
                      sucursalNombre: sucursal.nombre,
                      sucursalCodigo: sucursal.codigo,
                      tipoPagoId: ingresos.tipoPagoId,
                      tipoPagoNombre: tipoPago.nombre,
                      registradoPorNombre: users.name,
                      comprobanteId: ingresos.comprobanteId,
                      comprobanteNumero: comprobante.numero,
                      comprobanteCliente: comprobante.nombre,
                  })
                  .from(ingresos)
                  .innerJoin(caja, eq(ingresos.cajaId, caja.id))
                  .innerJoin(tipoPago, eq(ingresos.tipoPagoId, tipoPago.id))
                  .leftJoin(sucursal, eq(caja.sucursalId, sucursal.id))
                  .leftJoin(users, eq(ingresos.createdByUserId, users.id))
                  .leftJoin(comprobante, eq(ingresos.comprobanteId, comprobante.id))
                  .where(whereSql)
                  .orderBy(...resolveOrderBy(filters.sortBy))
                  .limit(safePageSize)
                  .offset(offset)
            : [];

    const rows: OtroIngresoRow[] = rawRows.map((row) => {
        const createdDate = new Date(row.createdAt);
        const estado: OtroIngresoEstado = row.estado === 'anulado' ? 'anulado' : 'activo';

        return {
            id: row.id,
            codigoCorto: `OI-${row.id.slice(0, 6).toUpperCase()}`,
            monto: round2(Number(row.monto) || 0),
            descripcion: row.descripcion.trim(),
            estado,
            isfromAdelanto: Boolean(row.isfromAdelanto),
            fechaIso: createdDate.toISOString(),
            fechaFormateada: dateFormatter.format(createdDate),
            horaFormateada: timeFormatter.format(createdDate),
            cajaId: row.cajaId,
            cajaCodigoCorto: `CJ-${row.cajaId.slice(0, 6).toUpperCase()}`,
            cajaEstado: row.cajaEstado ?? null,
            sucursalId: row.sucursalId ?? null,
            sucursalNombre: row.sucursalNombre || 'Sucursal sin asignar',
            sucursalCodigo: row.sucursalCodigo ?? null,
            tipoPagoId: row.tipoPagoId,
            tipoPagoNombre: row.tipoPagoNombre || 'Efectivo',
            registradoPorNombre: row.registradoPorNombre?.trim() || 'Sistema',
            comprobanteId: row.comprobanteId ?? null,
            comprobanteNumero: row.comprobanteNumero ?? null,
            comprobanteCliente: row.comprobanteCliente?.trim() || null,
        };
    });

    const registrosActivos = Number(aggregate?.registrosActivos) || 0;
    const registrosAnulados = Number(aggregate?.registrosAnulados) || 0;
    const montoTotalActivo = round2(Number(aggregate?.montoTotalActivo) || 0);
    const montoAnulado = round2(Number(aggregate?.montoAnulado) || 0);

    const metrics: OtrosIngresosMetrics = {
        totalRegistros: totalCount,
        montoTotalActivo,
        promedioActivo: registrosActivos > 0 ? round2(montoTotalActivo / registrosActivos) : 0,
        registrosActivos,
        registrosAnulados,
        montoAnulado,
    };

    const estadoCounts: OtroIngresoEstadoCounts = {
        all: Number(estadoAgg?.totalAll) || 0,
        activo: Number(estadoAgg?.totalActivo) || 0,
        anulado: Number(estadoAgg?.totalAnulado) || 0,
    };

    return {
        ingresos: rows,
        totalCount,
        currentPage,
        totalPages,
        pageSize: safePageSize,
        metrics,
        estadoCounts,
    };
}
