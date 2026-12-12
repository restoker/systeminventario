import {
    and,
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
import { alias } from 'drizzle-orm/pg-core';

import db from '@/server';
import { users } from '@/server/schema/auth-schema';
import { products } from '@/server/schema/products';
import { sucursal } from '@/server/schema/sucursal';
import { traslado, trasladoDetalle } from '@/server/schema/traslado';
import { unidades } from '@/server/schema/unidad';
import type {
    TrasladoDetalleData,
    TrasladoEstado,
    TrasladoRow,
    TrasladosFilters,
    TrasladosListResponse,
    TrasladosMetrics,
} from '@/interfaces/traslados';

export const TRASLADOS_PAGE_SIZE = 15;
const DATE_FILTER_MAX_ROWS = 500;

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

const dateTimeFormatter = new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: TIME_ZONE,
});

const sucursalOrigen = alias(sucursal, 'sucursal_origen');
const sucursalDestino = alias(sucursal, 'sucursal_destino');
const usuarioCreador = alias(users, 'usuario_creador');
const usuarioReceptor = alias(users, 'usuario_receptor');

function toTwoDigits(value: number): string {
    return value < 10 ? `0${value}` : String(value);
}

export function getTrasladosLimaToday(): {
    year: number;
    month: number;
    day: number;
    isoDate: string;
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
    };
}

export function normalizeTrasladoFechaParam(value: string | undefined | null): string {
    const trimmed = value?.trim() || '';
    return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(trimmed) ? trimmed : '';
}

export function normalizeTrasladoDiaParam(value: string | undefined | null): string {
    const trimmed = value?.trim() || '';
    if (/^(0[1-9]|[12]\d|3[01])$/.test(trimmed)) return trimmed;
    if (/^[1-9]$/.test(trimmed)) return `0${trimmed}`;
    return '';
}

export function normalizeTrasladoMesParam(value: string | undefined | null): string {
    const trimmed = value?.trim() || '';
    if (/^(0[1-9]|1[0-2])$/.test(trimmed)) return trimmed;
    if (/^[1-9]$/.test(trimmed)) return `0${trimmed}`;
    return '';
}

export function normalizeTrasladoAnioParam(value: string | undefined | null): string {
    const trimmed = value?.trim() || '';
    if (!/^\d{4}$/.test(trimmed)) return '';
    const num = Number(trimmed);
    return num >= 2000 && num <= 2100 ? trimmed : '';
}

function parseExactDayRange(fechaIso: string): { start: Date; end: Date } | null {
    const match = fechaIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
        return null;
    }

    const lastDayOfMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (day > lastDayOfMonth) return null;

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
    const start = new Date(`${yearStr}-${monthStr}-01T00:00:00.000${LIMA_OFFSET}`);
    const end = new Date(
        `${yearStr}-${monthStr}-${toTwoDigits(lastDay)}T23:59:59.999${LIMA_OFFSET}`
    );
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

export function hasTrasladoDateFilter(filters: TrasladosFilters): boolean {
    return Boolean(filters.fecha || filters.dia || filters.mes || filters.anio);
}

function buildWhereConditions(
    filters: TrasladosFilters,
    scopedSucursalId?: string | null
): SQL | undefined {
    const conditions: SQL[] = [];
    const effectiveDate = traslado.fechaTraslado;

    if (scopedSucursalId) {
        conditions.push(
            or(
                eq(traslado.sucursalOrigenId, scopedSucursalId),
                eq(traslado.sucursalDestinoId, scopedSucursalId)
            )!
        );
    }

    // Filtro temporal: Fecha exacta > (Año/Mes/Día combinados o independientes)
    if (filters.fecha) {
        const range = parseExactDayRange(filters.fecha);
        if (range) {
            conditions.push(gte(effectiveDate, range.start));
            conditions.push(lte(effectiveDate, range.end));
        }
    } else if (filters.anio && filters.mes && filters.dia) {
        const range = parseExactDayRange(`${filters.anio}-${filters.mes}-${filters.dia}`);
        if (range) {
            conditions.push(gte(effectiveDate, range.start));
            conditions.push(lte(effectiveDate, range.end));
        } else {
            // Fecha imposible (ej. 31 de febrero): fuerza 0 resultados sin error SQL
            conditions.push(sql`1 = 0`);
        }
    } else if (filters.anio && filters.mes) {
        const range = parseMonthRange(filters.anio, filters.mes);
        if (range) {
            conditions.push(gte(effectiveDate, range.start));
            conditions.push(lte(effectiveDate, range.end));
        }
    } else {
        if (filters.anio) {
            const range = parseYearRange(filters.anio);
            if (range) {
                conditions.push(gte(effectiveDate, range.start));
                conditions.push(lte(effectiveDate, range.end));
            }
        }
        if (filters.mes) {
            const monthNum = Number(filters.mes);
            if (Number.isFinite(monthNum) && monthNum >= 1 && monthNum <= 12) {
                conditions.push(
                    sql`extract(month from (${effectiveDate} AT TIME ZONE 'America/Lima'))::int = ${monthNum}`
                );
            }
        }
        if (filters.dia) {
            const dayNum = Number(filters.dia);
            if (Number.isFinite(dayNum) && dayNum >= 1 && dayNum <= 31) {
                conditions.push(
                    sql`extract(day from (${effectiveDate} AT TIME ZONE 'America/Lima'))::int = ${dayNum}`
                );
            }
        }
    }

    if (filters.estado && filters.estado !== 'all') {
        conditions.push(eq(traslado.estado, filters.estado));
    }

    const search = filters.search.trim();
    if (search) {
        const pattern = `%${search}%`;
        conditions.push(
            or(
                ilike(traslado.codigo, pattern),
                ilike(traslado.motivo, pattern),
                ilike(traslado.observacion, pattern),
                ilike(sucursalOrigen.nombre, pattern),
                ilike(sucursalDestino.nombre, pattern),
                ilike(usuarioCreador.name, pattern),
                ilike(usuarioReceptor.name, pattern)
            )!
        );
    }

    return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function getTrasladosAvailableYears(): Promise<number[]> {
    const today = getTrasladosLimaToday();
    const rows = await db
        .selectDistinct({
            year: sql<number>`extract(year from (${traslado.fechaTraslado} AT TIME ZONE 'America/Lima'))::int`,
        })
        .from(traslado);

    const yearSet = new Set<number>([today.year]);
    for (const row of rows) {
        if (Number.isFinite(row.year) && row.year >= 2000 && row.year <= 2100) {
            yearSet.add(row.year);
        }
    }

    return Array.from(yearSet).sort((a, b) => b - a);
}

export async function getTrasladosList(
    filters: TrasladosFilters,
    requestedPage: number,
    scopedSucursalId?: string | null,
    pageSize: number = TRASLADOS_PAGE_SIZE
): Promise<TrasladosListResponse> {
    const safePageSize = Math.max(1, Math.min(50, pageSize));
    const isDateFiltered = hasTrasladoDateFilter(filters);
    const whereSql = buildWhereConditions(filters, scopedSucursalId);

    // 1. Métricas SQL agregadas (nunca trae todas las filas a memoria)
    const [[aggregate], [unidadesAgg]] = await Promise.all([
        db
            .select({
                totalCount: count(),
                recibidos: sql<number>`count(*) filter (where ${traslado.estado} = 'recibido')::int`,
                pendientes: sql<number>`count(*) filter (where ${traslado.estado} = 'pendiente')::int`,
                parciales: sql<number>`count(*) filter (where ${traslado.estado} = 'recibido_parcial')::int`,
                cancelados: sql<number>`count(*) filter (where ${traslado.estado} = 'cancelado')::int`,
            })
            .from(traslado)
            .innerJoin(sucursalOrigen, eq(traslado.sucursalOrigenId, sucursalOrigen.id))
            .innerJoin(sucursalDestino, eq(traslado.sucursalDestinoId, sucursalDestino.id))
            .innerJoin(usuarioCreador, eq(traslado.creadoPorId, usuarioCreador.id))
            .leftJoin(usuarioReceptor, eq(traslado.recibidoPorId, usuarioReceptor.id))
            .where(whereSql),
        db
            .select({
                totalUnidades: sql<number>`coalesce(sum(${trasladoDetalle.cantidadEnviada}), 0)::int`,
            })
            .from(trasladoDetalle)
            .innerJoin(traslado, eq(trasladoDetalle.trasladoId, traslado.id))
            .innerJoin(sucursalOrigen, eq(traslado.sucursalOrigenId, sucursalOrigen.id))
            .innerJoin(sucursalDestino, eq(traslado.sucursalDestinoId, sucursalDestino.id))
            .innerJoin(usuarioCreador, eq(traslado.creadoPorId, usuarioCreador.id))
            .leftJoin(usuarioReceptor, eq(traslado.recibidoPorId, usuarioReceptor.id))
            .where(whereSql),
    ]);

    const totalCount = Number(aggregate?.totalCount) || 0;

    // Sin filtro de fecha: paginación estricta de los 15 últimos (LIMIT 15 OFFSET ...).
    // Con filtro de fecha/día/mes: devuelve todos los traslados del periodo filtrado (límite seguro).
    const totalPages = isDateFiltered
        ? 1
        : Math.max(1, Math.ceil(totalCount / safePageSize));
    const currentPage = isDateFiltered
        ? 1
        : Math.max(1, Math.min(requestedPage, totalPages));
    const queryLimit = isDateFiltered ? DATE_FILTER_MAX_ROWS : safePageSize;
    const queryOffset = isDateFiltered ? 0 : (currentPage - 1) * safePageSize;

    const rawRows =
        totalCount > 0
            ? await db
                  .select({
                      id: traslado.id,
                      codigo: traslado.codigo,
                      fechaTraslado: traslado.fechaTraslado,
                      estado: traslado.estado,
                      motivo: traslado.motivo,
                      observacion: traslado.observacion,
                      sucursalOrigenId: sucursalOrigen.id,
                      sucursalOrigenNombre: sucursalOrigen.nombre,
                      sucursalOrigenCodigo: sucursalOrigen.codigo,
                      sucursalDestinoId: sucursalDestino.id,
                      sucursalDestinoNombre: sucursalDestino.nombre,
                      sucursalDestinoCodigo: sucursalDestino.codigo,
                      creadoPorNombre: usuarioCreador.name,
                      recibidoPorNombre: usuarioReceptor.name,
                      fechaEnvio: traslado.fechaEnvio,
                      fechaRecepcion: traslado.fechaRecepcion,
                  })
                  .from(traslado)
                  .innerJoin(sucursalOrigen, eq(traslado.sucursalOrigenId, sucursalOrigen.id))
                  .innerJoin(sucursalDestino, eq(traslado.sucursalDestinoId, sucursalDestino.id))
                  .innerJoin(usuarioCreador, eq(traslado.creadoPorId, usuarioCreador.id))
                  .leftJoin(usuarioReceptor, eq(traslado.recibidoPorId, usuarioReceptor.id))
                  .where(whereSql)
                  .orderBy(desc(traslado.fechaTraslado), desc(traslado.createdAt), desc(traslado.id))
                  .limit(queryLimit)
                  .offset(queryOffset)
            : [];

    // Resumen de productos únicamente para los traslados obtenidos en esta página/consulta
    const fetchedIds = rawRows.map((r) => r.id);
    const itemsMap = new Map<
        string,
        {
            itemsCount: number;
            unidadesEnviadas: number;
            unidadesRecibidas: number;
            primerProductoNombre: string | null;
        }
    >();

    if (fetchedIds.length > 0) {
        const detailRows = await db
            .select({
                trasladoId: trasladoDetalle.trasladoId,
                cantidadEnviada: trasladoDetalle.cantidadEnviada,
                cantidadRecibida: trasladoDetalle.cantidadRecibida,
                productoNombre: products.name,
            })
            .from(trasladoDetalle)
            .innerJoin(products, eq(trasladoDetalle.productoId, products.id))
            .where(inArray(trasladoDetalle.trasladoId, fetchedIds));

        for (const item of detailRows) {
            const existing = itemsMap.get(item.trasladoId);
            if (existing) {
                existing.itemsCount += 1;
                existing.unidadesEnviadas += Number(item.cantidadEnviada) || 0;
                existing.unidadesRecibidas += Number(item.cantidadRecibida) || 0;
            } else {
                itemsMap.set(item.trasladoId, {
                    itemsCount: 1,
                    unidadesEnviadas: Number(item.cantidadEnviada) || 0,
                    unidadesRecibidas: Number(item.cantidadRecibida) || 0,
                    primerProductoNombre: item.productoNombre,
                });
            }
        }
    }

    const trasladosRows: TrasladoRow[] = rawRows.map((row) => {
        const dt = new Date(row.fechaTraslado);
        const summary = itemsMap.get(row.id);

        return {
            id: row.id,
            codigo: row.codigo,
            fechaIso: dt.toISOString(),
            fechaFormateada: dateFormatter.format(dt),
            horaFormateada: timeFormatter.format(dt),
            estado: row.estado as TrasladoEstado,
            motivo: row.motivo.trim(),
            observacion: row.observacion?.trim() || null,
            sucursalOrigenId: row.sucursalOrigenId,
            sucursalOrigenNombre: row.sucursalOrigenNombre,
            sucursalOrigenCodigo: row.sucursalOrigenCodigo,
            sucursalDestinoId: row.sucursalDestinoId,
            sucursalDestinoNombre: row.sucursalDestinoNombre,
            sucursalDestinoCodigo: row.sucursalDestinoCodigo,
            creadoPorNombre: row.creadoPorNombre?.trim() || 'Sistema',
            recibidoPorNombre: row.recibidoPorNombre?.trim() || null,
            fechaEnvioFormateada: row.fechaEnvio
                ? dateTimeFormatter.format(new Date(row.fechaEnvio))
                : null,
            fechaRecepcionFormateada: row.fechaRecepcion
                ? dateTimeFormatter.format(new Date(row.fechaRecepcion))
                : null,
            itemsCount: summary?.itemsCount ?? 0,
            unidadesEnviadas: summary?.unidadesEnviadas ?? 0,
            unidadesRecibidas: summary?.unidadesRecibidas ?? 0,
            primerProductoNombre: summary?.primerProductoNombre ?? null,
        };
    });

    const metrics: TrasladosMetrics = {
        totalTraslados: totalCount,
        recibidos: Number(aggregate?.recibidos) || 0,
        pendientes: Number(aggregate?.pendientes) || 0,
        parciales: Number(aggregate?.parciales) || 0,
        cancelados: Number(aggregate?.cancelados) || 0,
        totalUnidadesEnviadas: Number(unidadesAgg?.totalUnidades) || 0,
    };

    return {
        traslados: trasladosRows,
        totalCount,
        currentPage,
        totalPages,
        pageSize: isDateFiltered ? trasladosRows.length || safePageSize : safePageSize,
        isDateFiltered,
        hasNextPage: !isDateFiltered && currentPage < totalPages,
        hasPreviousPage: !isDateFiltered && currentPage > 1,
        metrics,
    };
}

export async function getTrasladoDetalleById(
    trasladoId: string,
    scopedSucursalId?: string | null
): Promise<TrasladoDetalleData | null> {
    const conditions: SQL[] = [eq(traslado.id, trasladoId)];
    if (scopedSucursalId) {
        conditions.push(
            or(
                eq(traslado.sucursalOrigenId, scopedSucursalId),
                eq(traslado.sucursalDestinoId, scopedSucursalId)
            )!
        );
    }

    const [row] = await db
        .select({
            id: traslado.id,
            codigo: traslado.codigo,
            fechaTraslado: traslado.fechaTraslado,
            estado: traslado.estado,
            motivo: traslado.motivo,
            observacion: traslado.observacion,
            sucursalOrigenId: sucursalOrigen.id,
            sucursalOrigenNombre: sucursalOrigen.nombre,
            sucursalOrigenCodigo: sucursalOrigen.codigo,
            sucursalDestinoId: sucursalDestino.id,
            sucursalDestinoNombre: sucursalDestino.nombre,
            sucursalDestinoCodigo: sucursalDestino.codigo,
            creadoPorNombre: usuarioCreador.name,
            recibidoPorNombre: usuarioReceptor.name,
            fechaEnvio: traslado.fechaEnvio,
            fechaRecepcion: traslado.fechaRecepcion,
        })
        .from(traslado)
        .innerJoin(sucursalOrigen, eq(traslado.sucursalOrigenId, sucursalOrigen.id))
        .innerJoin(sucursalDestino, eq(traslado.sucursalDestinoId, sucursalDestino.id))
        .innerJoin(usuarioCreador, eq(traslado.creadoPorId, usuarioCreador.id))
        .leftJoin(usuarioReceptor, eq(traslado.recibidoPorId, usuarioReceptor.id))
        .where(and(...conditions))
        .limit(1);

    if (!row) return null;

    const itemsRaw = await db
        .select({
            id: trasladoDetalle.id,
            productoId: trasladoDetalle.productoId,
            cantidadEnviada: trasladoDetalle.cantidadEnviada,
            cantidadRecibida: trasladoDetalle.cantidadRecibida,
            nombre: products.name,
            codigo: products.codigo,
            unidad: unidades.abreviatura,
        })
        .from(trasladoDetalle)
        .innerJoin(products, eq(trasladoDetalle.productoId, products.id))
        .leftJoin(unidades, eq(products.unidadId, unidades.id))
        .where(eq(trasladoDetalle.trasladoId, row.id));

    const dt = new Date(row.fechaTraslado);
    const items = itemsRaw.map((item) => ({
        id: item.id,
        productoId: item.productoId,
        nombre: item.nombre,
        codigo: item.codigo,
        unidad: item.unidad || 'UND',
        cantidadEnviada: item.cantidadEnviada,
        cantidadRecibida: item.cantidadRecibida ?? null,
    }));

    const unidadesEnviadas = items.reduce((acc, i) => acc + i.cantidadEnviada, 0);
    const unidadesRecibidas = items.reduce((acc, i) => acc + (i.cantidadRecibida ?? 0), 0);

    return {
        id: row.id,
        codigo: row.codigo,
        fechaIso: dt.toISOString(),
        fechaFormateada: dateFormatter.format(dt),
        horaFormateada: timeFormatter.format(dt),
        estado: row.estado as TrasladoEstado,
        motivo: row.motivo.trim(),
        observacion: row.observacion?.trim() || null,
        sucursalOrigenId: row.sucursalOrigenId,
        sucursalOrigenNombre: row.sucursalOrigenNombre,
        sucursalOrigenCodigo: row.sucursalOrigenCodigo,
        sucursalDestinoId: row.sucursalDestinoId,
        sucursalDestinoNombre: row.sucursalDestinoNombre,
        sucursalDestinoCodigo: row.sucursalDestinoCodigo,
        creadoPorNombre: row.creadoPorNombre?.trim() || 'Sistema',
        recibidoPorNombre: row.recibidoPorNombre?.trim() || null,
        fechaEnvioFormateada: row.fechaEnvio
            ? dateTimeFormatter.format(new Date(row.fechaEnvio))
            : null,
        fechaRecepcionFormateada: row.fechaRecepcion
            ? dateTimeFormatter.format(new Date(row.fechaRecepcion))
            : null,
        itemsCount: items.length,
        unidadesEnviadas,
        unidadesRecibidas,
        primerProductoNombre: items[0]?.nombre ?? null,
        items,
    };
}
