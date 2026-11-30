import {
    and,
    asc,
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
import { comision } from '@/server/schema/comision';
import { comprobante } from '@/server/schema/comprobante';
import { configuracion } from '@/server/schema/configuracion';
import { sucursal } from '@/server/schema/sucursal';
import { tipoComprobante } from '@/server/schema/tipo-comprobante';
import { tipoPago } from '@/server/schema/tipo-pago';
import { venta } from '@/server/schema/venta';
import type {
    ComisionDiaResumen,
    ComisionVendedorOption,
    ComisionVendedorResumen,
    ComisionVentaRow,
    ComisionVistaModo,
    ComisionesFilters,
    ComisionesMetrics,
} from '@/interfaces/comisiones';

const TIME_ZONE = 'America/Lima';
const LIMA_OFFSET = '-05:00';
const FALLBACK_DEFAULT_RATE = 0.03;

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: TIME_ZONE,
});

const dayHeaderFormatter = new Intl.DateTimeFormat('es-PE', {
    weekday: 'long',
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

const limaIsoDayFormatter = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: TIME_ZONE,
});

function round2(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

/** Normaliza tasas guardadas como decimal (0.03) o porcentaje entero (3 -> 0.03). */
export function normalizeCommissionRate(raw: number | null | undefined): number {
    if (raw === null || raw === undefined || !Number.isFinite(raw) || raw < 0) {
        return FALLBACK_DEFAULT_RATE;
    }
    if (raw > 1) {
        return Math.min(1, Number((raw / 100).toFixed(6)));
    }
    return Math.min(1, Number(raw.toFixed(6)));
}

export function getLimaToday(): {
    year: number;
    month: number;
    day: number;
    isoMonth: string;
    isoDay: string;
} {
    const parts = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: TIME_ZONE,
    }).formatToParts(new Date());

    const year = Number(parts.find((p) => p.type === 'year')?.value || new Date().getFullYear());
    const month = Number(parts.find((p) => p.type === 'month')?.value || 1);
    const day = Number(parts.find((p) => p.type === 'day')?.value || 1);
    const monthStr = month < 10 ? `0${month}` : String(month);
    const dayStr = day < 10 ? `0${day}` : String(day);

    return {
        year,
        month,
        day,
        isoMonth: `${year}-${monthStr}`,
        isoDay: `${year}-${monthStr}-${dayStr}`,
    };
}

export function getDaysInMonth(mesIso: string): number {
    const match = mesIso.match(/^(\d{4})-(\d{2})$/);
    if (!match) return 30;
    const year = Number(match[1]);
    const month = Number(match[2]);
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function buildMonthToDayRange(mesIso: string, hastaDia: number): {
    start: Date;
    end: Date;
    clampedHastaDia: number;
    daysInMonth: number;
} {
    const daysInMonth = getDaysInMonth(mesIso);
    const clampedHastaDia = Math.max(1, Math.min(daysInMonth, Math.floor(hastaDia) || daysInMonth));
    const endDayStr = clampedHastaDia < 10 ? `0${clampedHastaDia}` : String(clampedHastaDia);

    const start = new Date(`${mesIso}-01T00:00:00.000${LIMA_OFFSET}`);
    const end = new Date(`${mesIso}-${endDayStr}T23:59:59.999${LIMA_OFFSET}`);
    return { start, end, clampedHastaDia, daysInMonth };
}

function capitalizeFirst(value: string): string {
    if (!value) return value;
    return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatLimaDayKey(date: Date): string {
    return limaIsoDayFormatter.format(date);
}

function formatLimaMonthKey(date: Date): string {
    return limaIsoDayFormatter.format(date).slice(0, 7);
}

function buildRateSqlExpression(
    customRatesMap: Map<string, number>,
    defaultRate: number
): SQL<number> {
    if (customRatesMap.size === 0) {
        return sql<number>`${defaultRate}::double precision`;
    }

    const whenClauses: SQL[] = [];
    for (const [vendedorId, rate] of customRatesMap.entries()) {
        whenClauses.push(sql`WHEN ${venta.vendedor} = ${vendedorId} THEN ${rate}::double precision`);
    }

    return sql<number>`(CASE ${sql.join(whenClauses, sql` `)} ELSE ${defaultRate}::double precision END)`;
}

function buildWhereConditions(
    filters: ComisionesFilters,
    dateRange: { start: Date; end: Date },
    options?: { excludeVendedor?: boolean }
): SQL | undefined {
    const conditions: SQL[] = [
        gte(venta.createdAt, dateRange.start),
        lte(venta.createdAt, dateRange.end),
    ];

    if (!options?.excludeVendedor && filters.vendedorId && filters.vendedorId !== 'all') {
        conditions.push(eq(venta.vendedor, filters.vendedorId));
    }

    if (filters.sucursalId && filters.sucursalId !== 'all') {
        conditions.push(eq(venta.sucursalId, filters.sucursalId));
    }

    const search = filters.search.trim();
    if (search) {
        const pattern = `%${search}%`;
        conditions.push(
            or(
                ilike(comprobante.numero, pattern),
                ilike(venta.cliente, pattern),
                ilike(comprobante.nombre, pattern),
                ilike(users.name, pattern),
                ilike(venta.id, pattern)
            )!
        );
    }

    return and(...conditions);
}

export interface ComisionesRateConfig {
    defaultRate: number;
    customRatesMap: Map<string, number>;
}

/** Carga liviana solo de tasas vigentes (sin consultar tabla `ventas`). */
export async function getComisionesRateConfig(): Promise<ComisionesRateConfig> {
    const [configRow, customRows] = await Promise.all([
        db
            .select({ comisionVendedor: configuracion.comisionVendedor })
            .from(configuracion)
            .orderBy(desc(configuracion.createdAt))
            .limit(1)
            .then((rows) => rows[0] ?? null),
        db
            .select({
                vendedorId: comision.vendedorId,
                porcentaje: comision.porcentaje,
                createdAt: comision.createdAt,
            })
            .from(comision)
            .orderBy(desc(comision.createdAt)),
    ]);

    const defaultRate = normalizeCommissionRate(
        configRow?.comisionVendedor ?? FALLBACK_DEFAULT_RATE
    );

    const customRatesMap = new Map<string, number>();
    for (const row of customRows) {
        if (row.vendedorId && !customRatesMap.has(row.vendedorId)) {
            customRatesMap.set(row.vendedorId, normalizeCommissionRate(row.porcentaje));
        }
    }

    return { defaultRate, customRatesMap };
}

export interface ComisionesCatalogsResult extends ComisionesRateConfig {
    vendedores: ComisionVendedorOption[];
    availableYears: number[];
    earliestMonthIso: string;
}

/**
 * Carga catálogos acotados al mes solicitado sin escanear el historial completo de ventas.
 * Solo consulta el límite mínimo de fecha (`min(created_at)`) para habilitar paginación de meses anteriores.
 */
export async function getComisionesCatalogs(mesIso: string): Promise<ComisionesCatalogsResult> {
    const monthRange = buildMonthToDayRange(mesIso, getDaysInMonth(mesIso));

    const [rateConfig, allUsers, monthSellers, [dateBounds]] = await Promise.all([
        getComisionesRateConfig(),
        db
            .select({
                id: users.id,
                name: users.name,
                email: users.email,
                role: users.role,
            })
            .from(users)
            .orderBy(asc(users.name)),
        // Solo vendedores con ventas dentro del mes solicitado
        db
            .selectDistinct({ vendedorId: venta.vendedor })
            .from(venta)
            .where(
                and(
                    gte(venta.createdAt, monthRange.start),
                    lte(venta.createdAt, monthRange.end)
                )
            ),
        // Solo fecha más antigua registrada (1 valor escalar) para limitar paginación hacia atrás
        db
            .select({
                minCreatedAt: sql<Date | null>`min(${venta.createdAt})`,
            })
            .from(venta),
    ]);

    const monthSellerIds = new Set(monthSellers.map((s) => s.vendedorId));

    const vendedores: ComisionVendedorOption[] = allUsers
        .filter(
            (u) =>
                u.role === 'saler' ||
                monthSellerIds.has(u.id) ||
                rateConfig.customRatesMap.has(u.id)
        )
        .map((u) => {
            const custom = rateConfig.customRatesMap.get(u.id);
            return {
                id: u.id,
                name: u.name,
                email: u.email,
                role: u.role,
                tasaComision: custom ?? rateConfig.defaultRate,
                origenTasa: custom !== undefined ? 'personalizada' : 'general',
            };
        });

    const today = getLimaToday();
    const earliestMonthIso = dateBounds?.minCreatedAt
        ? formatLimaMonthKey(new Date(dateBounds.minCreatedAt))
        : today.isoMonth;
    const minYear = Math.min(today.year, Number(earliestMonthIso.slice(0, 4)) || today.year);

    const availableYears: number[] = [];
    for (let y = today.year; y >= minYear; y--) {
        availableYears.push(y);
    }

    return {
        ...rateConfig,
        vendedores,
        availableYears,
        earliestMonthIso,
    };
}

/**
 * Consulta liviana que trae ÚNICAMENTE un lote paginado (`LIMIT / OFFSET`) de ventas del mes solicitado.
 * Usada tanto en la carga inicial (primeras 20 del mes) como al pedir más ventas bajo demanda.
 */
export async function getComisionesVentasSlice(
    filters: ComisionesFilters,
    offset: number,
    limit: number,
    rateConfig: ComisionesRateConfig
): Promise<ComisionVentaRow[]> {
    const dateRange = buildMonthToDayRange(filters.mes, filters.hastaDia);
    const whereSql = buildWhereConditions(filters, dateRange);

    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit) || 20));
    const safeOffset = Math.max(0, Math.floor(offset) || 0);

    const rawSales = await db
        .select({
            ventaId: venta.id,
            createdAt: venta.createdAt,
            cliente: venta.cliente,
            total: venta.total,
            saldoPendiente: venta.saldoPendiente,
            pagado: venta.pagado,
            vendedorId: venta.vendedor,
            vendedorNombre: users.name,
            sucursalId: venta.sucursalId,
            sucursalNombre: sucursal.nombre,
            metodoPagoNombre: tipoPago.nombre,
            comprobanteNumero: comprobante.numero,
            comprobanteNombre: comprobante.nombre,
            comprobanteEstado: comprobante.estado,
            tipoReciboNombre: tipoComprobante.nombre,
        })
        .from(venta)
        .innerJoin(sucursal, eq(venta.sucursalId, sucursal.id))
        .innerJoin(tipoPago, eq(venta.metodoPagoId, tipoPago.id))
        .leftJoin(users, eq(venta.vendedor, users.id))
        .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
        .leftJoin(tipoComprobante, eq(comprobante.tipoComprobanteId, tipoComprobante.id))
        .where(whereSql)
        .orderBy(desc(venta.createdAt), desc(venta.id))
        .limit(safeLimit)
        .offset(safeOffset);

    return rawSales.map((row) => {
        const createdDate = new Date(row.createdAt);
        const diaKey = formatLimaDayKey(createdDate);
        const diaNumero = Number(diaKey.slice(8, 10)) || 1;
        const anulado = row.comprobanteEstado === false;
        const totalVenta = round2(Number(row.total) || 0);
        const customRate = rateConfig.customRatesMap.get(row.vendedorId);
        const porcentajeComision = customRate ?? rateConfig.defaultRate;
        const montoComision = anulado ? 0 : round2(totalVenta * porcentajeComision);

        return {
            ventaId: row.ventaId,
            fechaIso: createdDate.toISOString(),
            diaKey,
            diaNumero,
            fechaFormateada: dateFormatter.format(createdDate),
            diaHeaderLabel: capitalizeFirst(dayHeaderFormatter.format(createdDate)),
            horaFormateada: timeFormatter.format(createdDate),
            numeroRecibo: row.comprobanteNumero || `V-${row.ventaId.slice(0, 6).toUpperCase()}`,
            tipoReciboNombre: row.comprobanteNumero
                ? row.tipoReciboNombre || 'Comprobante'
                : 'Sin comprobante',
            vendedorId: row.vendedorId,
            vendedorNombre: row.vendedorNombre || 'Vendedor',
            sucursalId: row.sucursalId,
            sucursalNombre: row.sucursalNombre,
            clienteNombre: (row.comprobanteNombre || row.cliente || 'CLIENTE VARIOS').trim(),
            metodoPagoNombre: row.metodoPagoNombre || 'Efectivo',
            totalVenta,
            saldoPendiente: round2(Number(row.saldoPendiente) || 0),
            pagado: Boolean(row.pagado),
            anulado,
            porcentajeComision,
            origenComision: customRate !== undefined ? 'personalizada' : 'general',
            montoComision,
        };
    });
}

export interface GetComisionesDataResult {
    ventas: ComisionVentaRow[];
    resumenPorDia: ComisionDiaResumen[];
    resumenPorVendedor: ComisionVendedorResumen[];
    metrics: ComisionesMetrics;
    totalCount: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
    clampedHastaDia: number;
    daysInMonth: number;
}

export async function getComisionesData(
    filters: ComisionesFilters,
    requestedPage: number,
    pageSize: number,
    catalogs: ComisionesCatalogsResult,
    vista: ComisionVistaModo = 'detalle'
): Promise<GetComisionesDataResult> {
    const dateRange = buildMonthToDayRange(filters.mes, filters.hastaDia);
    const whereSql = buildWhereConditions(filters, dateRange);
    const whereAllVendorsSql = buildWhereConditions(filters, dateRange, { excludeVendedor: true });

    const rateExpr = buildRateSqlExpression(catalogs.customRatesMap, catalogs.defaultRate);
    const isValidExpr = sql<boolean>`coalesce(${comprobante.estado}, true) = true`;
    const saleCommissionExpr = sql<number>`CASE WHEN ${isValidExpr} THEN round((${venta.total} * ${rateExpr})::numeric, 2)::double precision ELSE 0 END`;
    const limaDayExpr = sql<string>`to_char(${venta.createdAt} AT TIME ZONE 'America/Lima', 'YYYY-MM-DD')`;

    // 1. Solo agrega datos dentro del mes seleccionado hasta `hastaDia` (nunca otros meses)
    const [[aggregate], dailyRowsRaw, vendorRowsRaw] = await Promise.all([
        db
            .select({
                totalVentas: sql<number>`count(*)::int`,
                ventasValidas: sql<number>`count(*) filter (where ${isValidExpr})::int`,
                ventasAnuladas: sql<number>`count(*) filter (where ${comprobante.estado} = false)::int`,
                ventasConSaldo: sql<number>`count(*) filter (where ${isValidExpr} and (${venta.saldoPendiente} > 0.009 or ${venta.pagado} = false))::int`,
                montoTotalVendido: sql<number>`coalesce(sum(case when ${isValidExpr} then ${venta.total} else 0 end), 0)::double precision`,
                totalComisionAPagar: sql<number>`coalesce(sum(${saleCommissionExpr}), 0)::double precision`,
            })
            .from(venta)
            .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
            .leftJoin(users, eq(venta.vendedor, users.id))
            .where(whereSql),
        db
            .select({
                diaKey: limaDayExpr,
                totalVentas: sql<number>`count(*)::int`,
                ventasValidas: sql<number>`count(*) filter (where ${isValidExpr})::int`,
                ventasAnuladas: sql<number>`count(*) filter (where ${comprobante.estado} = false)::int`,
                vendedoresCount: sql<number>`count(distinct ${venta.vendedor})::int`,
                montoVendido: sql<number>`coalesce(sum(case when ${isValidExpr} then ${venta.total} else 0 end), 0)::double precision`,
                montoComision: sql<number>`coalesce(sum(${saleCommissionExpr}), 0)::double precision`,
            })
            .from(venta)
            .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
            .leftJoin(users, eq(venta.vendedor, users.id))
            .where(whereSql)
            .groupBy(limaDayExpr)
            .orderBy(desc(limaDayExpr)),
        db
            .select({
                vendedorId: venta.vendedor,
                vendedorNombre: users.name,
                totalVentas: sql<number>`count(*)::int`,
                ventasValidas: sql<number>`count(*) filter (where ${isValidExpr})::int`,
                ventasAnuladas: sql<number>`count(*) filter (where ${comprobante.estado} = false)::int`,
                ventasConSaldo: sql<number>`count(*) filter (where ${isValidExpr} and (${venta.saldoPendiente} > 0.009 or ${venta.pagado} = false))::int`,
                montoVendido: sql<number>`coalesce(sum(case when ${isValidExpr} then ${venta.total} else 0 end), 0)::double precision`,
                totalAPagar: sql<number>`coalesce(sum(${saleCommissionExpr}), 0)::double precision`,
            })
            .from(venta)
            .leftJoin(comprobante, eq(venta.comprobanteId, comprobante.id))
            .leftJoin(users, eq(venta.vendedor, users.id))
            .where(whereAllVendorsSql)
            .groupBy(venta.vendedor, users.name)
            .orderBy(desc(sql`coalesce(sum(${saleCommissionExpr}), 0)`)),
    ]);

    const totalCount = Number(aggregate?.totalVentas) || 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const currentPage = Math.max(1, Math.min(requestedPage, totalPages));
    const offset = (currentPage - 1) * pageSize;

    // 2. Traer solo el lote solicitado (20 filas) y omitirlo por completo en modo resumen diario
    const ventas =
        vista === 'detalle' && totalCount > 0
            ? await getComisionesVentasSlice(filters, offset, pageSize, catalogs)
            : [];

    const resumenPorDia: ComisionDiaResumen[] = dailyRowsRaw.map((d) => {
        const noonDate = new Date(`${d.diaKey}T12:00:00${LIMA_OFFSET}`);
        const montoVendido = round2(Number(d.montoVendido) || 0);
        const montoComision = round2(Number(d.montoComision) || 0);
        return {
            diaKey: d.diaKey,
            diaNumero: Number(d.diaKey.slice(8, 10)) || 1,
            fechaFormateada: dateFormatter.format(noonDate),
            diaHeaderLabel: capitalizeFirst(dayHeaderFormatter.format(noonDate)),
            totalVentas: Number(d.totalVentas) || 0,
            ventasValidas: Number(d.ventasValidas) || 0,
            ventasAnuladas: Number(d.ventasAnuladas) || 0,
            vendedoresCount: Number(d.vendedoresCount) || 0,
            montoVendido,
            montoComision,
            tasaPromedio: montoVendido > 0 ? montoComision / montoVendido : 0,
        };
    });

    const resumenPorVendedor: ComisionVendedorResumen[] = vendorRowsRaw.map((v) => {
        const customRate = catalogs.customRatesMap.get(v.vendedorId);
        return {
            vendedorId: v.vendedorId,
            vendedorNombre: v.vendedorNombre || 'Vendedor',
            tasaComision: customRate ?? catalogs.defaultRate,
            origenTasa: customRate !== undefined ? 'personalizada' : 'general',
            totalVentas: Number(v.totalVentas) || 0,
            ventasValidas: Number(v.ventasValidas) || 0,
            ventasAnuladas: Number(v.ventasAnuladas) || 0,
            ventasConSaldo: Number(v.ventasConSaldo) || 0,
            montoVendido: round2(Number(v.montoVendido) || 0),
            totalAPagar: round2(Number(v.totalAPagar) || 0),
        };
    });

    const montoTotalVendido = round2(Number(aggregate?.montoTotalVendido) || 0);
    const totalComisionAPagar = round2(Number(aggregate?.totalComisionAPagar) || 0);
    const diasConVentas = resumenPorDia.length;

    const metrics: ComisionesMetrics = {
        totalVentas: totalCount,
        ventasValidas: Number(aggregate?.ventasValidas) || 0,
        ventasAnuladas: Number(aggregate?.ventasAnuladas) || 0,
        ventasConSaldo: Number(aggregate?.ventasConSaldo) || 0,
        montoTotalVendido,
        totalComisionAPagar,
        comisionPromedioDiaria: diasConVentas > 0 ? round2(totalComisionAPagar / diasConVentas) : 0,
        diasConVentas,
        tasaEfectivaPromedio:
            montoTotalVendido > 0 ? totalComisionAPagar / montoTotalVendido : catalogs.defaultRate,
    };

    return {
        ventas,
        resumenPorDia,
        resumenPorVendedor,
        metrics,
        totalCount,
        currentPage,
        totalPages,
        pageSize,
        clampedHastaDia: dateRange.clampedHastaDia,
        daysInMonth: dateRange.daysInMonth,
    };
}

export async function getComisionesForCsvExport(
    filters: ComisionesFilters,
    rateConfig: ComisionesRateConfig,
    limit = 5000
): Promise<ComisionVentaRow[]> {
    return getComisionesVentasSlice(filters, 0, limit, rateConfig);
}
