'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    ChevronLeft,
    ChevronRight,
    Loader2,
    RefreshCw,
    RotateCcw,
    Store,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
    IngresosMensualesData,
    IngresosSucursalOption,
} from '@/interfaces/ingresos';
import { getIngresosMensualesAction } from '@/server/actions/ingresos/get-ingresos-mensuales-action';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
    Table,
    TableBody,
    TableCell,
    TableFooter,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';

interface TableIngresosProps {
    initialData: IngresosMensualesData;
    currentMonthIso: string;
    availableYears: number[];
    sucursales: IngresosSucursalOption[];
    isAdmin: boolean;
}

const MONTH_NAMES = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
] as const;

function toTwoDigits(value: number): string {
    return value < 10 ? `0${value}` : String(value);
}

const MONTH_OPTIONS = MONTH_NAMES.map((label, index) => ({
    value: toTwoDigits(index + 1),
    label,
}));

const amountFormatter = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function formatSoles(value: number): string {
    return `S/ ${amountFormatter.format(value)}`;
}

function formatNumber(value: number): string {
    return amountFormatter.format(value);
}

function shiftMonthIso(mesIso: string, delta: number): string {
    const [yearStr, monthStr] = mesIso.split('-');
    const baseYear = Number(yearStr) || new Date().getFullYear();
    const baseMonth = Number(monthStr) || 1;
    const shifted = new Date(Date.UTC(baseYear, baseMonth - 1 + delta, 1));
    return `${shifted.getUTCFullYear()}-${toTwoDigits(shifted.getUTCMonth() + 1)}`;
}

function buildQueryString(
    mes: string,
    currentMonthIso: string,
    sucursalId: string,
    isAdmin: boolean
): string {
    const params = new URLSearchParams();
    if (mes && mes !== currentMonthIso) {
        params.set('mes', mes);
    }
    if (isAdmin && sucursalId && sucursalId !== 'all') {
        params.set('sucursalId', sucursalId);
    }
    return params.toString();
}

export default function TableIngresos({
    initialData,
    currentMonthIso,
    availableYears,
    sucursales,
    isAdmin,
}: TableIngresosProps) {
    const [data, setData] = useState<IngresosMensualesData>(initialData);
    const [selectedMes, setSelectedMes] = useState<string>(initialData.mes);
    const [selectedSucursalId, setSelectedSucursalId] = useState<string>(
        initialData.sucursalId
    );
    const [onlyActiveDays, setOnlyActiveDays] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [fetchError, setFetchError] = useState<string | null>(null);

    const requestSeqRef = useRef(0);
    const isLoadingRef = useRef(false);

    useEffect(() => {
        return () => {
            requestSeqRef.current += 1;
            isLoadingRef.current = false;
        };
    }, []);

    const syncBrowserUrl = useCallback(
        (nextMes: string, nextSucursalId: string) => {
            if (typeof window === 'undefined') return;
            const qs = buildQueryString(
                nextMes,
                currentMonthIso,
                nextSucursalId,
                isAdmin
            );
            const nextUrl = qs ? `/dashboard/ingresos?${qs}` : '/dashboard/ingresos';
            window.history.replaceState(null, '', nextUrl);
        },
        [currentMonthIso, isAdmin]
    );

    const loadMonthData = useCallback(
        async (nextMes: string, nextSucursalId: string) => {
            if (isLoadingRef.current) return;

            const currentSeq = ++requestSeqRef.current;
            isLoadingRef.current = true;
            setSelectedMes(nextMes);
            setSelectedSucursalId(nextSucursalId);
            setIsLoading(true);
            setFetchError(null);
            syncBrowserUrl(nextMes, nextSucursalId);

            try {
                const res = await getIngresosMensualesAction({
                    mes: nextMes,
                    sucursalId: nextSucursalId,
                });

                if (requestSeqRef.current !== currentSeq) return;

                if (!res.ok || !res.data) {
                    const msg = res.error || 'No se pudieron obtener los ingresos del mes.';
                    setFetchError(msg);
                    toast.error(msg);
                    return;
                }

                setData(res.data);
            } catch {
                if (requestSeqRef.current !== currentSeq) return;
                const msg = 'Ocurrió un error al consultar los ingresos del mes.';
                setFetchError(msg);
                toast.error(msg);
            } finally {
                if (requestSeqRef.current === currentSeq) {
                    isLoadingRef.current = false;
                    setIsLoading(false);
                }
            }
        },
        [syncBrowserUrl]
    );

    const [selectedYearStr, selectedMonthStr] = selectedMes.split('-');
    const selectedYear = Number(selectedYearStr) || data.anio;
    const selectedMonthLabel =
        MONTH_OPTIONS.find((m) => m.value === selectedMonthStr)?.label || selectedMonthStr;

    const yearOptions = useMemo(() => {
        const set = new Set<number>([...availableYears, selectedYear]);
        const currentYear = Number(currentMonthIso.split('-')[0]);
        if (Number.isFinite(currentYear)) set.add(currentYear);
        return Array.from(set).sort((a, b) => b - a);
    }, [availableYears, selectedYear, currentMonthIso]);

    const visibleRows = useMemo(() => {
        if (!onlyActiveDays) return data.rows;
        return data.rows.filter(
            (row) => row.operacionesCount > 0 || row.totalGeneral > 0
        );
    }, [data.rows, onlyActiveDays]);

    const isDefaultView =
        selectedMes === currentMonthIso &&
        (!isAdmin || selectedSucursalId === 'all');

    const activeBranchLabel = useMemo(() => {
        if (!isAdmin) return sucursales[0]?.nombre || 'Tu sucursal';
        if (selectedSucursalId !== 'all') {
            return (
                sucursales.find((s) => s.id === selectedSucursalId)?.nombre ||
                'Sucursal'
            );
        }
        return 'Todas las sucursales';
    }, [isAdmin, sucursales, selectedSucursalId]);

    const scopeSubtitle = `${selectedMonthLabel} ${selectedYear} · ${activeBranchLabel} · Importes en soles (S/)`;

    const virtualShare =
        data.totals.totalGeneral > 0
            ? Math.round((data.totals.totalVirtual / data.totals.totalGeneral) * 100)
            : 0;
    const efectivoShare =
        data.totals.totalGeneral > 0
            ? Math.round((data.totals.efectivo / data.totals.totalGeneral) * 100)
            : 0;

    const handleMonthSelect = (monthVal: string) => {
        void loadMonthData(`${selectedYear}-${monthVal}`, selectedSucursalId);
    };

    const handleYearSelect = (yearVal: string) => {
        void loadMonthData(`${yearVal}-${selectedMonthStr}`, selectedSucursalId);
    };

    const handleStepMonth = (delta: number) => {
        const target = shiftMonthIso(selectedMes, delta);
        void loadMonthData(target, selectedSucursalId);
    };

    const handleSucursalSelect = (sucursalVal: string) => {
        if (!isAdmin) return;
        void loadMonthData(selectedMes, sucursalVal);
    };

    const handleResetToCurrent = () => {
        void loadMonthData(currentMonthIso, isAdmin ? 'all' : selectedSucursalId);
    };

    const renderAmount = (value: number, withSymbol = false) => {
        if (value <= 0) {
            return <span className="text-muted-foreground/40">-</span>;
        }
        return withSymbol ? formatSoles(value) : formatNumber(value);
    };

    return (
        <div className="flex flex-col gap-6 w-full">
            {/* Encabezado */}
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                            Ingresos diarios
                        </h1>
                        {isLoading && (
                            <Loader2
                                className="size-4 text-muted-foreground animate-spin shrink-0"
                                aria-label="Cargando ingresos del mes"
                            />
                        )}
                    </div>
                    <p className="text-[15px] text-muted-foreground leading-relaxed">
                        {scopeSubtitle}
                    </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {!isDefaultView && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleResetToCurrent}
                            disabled={isLoading}
                            className="h-9 px-3 text-sm gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <RotateCcw className="size-3.5" />
                            <span>Mes actual</span>
                        </Button>
                    )}

                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void loadMonthData(selectedMes, selectedSucursalId)}
                        disabled={isLoading}
                        className="h-9 px-3.5 text-sm font-medium gap-1.5 cursor-pointer"
                    >
                        <RefreshCw
                            className={`size-3.5 ${isLoading ? 'animate-spin' : ''}`}
                        />
                        <span>Actualizar</span>
                    </Button>
                </div>
            </header>

            {/* Banda resumen asimétrica del mes */}
            <section
                aria-label="Resumen mensual de ingresos"
                aria-busy={isLoading}
                className="rounded-xl bg-muted/45 p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
                <div className="lg:col-span-5 space-y-1.5">
                    <div className="text-[13px] font-medium text-muted-foreground">
                        Total de ingresos en {selectedMonthLabel.toLowerCase()} {selectedYear}
                    </div>
                    {isLoading ? (
                        <>
                            <Skeleton className="h-10 w-44 rounded-md" />
                            <Skeleton className="h-4 w-56 rounded-md" />
                        </>
                    ) : (
                        <>
                            <div className="text-3xl sm:text-4xl font-semibold tracking-tight text-foreground tabular-nums">
                                {formatSoles(data.totals.totalGeneral)}
                            </div>
                            <p className="text-[13px] text-muted-foreground tabular-nums">
                                {data.totals.diasConMovimiento} de {data.daysInMonth} días con
                                movimiento · {data.totals.operacionesCount}{' '}
                                {data.totals.operacionesCount === 1 ? 'pago' : 'pagos'}
                            </p>
                        </>
                    )}
                </div>

                <dl className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-5 sm:gap-6">
                    <div className="space-y-1">
                        <dt className="text-[13px] text-muted-foreground">Pagos virtuales</dt>
                        {isLoading ? (
                            <>
                                <Skeleton className="h-7 w-28 rounded-md" />
                                <Skeleton className="h-4 w-24 rounded-md" />
                            </>
                        ) : (
                            <>
                                <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                                    {formatSoles(data.totals.totalVirtual)}
                                </dd>
                                <dd className="text-[13px] text-muted-foreground tabular-nums">
                                    {virtualShare}% del total mensual
                                </dd>
                            </>
                        )}
                    </div>

                    <div className="space-y-1">
                        <dt className="text-[13px] text-muted-foreground">Efectivo</dt>
                        {isLoading ? (
                            <>
                                <Skeleton className="h-7 w-28 rounded-md" />
                                <Skeleton className="h-4 w-24 rounded-md" />
                            </>
                        ) : (
                            <>
                                <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                                    {formatSoles(data.totals.efectivo)}
                                </dd>
                                <dd className="text-[13px] text-muted-foreground tabular-nums">
                                    {efectivoShare}% del total mensual
                                </dd>
                            </>
                        )}
                    </div>

                    <div className="space-y-1 col-span-2 sm:col-span-1">
                        <dt className="text-[13px] text-muted-foreground">
                            Boleta / Factura
                        </dt>
                        {isLoading ? (
                            <>
                                <Skeleton className="h-7 w-28 rounded-md" />
                                <Skeleton className="h-4 w-32 rounded-md" />
                            </>
                        ) : (
                            <>
                                <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                                    {formatSoles(data.totals.conBoletaFactura)}
                                </dd>
                                <dd className="text-[13px] text-muted-foreground tabular-nums">
                                    Sin bol./fact.: {formatSoles(data.totals.sinBoletaFactura)}
                                </dd>
                            </>
                        )}
                    </div>
                </dl>
            </section>

            {/* Controles de periodo y sucursal */}
            <section
                aria-label="Filtros de periodo"
                aria-busy={isLoading}
                className="rounded-xl bg-muted/30 p-3.5 sm:p-4"
            >
                <fieldset
                    disabled={isLoading}
                    className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-0 p-0 m-0 min-w-0"
                >
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1 rounded-md bg-background p-0.5 border border-border/80">
                            <button
                                type="button"
                                onClick={() => handleStepMonth(-1)}
                                disabled={isLoading}
                                aria-label="Mes anterior"
                                className="inline-flex size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <ChevronLeft className="size-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => handleStepMonth(1)}
                                disabled={isLoading}
                                aria-label="Mes siguiente"
                                className="inline-flex size-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <ChevronRight className="size-4" />
                            </button>
                        </div>

                        <select
                            aria-label="Seleccionar mes"
                            value={selectedMonthStr}
                            onChange={(e) => handleMonthSelect(e.target.value)}
                            disabled={isLoading}
                            className="h-9 rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {MONTH_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>
                                    {m.label}
                                </option>
                            ))}
                        </select>

                        <select
                            aria-label="Seleccionar año"
                            value={String(selectedYear)}
                            onChange={(e) => handleYearSelect(e.target.value)}
                            disabled={isLoading}
                            className="h-9 rounded-md border border-border/80 bg-background px-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {yearOptions.map((yr) => (
                                <option key={yr} value={String(yr)}>
                                    {yr}
                                </option>
                            ))}
                        </select>

                        {isAdmin && sucursales.length > 0 ? (
                            <select
                                aria-label="Filtrar por sucursal"
                                value={selectedSucursalId}
                                onChange={(e) => handleSucursalSelect(e.target.value)}
                                disabled={isLoading}
                                className="h-9 rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <option value="all">Todas las sucursales</option>
                                {sucursales.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.nombre}
                                    </option>
                                ))}
                            </select>
                        ) : !isAdmin && sucursales[0] ? (
                            <div className="inline-flex h-9 items-center gap-1.5 rounded-md bg-muted/60 px-3 text-sm text-muted-foreground">
                                <Store className="size-3.5" />
                                <span>{sucursales[0].nombre}</span>
                            </div>
                        ) : null}
                    </div>

                    <div
                        role="group"
                        aria-label="Visualización de días"
                        className="inline-flex items-center gap-1 rounded-lg bg-muted/60 p-1 self-start lg:self-auto"
                    >
                        <button
                            type="button"
                            onClick={() => setOnlyActiveDays(false)}
                            disabled={isLoading}
                            className={`rounded-md px-3 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${!onlyActiveDays
                                ? 'bg-background text-foreground font-medium'
                                : 'text-muted-foreground hover:text-foreground'
                                }`}
                        >
                            Todos los días ({data.daysInMonth})
                        </button>
                        <button
                            type="button"
                            onClick={() => setOnlyActiveDays(true)}
                            disabled={isLoading}
                            className={`rounded-md px-3 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${onlyActiveDays
                                ? 'bg-background text-foreground font-medium'
                                : 'text-muted-foreground hover:text-foreground'
                                }`}
                        >
                            Con movimiento ({data.totals.diasConMovimiento})
                        </button>
                    </div>
                </fieldset>
            </section>

            {/* Error recuperable */}
            {fetchError && (
                <div
                    role="alert"
                    className="rounded-xl bg-destructive/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                    <div className="flex items-center gap-2.5 text-sm text-destructive">
                        <AlertCircle className="size-4 shrink-0" />
                        <span>{fetchError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void loadMonthData(selectedMes, selectedSucursalId)}
                        className="h-8 text-[13px] gap-1.5 cursor-pointer"
                    >
                        <RefreshCw className="size-3.5" />
                        <span>Reintentar</span>
                    </Button>
                </div>
            )}

            {/* Tabla diaria del mes */}
            <div
                aria-busy={isLoading}
                className="relative rounded-xl bg-card border border-border/80 overflow-hidden *:data-[slot=table-container]:max-h-[70vh]"
            >
                {isLoading && (
                    <div
                        role="status"
                        aria-live="polite"
                        className="absolute inset-0 z-30 flex items-start justify-center bg-background/75 pt-28 px-4"
                    >
                        <div className="inline-flex items-center gap-2.5 rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background">
                            <Loader2 className="size-4 animate-spin shrink-0" />
                            <span>
                                Cargando ingresos de {selectedMonthLabel.toLowerCase()}{' '}
                                {selectedYear} · {activeBranchLabel}...
                            </span>
                        </div>
                    </div>
                )}

                <Table className="min-w-245">
                    <TableHeader className="sticky top-0 z-20 bg-card">
                        {/* Fila de agrupación semántica */}
                        <TableRow className="bg-muted hover:bg-muted">
                            <TableHead
                                rowSpan={2}
                                className="bg-muted px-4 py-2.5 text-[13px] font-semibold text-foreground align-bottom min-w-32"
                            >
                                Día
                            </TableHead>
                            <TableHead
                                colSpan={5}
                                className="h-8 bg-muted px-3 text-center text-xs font-medium text-muted-foreground"
                            >
                                Pagos virtuales
                            </TableHead>
                            <TableHead
                                colSpan={1}
                                className="h-8 bg-muted px-3 text-center text-xs font-medium text-muted-foreground"
                            >
                                Físico
                            </TableHead>
                            <TableHead
                                colSpan={2}
                                className="h-8 bg-muted px-3 text-center text-xs font-medium text-muted-foreground"
                            >
                                Comprobante
                            </TableHead>
                            <TableHead
                                colSpan={1}
                                className="h-8 bg-secondary px-3 text-center text-xs font-medium text-muted-foreground"
                            >
                                Resumen
                            </TableHead>
                        </TableRow>

                        {/* Fila con las 9 columnas solicitadas en orden exacto */}
                        <TableRow className="bg-muted hover:bg-muted">
                            <TableHead className="h-10 bg-muted px-3 text-right text-[13px] font-semibold text-foreground">
                                Yape
                            </TableHead>
                            <TableHead className="h-10 bg-muted px-3 text-right text-[13px] font-semibold text-foreground">
                                Plin
                            </TableHead>
                            <TableHead className="h-10 bg-muted px-3 text-right text-[13px] font-semibold text-foreground">
                                Tarjeta
                            </TableHead>
                            <TableHead className="h-10 bg-muted px-3 text-right text-[13px] font-semibold text-foreground">
                                Depósito
                            </TableHead>
                            <TableHead className="h-10 bg-secondary px-3 text-right text-[13px] font-semibold text-foreground">
                                Total virtual
                            </TableHead>
                            <TableHead className="h-10 bg-muted px-3 text-right text-[13px] font-semibold text-foreground">
                                Efectivo
                            </TableHead>
                            <TableHead className="h-10 bg-muted px-3 text-right text-[13px] font-semibold text-foreground">
                                Boleta / Factura
                            </TableHead>
                            <TableHead className="h-10 bg-muted px-3 text-right text-[13px] font-semibold text-foreground">
                                Sin bol. / fact.
                            </TableHead>
                            <TableHead className="h-10 bg-secondary px-4 text-right text-[13px] font-semibold text-foreground">
                                Total día
                            </TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody>
                        {isLoading ? (
                            Array.from({ length: 12 }, (_, idx) => (
                                <TableRow
                                    key={`skeleton-row-${idx}`}
                                    className="hover:bg-transparent"
                                >
                                    <TableCell className="px-4 py-2.5">
                                        <Skeleton className="h-4 w-20 rounded" />
                                    </TableCell>
                                    {Array.from({ length: 4 }, (_, colIdx) => (
                                        <TableCell key={colIdx} className="px-3 py-2.5">
                                            <Skeleton className="ml-auto h-4 w-14 rounded" />
                                        </TableCell>
                                    ))}
                                    <TableCell className="px-3 py-2.5 bg-muted/30">
                                        <Skeleton className="ml-auto h-4 w-18 rounded" />
                                    </TableCell>
                                    {Array.from({ length: 3 }, (_, colIdx) => (
                                        <TableCell key={colIdx} className="px-3 py-2.5">
                                            <Skeleton className="ml-auto h-4 w-14 rounded" />
                                        </TableCell>
                                    ))}
                                    <TableCell className="px-4 py-2.5 bg-muted/50">
                                        <Skeleton className="ml-auto h-4 w-20 rounded" />
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : visibleRows.length > 0 ? (
                            visibleRows.map((row) => {
                                const hasActivity =
                                    row.operacionesCount > 0 || row.totalGeneral > 0;

                                return (
                                    <TableRow
                                        key={row.fechaIso}
                                        className={`transition-[background-color] duration-100 ${row.esHoy
                                            ? 'bg-primary/4 hover:bg-primary/[0.07]'
                                            : hasActivity
                                                ? 'hover:bg-muted/35'
                                                : 'hover:bg-muted/20'
                                            }`}
                                    >
                                        <TableCell className="px-4 py-2.5 whitespace-nowrap">
                                            <div className="flex items-center gap-2">
                                                <span
                                                    className={`text-sm tabular-nums ${hasActivity || row.esHoy
                                                        ? 'font-medium text-foreground'
                                                        : 'text-muted-foreground'
                                                        }`}
                                                >
                                                    {row.fechaCorta}
                                                </span>
                                                <span className="text-xs text-muted-foreground">
                                                    {row.diaSemana}
                                                </span>
                                                {row.esHoy && (
                                                    <span className="inline-flex items-center rounded bg-foreground px-1.5 py-0.5 text-[11px] font-medium text-background leading-none">
                                                        Hoy
                                                    </span>
                                                )}
                                            </div>
                                        </TableCell>

                                        {/* 1. Yape */}
                                        <TableCell className="px-3 py-2.5 text-right text-sm tabular-nums text-foreground">
                                            {renderAmount(row.yape)}
                                        </TableCell>

                                        {/* 2. Plin */}
                                        <TableCell className="px-3 py-2.5 text-right text-sm tabular-nums text-foreground">
                                            {renderAmount(row.plin)}
                                        </TableCell>

                                        {/* 3. Tarjeta */}
                                        <TableCell className="px-3 py-2.5 text-right text-sm tabular-nums text-foreground">
                                            {renderAmount(row.tarjeta)}
                                        </TableCell>

                                        {/* 4. Depósito */}
                                        <TableCell className="px-3 py-2.5 text-right text-sm tabular-nums text-foreground">
                                            {renderAmount(row.deposito)}
                                        </TableCell>

                                        {/* 5. Sumatoria pagos virtuales */}
                                        <TableCell className="px-3 py-2.5 text-right text-sm font-medium tabular-nums text-foreground bg-muted/30">
                                            {renderAmount(row.totalVirtual, true)}
                                        </TableCell>

                                        {/* 6. Efectivo */}
                                        <TableCell className="px-3 py-2.5 text-right text-sm tabular-nums text-foreground">
                                            {renderAmount(row.efectivo)}
                                        </TableCell>

                                        {/* 7. Con boleta o factura */}
                                        <TableCell className="px-3 py-2.5 text-right text-sm tabular-nums text-foreground">
                                            {renderAmount(row.conBoletaFactura)}
                                        </TableCell>

                                        {/* 8. Sin boleta ni factura */}
                                        <TableCell className="px-3 py-2.5 text-right text-sm tabular-nums text-foreground">
                                            {renderAmount(row.sinBoletaFactura)}
                                        </TableCell>

                                        {/* 9. Suma total (virtuales + físicos) */}
                                        <TableCell className="px-4 py-2.5 text-right text-sm font-semibold tabular-nums text-foreground bg-muted/50 whitespace-nowrap">
                                            {renderAmount(row.totalGeneral, true)}
                                        </TableCell>
                                    </TableRow>
                                );
                            })
                        ) : (
                            <TableRow className="hover:bg-transparent">
                                <TableCell
                                    colSpan={10}
                                    className="py-10 px-6 text-center text-sm text-muted-foreground"
                                >
                                    No hay días con ingresos registrados en{' '}
                                    {selectedMonthLabel.toLowerCase()} {selectedYear}.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>

                    <TableFooter className="bg-muted/60 font-semibold">
                        <TableRow className="hover:bg-muted/60">
                            <TableCell className="px-4 py-3 text-sm font-semibold text-foreground whitespace-nowrap">
                                Total mes
                            </TableCell>
                            {isLoading ? (
                                <>
                                    {Array.from({ length: 4 }, (_, idx) => (
                                        <TableCell key={idx} className="px-3 py-3">
                                            <Skeleton className="ml-auto h-4 w-16 rounded" />
                                        </TableCell>
                                    ))}
                                    <TableCell className="px-3 py-3 bg-muted/75">
                                        <Skeleton className="ml-auto h-4 w-20 rounded" />
                                    </TableCell>
                                    {Array.from({ length: 3 }, (_, idx) => (
                                        <TableCell key={idx} className="px-3 py-3">
                                            <Skeleton className="ml-auto h-4 w-16 rounded" />
                                        </TableCell>
                                    ))}
                                    <TableCell className="px-4 py-3 bg-muted/95">
                                        <Skeleton className="ml-auto h-4 w-22 rounded" />
                                    </TableCell>
                                </>
                            ) : (
                                <>
                                    <TableCell className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
                                        {formatNumber(data.totals.yape)}
                                    </TableCell>
                                    <TableCell className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
                                        {formatNumber(data.totals.plin)}
                                    </TableCell>
                                    <TableCell className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
                                        {formatNumber(data.totals.tarjeta)}
                                    </TableCell>
                                    <TableCell className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
                                        {formatNumber(data.totals.deposito)}
                                    </TableCell>
                                    <TableCell className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-foreground bg-muted/75 whitespace-nowrap">
                                        {formatSoles(data.totals.totalVirtual)}
                                    </TableCell>
                                    <TableCell className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
                                        {formatNumber(data.totals.efectivo)}
                                    </TableCell>
                                    <TableCell className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
                                        {formatNumber(data.totals.conBoletaFactura)}
                                    </TableCell>
                                    <TableCell className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-foreground whitespace-nowrap">
                                        {formatNumber(data.totals.sinBoletaFactura)}
                                    </TableCell>
                                    <TableCell className="px-4 py-3 text-right text-sm font-semibold tabular-nums text-foreground bg-muted/95 whitespace-nowrap">
                                        {formatSoles(data.totals.totalGeneral)}
                                    </TableCell>
                                </>
                            )}
                        </TableRow>
                    </TableFooter>
                </Table>
            </div>
        </div>
    );
}
