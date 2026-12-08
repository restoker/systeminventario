import { and, asc, count, desc, eq, sql } from 'drizzle-orm';

import db from '@/server';
import { users } from '@/server/schema/auth-schema';
import { egresos } from '@/server/schema/egreso';
import { ingresos } from '@/server/schema/ingreso';
import { tipoPago } from '@/server/schema/tipo-pago';
import type {
    CajaAbiertaData,
    CajaAbiertaResumen,
    CajaEgresoItem,
    CajaMetodoPagoResumen,
    CajaMotivoEgresoResumen,
    CajaOtroIngresoItem,
    MotivoEgresoKey,
} from '@/interfaces/caja';

const TIME_ZONE = 'America/Lima';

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

const MOTIVO_EGRESO_LABELS: Record<MotivoEgresoKey, string> = {
    compras: 'Compras',
    servicios: 'Servicios',
    remuneracion: 'Remuneración',
    administrativo: 'Administrativo',
    comision: 'Comisión',
    otros: 'Otros egresos',
};

function round2(value: number): number {
    return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

function isEfectivoName(nombre: string): boolean {
    const lower = nombre.trim().toLowerCase();
    return lower.includes('efectivo') || lower === 'cash';
}

function formatComprobanteRef(
    serie: string | null | undefined,
    numero: string | null | undefined
): string | null {
    const cleanSerie = serie?.trim() || '';
    const cleanNumero = numero?.trim() || '';
    if (cleanSerie && cleanNumero) {
        if (cleanNumero.startsWith(`${cleanSerie}-`)) return cleanNumero;
        return `${cleanSerie}-${cleanNumero}`;
    }
    if (cleanNumero) return cleanNumero;
    if (cleanSerie) return cleanSerie;
    return null;
}

export function formatCajaAbiertaData(cajaRow: {
    id: string;
    montoApertura: number;
    fechaApertura: Date | null;
    createdAt?: Date | null;
    usuario?: { name: string } | null;
}): CajaAbiertaData {
    const openDate = cajaRow.fechaApertura ?? cajaRow.createdAt ?? new Date();
    return {
        id: cajaRow.id,
        montoApertura: round2(Number(cajaRow.montoApertura) || 0),
        fechaApertura: openDate.toISOString(),
        fechaAperturaFormateada: dateFormatter.format(openDate),
        horaAperturaFormateada: timeFormatter.format(openDate),
        usuarioNombre: cajaRow.usuario?.name?.trim() || 'Responsable',
    };
}

export async function getCajaAbiertaResumen(
    cajaId: string,
    rawMontoApertura: number
): Promise<CajaAbiertaResumen> {
    const montoApertura = round2(Number(rawMontoApertura) || 0);

    const [metodosCatalogo, ventasPorMetodoRaw, otrosIngresosRaw, egresosRaw] = await Promise.all([
        // 1. Catálogo de métodos de pago activos
        db
            .select({
                id: tipoPago.id,
                nombre: tipoPago.nombre,
            })
            .from(tipoPago)
            .where(eq(tipoPago.estado, true))
            .orderBy(asc(tipoPago.nombre)),

        // 2. Ingresos por ventas (otros = false, activos) agrupados por método de pago
        db
            .select({
                tipoPagoId: ingresos.tipoPagoId,
                tipoPagoNombre: tipoPago.nombre,
                monto: sql<number>`coalesce(sum(${ingresos.monto}), 0)::float`,
                cantidad: count(),
            })
            .from(ingresos)
            .innerJoin(tipoPago, eq(ingresos.tipoPagoId, tipoPago.id))
            .where(
                and(
                    eq(ingresos.cajaId, cajaId),
                    eq(ingresos.estado, 'activo'),
                    sql`coalesce(${ingresos.otros}, false) = false`
                )
            )
            .groupBy(ingresos.tipoPagoId, tipoPago.nombre),

        // 3. Registro detallado de otros ingresos (otros = true, activos)
        db
            .select({
                id: ingresos.id,
                descripcion: ingresos.descripcion,
                monto: ingresos.monto,
                createdAt: ingresos.createdAt,
                tipoPagoId: ingresos.tipoPagoId,
                tipoPagoNombre: tipoPago.nombre,
                registradoPor: users.name,
            })
            .from(ingresos)
            .innerJoin(tipoPago, eq(ingresos.tipoPagoId, tipoPago.id))
            .leftJoin(users, eq(ingresos.createdByUserId, users.id))
            .where(
                and(
                    eq(ingresos.cajaId, cajaId),
                    eq(ingresos.estado, 'activo'),
                    eq(ingresos.otros, true)
                )
            )
            .orderBy(desc(ingresos.createdAt), desc(ingresos.id)),

        // 4. Registro detallado de egresos (compras y otros egresos, activos)
        db
            .select({
                id: egresos.id,
                motivo: egresos.motivo,
                tipoDocumento: egresos.tipoDocumento,
                serie: egresos.serie,
                numero: egresos.numero,
                descripcion: egresos.descripcion,
                monto: egresos.monto,
                fecha: egresos.fecha,
                createdAt: egresos.createdAt,
                registradoPor: users.name,
            })
            .from(egresos)
            .leftJoin(users, eq(egresos.createdByUserId, users.id))
            .where(and(eq(egresos.cajaId, cajaId), eq(egresos.estado, 'activo')))
            .orderBy(desc(egresos.createdAt), desc(egresos.id)),
    ]);

    // Combinar catálogo de métodos de pago con los movimientos reales de ventas
    const metodoMap = new Map<
        string,
        { tipoPagoId: string; nombre: string; monto: number; cantidad: number }
    >();

    for (const mp of metodosCatalogo) {
        metodoMap.set(mp.id, {
            tipoPagoId: mp.id,
            nombre: mp.nombre.trim(),
            monto: 0,
            cantidad: 0,
        });
    }

    for (const row of ventasPorMetodoRaw) {
        const prev = metodoMap.get(row.tipoPagoId);
        const monto = round2(Number(row.monto) || 0);
        const cantidad = Number(row.cantidad) || 0;
        if (prev) {
            prev.monto = round2(prev.monto + monto);
            prev.cantidad += cantidad;
        } else {
            metodoMap.set(row.tipoPagoId, {
                tipoPagoId: row.tipoPagoId,
                nombre: row.tipoPagoNombre.trim(),
                monto,
                cantidad,
            });
        }
    }

    const ingresosVentasTotal = round2(
        Array.from(metodoMap.values()).reduce((acc, item) => acc + item.monto, 0)
    );
    const ingresosVentasCount = Array.from(metodoMap.values()).reduce(
        (acc, item) => acc + item.cantidad,
        0
    );

    const metodosPagoVentas: CajaMetodoPagoResumen[] = Array.from(metodoMap.values())
        .map((item) => ({
            tipoPagoId: item.tipoPagoId,
            nombre: item.nombre,
            monto: item.monto,
            cantidad: item.cantidad,
            porcentaje:
                ingresosVentasTotal > 0
                    ? Math.round((item.monto / ingresosVentasTotal) * 100)
                    : 0,
            esEfectivo: isEfectivoName(item.nombre),
        }))
        .sort((a, b) => {
            if (b.monto !== a.monto) return b.monto - a.monto;
            return a.nombre.localeCompare(b.nombre, 'es');
        });

    // Otros ingresos
    const otrosIngresos: CajaOtroIngresoItem[] = otrosIngresosRaw.map((row) => {
        const dt = new Date(row.createdAt);
        return {
            id: row.id,
            descripcion: row.descripcion.trim(),
            monto: round2(Number(row.monto) || 0),
            tipoPagoId: row.tipoPagoId,
            tipoPagoNombre: row.tipoPagoNombre.trim(),
            registradoPor: row.registradoPor?.trim() || 'Sistema',
            fechaFormateada: dateFormatter.format(dt),
            horaFormateada: timeFormatter.format(dt),
        };
    });

    const otrosIngresosTotal = round2(
        otrosIngresos.reduce((acc, item) => acc + item.monto, 0)
    );
    const otrosIngresosCount = otrosIngresos.length;

    // Egresos (compras vs otros egresos)
    const egresosItems: CajaEgresoItem[] = egresosRaw.map((row) => {
        const dt = new Date(row.createdAt ?? row.fecha ?? new Date());
        const motivoKey: MotivoEgresoKey = row.motivo;
        return {
            id: row.id,
            motivo: motivoKey,
            motivoLabel: MOTIVO_EGRESO_LABELS[motivoKey] ?? 'Otros egresos',
            esCompra: motivoKey === 'compras',
            tipoDocumento: row.tipoDocumento ?? null,
            comprobanteRef: formatComprobanteRef(row.serie, row.numero),
            descripcion: row.descripcion.trim(),
            monto: round2(Number(row.monto) || 0),
            registradoPor: row.registradoPor?.trim() || 'Sistema',
            fechaFormateada: dateFormatter.format(dt),
            horaFormateada: timeFormatter.format(dt),
        };
    });

    let egresosComprasTotal = 0;
    let egresosComprasCount = 0;
    let otrosEgresosTotal = 0;
    let otrosEgresosCount = 0;

    const motivoAggMap = new Map<MotivoEgresoKey, { monto: number; cantidad: number }>();

    for (const item of egresosItems) {
        if (item.esCompra) {
            egresosComprasTotal += item.monto;
            egresosComprasCount += 1;
        } else {
            otrosEgresosTotal += item.monto;
            otrosEgresosCount += 1;
        }

        const existing = motivoAggMap.get(item.motivo);
        if (existing) {
            existing.monto = round2(existing.monto + item.monto);
            existing.cantidad += 1;
        } else {
            motivoAggMap.set(item.motivo, { monto: item.monto, cantidad: 1 });
        }
    }

    egresosComprasTotal = round2(egresosComprasTotal);
    otrosEgresosTotal = round2(otrosEgresosTotal);
    const egresosTotal = round2(egresosComprasTotal + otrosEgresosTotal);
    const egresosCount = egresosItems.length;

    const egresosPorMotivo: CajaMotivoEgresoResumen[] = Array.from(motivoAggMap.entries())
        .map(([motivo, agg]) => ({
            motivo,
            label: MOTIVO_EGRESO_LABELS[motivo] ?? 'Otros egresos',
            monto: agg.monto,
            cantidad: agg.cantidad,
        }))
        .sort((a, b) => b.monto - a.monto);

    const saldoNetoCaja = round2(
        montoApertura + ingresosVentasTotal + otrosIngresosTotal - egresosTotal
    );

    // Efectivo estimado en gaveta (si existe un método de pago en efectivo)
    const hasEfectivoMethod = metodosPagoVentas.some((m) => m.esEfectivo);
    let efectivoEstimado: number | null = null;
    if (hasEfectivoMethod) {
        const efectivoVentas = metodosPagoVentas
            .filter((m) => m.esEfectivo)
            .reduce((acc, m) => acc + m.monto, 0);
        const efectivoOtrosIngresos = otrosIngresos
            .filter((i) => isEfectivoName(i.tipoPagoNombre))
            .reduce((acc, i) => acc + i.monto, 0);
        efectivoEstimado = round2(
            montoApertura + efectivoVentas + efectivoOtrosIngresos - egresosTotal
        );
    }

    return {
        montoApertura,
        ingresosVentasTotal,
        ingresosVentasCount,
        metodosPagoVentas,
        otrosIngresosTotal,
        otrosIngresosCount,
        otrosIngresos,
        egresosTotal,
        egresosCount,
        egresosComprasTotal,
        egresosComprasCount,
        otrosEgresosTotal,
        otrosEgresosCount,
        egresosPorMotivo,
        egresos: egresosItems,
        saldoNetoCaja,
        efectivoEstimado,
    };
}
