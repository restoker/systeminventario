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
import { egresos } from '@/server/schema/egreso';
import { sucursal } from '@/server/schema/sucursal';
import type {
    EgresoCajaAbiertaOption,
    EgresoEstado,
    EgresoMotivo,
    EgresoRow,
    EgresosFilters,
    EgresosMetrics,
    EgresosPaginatedResponse,
    EgresoTipoDocumento,
} from '@/interfaces/egresos';

export const EGRESOS_PAGE_SIZE = 15;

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

const MOTIVO_LABELS: Record<EgresoMotivo, string> = {
    compras: 'Compras',
    servicios: 'Servicios',
    remuneracion: 'Remuneración',
    administrativo: 'Administrativo',
    comision: 'Comisión',
    otros: 'Otros',
};

const TIPO_DOC_LABELS: Record<EgresoTipoDocumento, string> = {
    ticket: 'Ticket',
    boleta: 'Boleta',
    factura: 'Factura',
    cheque: 'Cheque',
    'sin comprobante': 'Sin comprobante',
};

function round2(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

function formatComprobanteRef(
    serie: string | null | undefined,
    numero: string | null | undefined
): string | null {
    const s = serie?.trim() || '';
    const n = numero?.trim() || '';
    if (s && n) {
        if (n.startsWith(`${s}-`)) return n;
        return `${s}-${n}`;
    }
    if (n) return n;
    if (s) return s;
    return null;
}

export function normalizeEgresoFechaParam(value: string | undefined | null): string {
    const trimmed = value?.trim() || '';
    return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(trimmed) ? trimmed : '';
}

export function normalizeEgresoMesParam(value: string | undefined | null): string {
    const trimmed = value?.trim() || '';
    if (/^(0[1-9]|1[0-2])$/.test(trimmed)) return trimmed;
    if (/^[1-9]$/.test(trimmed)) return `0${trimmed}`;
    return '';
}

export function normalizeEgresoAnioParam(value: string | undefined | null): string {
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
    const lastDayStr = lastDay < 10 ? `0${lastDay}` : String(lastDay);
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

function buildWhereConditions(filters: EgresosFilters): SQL | undefined {
    const conditions: SQL[] = [];
    const effectiveDate = sql`coalesce(${egresos.fecha}, ${egresos.createdAt})`;

    if (filters.sucursalId && filters.sucursalId !== 'all') {
        conditions.push(eq(caja.sucursalId, filters.sucursalId));
    }

    if (filters.fecha) {
        const range = parseDayRange(filters.fecha);
        if (range) {
            conditions.push(gte(effectiveDate, range.start));
            conditions.push(lte(effectiveDate, range.end));
        }
    } else if (filters.anio && filters.mes) {
        const range = parseMonthRange(filters.anio, filters.mes);
        if (range) {
            conditions.push(gte(effectiveDate, range.start));
            conditions.push(lte(effectiveDate, range.end));
        }
    } else if (filters.anio) {
        const range = parseYearRange(filters.anio);
        if (range) {
            conditions.push(gte(effectiveDate, range.start));
            conditions.push(lte(effectiveDate, range.end));
        }
    } else if (filters.mes) {
        const monthNum = Number(filters.mes);
        if (Number.isFinite(monthNum) && monthNum >= 1 && monthNum <= 12) {
            conditions.push(
                sql`extract(month from (${effectiveDate} AT TIME ZONE 'America/Lima'))::int = ${monthNum}`
            );
        }
    }

    if (filters.motivo && filters.motivo !== 'all') {
        conditions.push(eq(egresos.motivo, filters.motivo));
    }

    if (filters.estado && filters.estado !== 'all') {
        conditions.push(eq(egresos.estado, filters.estado));
    }

    const search = filters.search.trim();
    if (search) {
        const pattern = `%${search}%`;
        conditions.push(
            or(
                ilike(egresos.descripcion, pattern),
                ilike(egresos.serie, pattern),
                ilike(egresos.numero, pattern),
                ilike(users.name, pattern),
                ilike(sucursal.nombre, pattern),
                ilike(egresos.id, pattern)
            )!
        );
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function getEgresosCatalogs(scopedSucursalId?: string | null): Promise<{
    availableYears: number[];
    cajasAbiertas: EgresoCajaAbiertaOption[];
}> {
    const [yearsRows, openCajasRows] = await Promise.all([
        db
            .selectDistinct({
                year: sql<number>`extract(year from (coalesce(${egresos.fecha}, ${egresos.createdAt}) AT TIME ZONE 'America/Lima'))::int`,
            })
            .from(egresos),
        db
            .select({
                id: caja.id,
                sucursalId: sucursal.id,
                sucursalNombre: sucursal.nombre,
                sucursalCodigo: sucursal.codigo,
            })
            .from(caja)
            .innerJoin(sucursal, eq(caja.sucursalId, sucursal.id))
            .where(
                scopedSucursalId
                    ? and(eq(caja.estado, 'abierto'), eq(caja.sucursalId, scopedSucursalId))
                    : eq(caja.estado, 'abierto')
            )
            .orderBy(asc(sucursal.nombre), desc(caja.fechaApertura)),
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
        availableYears: Array.from(yearSet).sort((a, b) => b - a),
        cajasAbiertas: openCajasRows,
    };
}

export async function getEgresosPaginated(
    filters: EgresosFilters,
    requestedPage: number,
    pageSize: number = EGRESOS_PAGE_SIZE
): Promise<EgresosPaginatedResponse> {
    const safePageSize = Math.max(1, Math.min(50, pageSize));
    const whereSql = buildWhereConditions(filters);

    // 1. Métricas agregadas en PostgreSQL sin cargar filas completas en memoria
    const [aggregate] = await db
        .select({
            totalCount: count(),
            montoTotalActivo: sql<number>`coalesce(sum(case when ${egresos.estado} = 'activo' then ${egresos.monto} else 0 end), 0)::float`,
            montoCompras: sql<number>`coalesce(sum(case when ${egresos.estado} = 'activo' and ${egresos.motivo} = 'compras' then ${egresos.monto} else 0 end), 0)::float`,
            montoOtrosEgresos: sql<number>`coalesce(sum(case when ${egresos.estado} = 'activo' and ${egresos.motivo} <> 'compras' then ${egresos.monto} else 0 end), 0)::float`,
            registrosActivos: sql<number>`count(*) filter (where ${egresos.estado} = 'activo')::int`,
            registrosAnulados: sql<number>`count(*) filter (where ${egresos.estado} = 'anulado')::int`,
            montoAnulado: sql<number>`coalesce(sum(case when ${egresos.estado} = 'anulado' then ${egresos.monto} else 0 end), 0)::float`,
        })
        .from(egresos)
        .innerJoin(caja, eq(egresos.cajaId, caja.id))
        .innerJoin(sucursal, eq(caja.sucursalId, sucursal.id))
        .leftJoin(users, eq(egresos.createdByUserId, users.id))
        .where(whereSql);

    const totalCount = Number(aggregate?.totalCount) || 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / safePageSize));
    const currentPage = Math.max(1, Math.min(requestedPage, totalPages));
    const offset = (currentPage - 1) * safePageSize;

    // 2. Consulta paginada estrictamente de 15 en 15
    const rawRows =
        totalCount > 0
            ? await db
                  .select({
                      id: egresos.id,
                      tipoDocumento: egresos.tipoDocumento,
                      motivo: egresos.motivo,
                      serie: egresos.serie,
                      numero: egresos.numero,
                      fecha: egresos.fecha,
                      createdAt: egresos.createdAt,
                      descripcion: egresos.descripcion,
                      monto: egresos.monto,
                      estado: egresos.estado,
                      cajaId: egresos.cajaId,
                      sucursalId: sucursal.id,
                      sucursalNombre: sucursal.nombre,
                      sucursalCodigo: sucursal.codigo,
                      registradoPorNombre: users.name,
                  })
                  .from(egresos)
                  .innerJoin(caja, eq(egresos.cajaId, caja.id))
                  .innerJoin(sucursal, eq(caja.sucursalId, sucursal.id))
                  .leftJoin(users, eq(egresos.createdByUserId, users.id))
                  .where(whereSql)
                  .orderBy(desc(sql`coalesce(${egresos.fecha}, ${egresos.createdAt})`), desc(egresos.createdAt), desc(egresos.id))
                  .limit(safePageSize)
                  .offset(offset)
            : [];

    const rows: EgresoRow[] = rawRows.map((row) => {
        const dt = new Date(row.fecha ?? row.createdAt ?? new Date());
        const tipoDoc: EgresoTipoDocumento = row.tipoDocumento ?? 'sin comprobante';
        const motivo: EgresoMotivo = row.motivo;
        const estado: EgresoEstado = row.estado === 'anulado' ? 'anulado' : 'activo';

        return {
            id: row.id,
            codigoCorto: `EG-${row.id.slice(0, 6).toUpperCase()}`,
            tipoDocumento: tipoDoc,
            tipoDocumentoLabel: TIPO_DOC_LABELS[tipoDoc] ?? 'Sin comprobante',
            motivo,
            motivoLabel: MOTIVO_LABELS[motivo] ?? 'Otros',
            serie: row.serie?.trim() || null,
            numero: row.numero?.trim() || null,
            comprobanteRef: formatComprobanteRef(row.serie, row.numero),
            descripcion: row.descripcion.trim(),
            monto: round2(Number(row.monto) || 0),
            estado,
            fechaIso: dt.toISOString(),
            fechaFormateada: dateFormatter.format(dt),
            horaFormateada: timeFormatter.format(dt),
            cajaId: row.cajaId,
            sucursalId: row.sucursalId,
            sucursalNombre: row.sucursalNombre,
            sucursalCodigo: row.sucursalCodigo,
            registradoPorNombre: row.registradoPorNombre?.trim() || 'Sistema',
        };
    });

    const metrics: EgresosMetrics = {
        totalRegistros: totalCount,
        montoTotalActivo: round2(Number(aggregate?.montoTotalActivo) || 0),
        montoCompras: round2(Number(aggregate?.montoCompras) || 0),
        montoOtrosEgresos: round2(Number(aggregate?.montoOtrosEgresos) || 0),
        registrosActivos: Number(aggregate?.registrosActivos) || 0,
        registrosAnulados: Number(aggregate?.registrosAnulados) || 0,
        montoAnulado: round2(Number(aggregate?.montoAnulado) || 0),
    };

    return {
        egresos: rows,
        totalCount,
        currentPage,
        totalPages,
        pageSize: safePageSize,
        hasNextPage: currentPage < totalPages,
        hasPreviousPage: currentPage > 1,
        metrics,
    };
}
