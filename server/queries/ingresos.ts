import { and, eq, gte, lte, sql, type SQL } from 'drizzle-orm';

import db from '@/server';
import { caja } from '@/server/schema/caja';
import { comprobante } from '@/server/schema/comprobante';
import { ingresos } from '@/server/schema/ingreso';
import { tipoComprobante } from '@/server/schema/tipo-comprobante';
import { tipoPago } from '@/server/schema/tipo-pago';
import type {
    IngresosDiaRow,
    IngresosMensualesData,
    IngresosMesTotals,
} from '@/interfaces/ingresos';

const TIME_ZONE = 'America/Lima';
const LIMA_OFFSET = '-05:00';

const SHORT_MONTHS = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
] as const;

const WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;

function toTwoDigits(value: number): string {
    return value < 10 ? `0${value}` : String(value);
}

function round2(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

function normalizeText(value: string | null | undefined): string {
    if (!value) return '';
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
}

export function getLimaToday(): {
    year: number;
    month: number;
    day: number;
    isoDate: string;
    isoMonth: string;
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

    return {
        year,
        month,
        day,
        isoDate: `${year}-${toTwoDigits(month)}-${toTwoDigits(day)}`,
        isoMonth: `${year}-${toTwoDigits(month)}`,
    };
}

export function normalizeIngresosMesParam(
    value: string | undefined | null,
    fallbackIsoMonth: string
): string {
    const trimmed = value?.trim() || '';
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed) ? trimmed : fallbackIsoMonth;
}

function getDaysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function classifyPaymentChannel(
    tipoPagoNombre: string
): 'yape' | 'plin' | 'tarjeta' | 'deposito' | 'efectivo' {
    const norm = normalizeText(tipoPagoNombre);
    if (norm.includes('yape')) return 'yape';
    if (norm.includes('plin')) return 'plin';
    if (norm.includes('tarjeta')) return 'tarjeta';
    if (norm.includes('deposito') || norm.includes('transferencia')) return 'deposito';
    return 'efectivo';
}

function isBoletaOrFactura(
    comprobanteId: string | null,
    tipoCompNombre: string | null,
    tipoCompSunat: string | null
): boolean {
    if (!comprobanteId) return false;
    const combined = `${normalizeText(tipoCompNombre)} ${normalizeText(tipoCompSunat)}`;
    return combined.includes('boleta') || combined.includes('factura');
}

export async function getIngresosAvailableYears(): Promise<number[]> {
    const today = getLimaToday();
    const rows = await db
        .selectDistinct({
            year: sql<number>`extract(year from (${ingresos.createdAt} AT TIME ZONE 'America/Lima'))::int`,
        })
        .from(ingresos)
        .where(eq(ingresos.estado, 'activo'));

    const yearSet = new Set<number>([today.year]);
    for (const row of rows) {
        if (Number.isFinite(row.year) && row.year >= 2000 && row.year <= 2100) {
            yearSet.add(row.year);
        }
    }

    return Array.from(yearSet).sort((a, b) => b - a);
}

export async function getIngresosDiariosMes(
    mesIso: string,
    sucursalId: string = 'all'
): Promise<IngresosMensualesData> {
    const today = getLimaToday();
    const validMes = normalizeIngresosMesParam(mesIso, today.isoMonth);
    const [yearStr, monthStr] = validMes.split('-');
    const anio = Number(yearStr);
    const mesNumero = Number(monthStr);
    const daysInMonth = getDaysInMonth(anio, mesNumero);

    const start = new Date(`${yearStr}-${monthStr}-01T00:00:00.000${LIMA_OFFSET}`);
    const end = new Date(
        `${yearStr}-${monthStr}-${toTwoDigits(daysInMonth)}T23:59:59.999${LIMA_OFFSET}`
    );

    const conditions: SQL[] = [
        eq(ingresos.estado, 'activo'),
        gte(ingresos.createdAt, start),
        lte(ingresos.createdAt, end),
        sql`coalesce(${comprobante.estado}, true) = true`,
    ];

    if (sucursalId && sucursalId !== 'all') {
        conditions.push(eq(caja.sucursalId, sucursalId));
    }

    // Agregación en PostgreSQL por día (zona America/Lima), método de pago y tipo de comprobante
    const aggregatedRows = await db
        .select({
            dia: sql<number>`extract(day from (${ingresos.createdAt} AT TIME ZONE 'America/Lima'))::int`,
            tipoPagoNombre: tipoPago.nombre,
            hasComprobante: sql<boolean>`(${ingresos.comprobanteId} is not null)`,
            tipoComprobanteNombre: tipoComprobante.nombre,
            tipoComprobanteSunat: tipoComprobante.nombreSunat,
            monto: sql<number>`coalesce(sum(${ingresos.monto}), 0)::float`,
            operaciones: sql<number>`count(*)::int`,
        })
        .from(ingresos)
        .innerJoin(caja, eq(ingresos.cajaId, caja.id))
        .innerJoin(tipoPago, eq(ingresos.tipoPagoId, tipoPago.id))
        .leftJoin(comprobante, eq(ingresos.comprobanteId, comprobante.id))
        .leftJoin(tipoComprobante, eq(comprobante.tipoComprobanteId, tipoComprobante.id))
        .where(and(...conditions))
        .groupBy(
            sql`extract(day from (${ingresos.createdAt} AT TIME ZONE 'America/Lima'))::int`,
            tipoPago.nombre,
            sql`(${ingresos.comprobanteId} is not null)`,
            tipoComprobante.nombre,
            tipoComprobante.nombreSunat
        );

    const monthShort = SHORT_MONTHS[mesNumero - 1] ?? monthStr;

    // Inicializar todos los días del mes seleccionado (1..daysInMonth)
    const rowsByDay = new Map<number, IngresosDiaRow>();
    for (let day = 1; day <= daysInMonth; day += 1) {
        const dayStr = toTwoDigits(day);
        const fechaIso = `${yearStr}-${monthStr}-${dayStr}`;
        const weekdayIdx = new Date(Date.UTC(anio, mesNumero - 1, day, 12, 0, 0)).getUTCDay();

        rowsByDay.set(day, {
            dia: day,
            fechaIso,
            fechaCorta: `${dayStr} ${monthShort}`,
            diaSemana: WEEKDAYS_SHORT[weekdayIdx] ?? '',
            esHoy: fechaIso === today.isoDate,
            yape: 0,
            plin: 0,
            tarjeta: 0,
            deposito: 0,
            totalVirtual: 0,
            efectivo: 0,
            conBoletaFactura: 0,
            sinBoletaFactura: 0,
            totalGeneral: 0,
            operacionesCount: 0,
        });
    }

    for (const entry of aggregatedRows) {
        const dayNum = Number(entry.dia);
        const row = rowsByDay.get(dayNum);
        if (!row) continue;

        const monto = Number(entry.monto) || 0;
        const ops = Number(entry.operaciones) || 0;
        const channel = classifyPaymentChannel(entry.tipoPagoNombre);

        if (channel === 'yape') {
            row.yape += monto;
        } else if (channel === 'plin') {
            row.plin += monto;
        } else if (channel === 'tarjeta') {
            row.tarjeta += monto;
        } else if (channel === 'deposito') {
            row.deposito += monto;
        } else {
            row.efectivo += monto;
        }

        const esFiscal = isBoletaOrFactura(
            entry.hasComprobante ? 'present' : null,
            entry.tipoComprobanteNombre,
            entry.tipoComprobanteSunat
        );
        if (esFiscal) {
            row.conBoletaFactura += monto;
        } else {
            row.sinBoletaFactura += monto;
        }

        row.operacionesCount += ops;
    }

    const totals: IngresosMesTotals = {
        yape: 0,
        plin: 0,
        tarjeta: 0,
        deposito: 0,
        totalVirtual: 0,
        efectivo: 0,
        conBoletaFactura: 0,
        sinBoletaFactura: 0,
        totalGeneral: 0,
        operacionesCount: 0,
        diasConMovimiento: 0,
    };

    const rows: IngresosDiaRow[] = [];
    for (let day = 1; day <= daysInMonth; day += 1) {
        const row = rowsByDay.get(day)!;
        row.yape = round2(row.yape);
        row.plin = round2(row.plin);
        row.tarjeta = round2(row.tarjeta);
        row.deposito = round2(row.deposito);
        row.totalVirtual = round2(row.yape + row.plin + row.tarjeta + row.deposito);
        row.efectivo = round2(row.efectivo);
        row.conBoletaFactura = round2(row.conBoletaFactura);
        row.sinBoletaFactura = round2(row.sinBoletaFactura);
        row.totalGeneral = round2(row.totalVirtual + row.efectivo);

        totals.yape += row.yape;
        totals.plin += row.plin;
        totals.tarjeta += row.tarjeta;
        totals.deposito += row.deposito;
        totals.totalVirtual += row.totalVirtual;
        totals.efectivo += row.efectivo;
        totals.conBoletaFactura += row.conBoletaFactura;
        totals.sinBoletaFactura += row.sinBoletaFactura;
        totals.totalGeneral += row.totalGeneral;
        totals.operacionesCount += row.operacionesCount;
        if (row.operacionesCount > 0 || row.totalGeneral > 0) {
            totals.diasConMovimiento += 1;
        }

        rows.push(row);
    }

    totals.yape = round2(totals.yape);
    totals.plin = round2(totals.plin);
    totals.tarjeta = round2(totals.tarjeta);
    totals.deposito = round2(totals.deposito);
    totals.totalVirtual = round2(totals.yape + totals.plin + totals.tarjeta + totals.deposito);
    totals.efectivo = round2(totals.efectivo);
    totals.conBoletaFactura = round2(totals.conBoletaFactura);
    totals.sinBoletaFactura = round2(totals.sinBoletaFactura);
    totals.totalGeneral = round2(totals.totalVirtual + totals.efectivo);

    return {
        mes: validMes,
        anio,
        mesNumero,
        daysInMonth,
        sucursalId,
        rows,
        totals,
    };
}
