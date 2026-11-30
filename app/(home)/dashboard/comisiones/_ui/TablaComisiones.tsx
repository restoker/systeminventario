'use client';

import React, { Fragment, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    Calendar,
    ChevronLeft,
    ChevronRight,
    Download,
    Loader2,
    Percent,
    Plus,
    Receipt,
    RotateCcw,
    Search,
    SlidersHorizontal,
    User,
    X,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
    ComisionDiaResumen,
    ComisionSucursalOption,
    ComisionVendedorOption,
    ComisionVendedorResumen,
    ComisionVentaRow,
    ComisionVistaModo,
    ComisionesFilters,
    ComisionesMetrics,
} from '@/interfaces/comisiones';
import {
    exportarComisionesCSVAction,
    loadComisionesVentasBatchAction,
} from '@/server/actions/comisiones/comisiones-actions';
import { usePagination } from '@/hooks/use-pagination';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Pagination,
    PaginationContent,
    PaginationEllipsis,
    PaginationItem,
} from '@/components/ui/pagination';
import {
    Table,
    TableBody,
    TableCell,
    TableFooter,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import SheetConfigComision from './SheetConfigComision';

interface TablaComisionesProps {
    ventas: ComisionVentaRow[];
    resumenPorDia: ComisionDiaResumen[];
    resumenPorVendedor: ComisionVendedorResumen[];
    metrics: ComisionesMetrics;
    totalCount: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
    daysInMonth: number;
    earliestMonthIso: string;
    defaultRate: number;
    vendedores: ComisionVendedorOption[];
    sucursales: ComisionSucursalOption[];
    availableYears: number[];
    isAdmin: boolean;
    vista: ComisionVistaModo;
    today: {
        year: number;
        month: number;
        day: number;
        isoMonth: string;
        isoDay: string;
    };
    filters: ComisionesFilters;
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

function toTwoDigit(n: number): string {
    return n < 10 ? `0${n}` : String(n);
}

const MONTH_OPTIONS = MONTH_NAMES.map((label, index) => ({
    value: toTwoDigit(index + 1),
    label,
    short: label.slice(0, 3).toLowerCase(),
}));

function shiftMonthIso(mesIso: string, deltaMonths: number): string {
    const year = Number(mesIso.slice(0, 4));
    const monthIndex = Number(mesIso.slice(5, 7)) - 1;
    const shifted = new Date(Date.UTC(year, monthIndex + deltaMonths, 1));
    return `${shifted.getUTCFullYear()}-${toTwoDigit(shifted.getUTCMonth() + 1)}`;
}

function formatMonthDisplay(mesIso: string): string {
    const year = mesIso.slice(0, 4);
    const monthCode = mesIso.slice(5, 7);
    const found = MONTH_OPTIONS.find((m) => m.value === monthCode);
    return found ? `${found.label} ${year}` : mesIso;
}

const solesFormatter = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function formatSoles(value: number): string {
    return `S/ ${solesFormatter.format(value)}`;
}

function formatPercent(rate: number): string {
    const pct = rate * 100;
    const rounded = Number(pct.toFixed(2));
    return `${rounded % 1 === 0 ? rounded.toFixed(1) : rounded.toFixed(2)}%`;
}

function renderVentaEstadoBadge(v: ComisionVentaRow) {
    if (v.anulado) {
        return (
            <span className="inline-flex items-center rounded-md bg-destructive/12 px-2 py-0.5 text-[13px] font-medium text-destructive">
                Anulada
            </span>
        );
    }
    if (v.saldoPendiente > 0.009 || !v.pagado) {
        return (
            <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2 py-0.5 text-[13px] font-medium text-amber-800 dark:text-amber-300 tabular-nums">
                {v.saldoPendiente > 0.009
                    ? `Saldo ${formatSoles(v.saldoPendiente)}`
                    : 'Pendiente'}
            </span>
        );
    }
    return (
        <span className="inline-flex items-center rounded-md bg-emerald-500/12 px-2 py-0.5 text-[13px] font-medium text-emerald-800 dark:text-emerald-300">
            Pagada
        </span>
    );
}

export default function TablaComisiones({
    ventas,
    resumenPorDia,
    resumenPorVendedor,
    metrics,
    totalCount,
    currentPage,
    totalPages,
    pageSize,
    daysInMonth,
    earliestMonthIso,
    defaultRate,
    vendedores,
    sucursales,
    availableYears,
    isAdmin,
    vista,
    today,
    filters,
}: TablaComisionesProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [isPending, startTransition] = useTransition();

    const [prevFilterSearch, setPrevFilterSearch] = useState(filters.search || '');
    const [searchInput, setSearchInput] = useState(filters.search || '');
    const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Estado local para carga incremental bajo demanda dentro del mes (sin recargar totales/catálogos)
    const serverSnapshotKey = `${filters.mes}|${filters.hastaDia}|${filters.vendedorId}|${filters.sucursalId}|${filters.search}|${currentPage}|${totalCount}`;
    const [trackedSnapshotKey, setTrackedSnapshotKey] = useState(serverSnapshotKey);
    const [displayedVentas, setDisplayedVentas] = useState<ComisionVentaRow[]>(ventas);
    const [activePage, setActivePage] = useState<number>(currentPage);
    const [loadedOffsetStart, setLoadedOffsetStart] = useState<number>(
        (currentPage - 1) * pageSize
    );
    const [isLoadingBatch, setIsLoadingBatch] = useState(false);

    if (serverSnapshotKey !== trackedSnapshotKey) {
        setTrackedSnapshotKey(serverSnapshotKey);
        setDisplayedVentas(ventas);
        setActivePage(currentPage);
        setLoadedOffsetStart((currentPage - 1) * pageSize);
    }

    const [isExporting, setIsExporting] = useState(false);
    const [editingVendedor, setEditingVendedor] = useState<ComisionVendedorOption | null>(null);
    const [isConfigOpen, setIsConfigOpen] = useState(false);

    if ((filters.search || '') !== prevFilterSearch) {
        setPrevFilterSearch(filters.search || '');
        setSearchInput(filters.search || '');
    }

    useEffect(() => {
        return () => {
            if (searchTimerRef.current) {
                clearTimeout(searchTimerRef.current);
            }
        };
    }, []);

    const activeYear = Number(filters.mes.slice(0, 4)) || today.year;
    const activeMonthCode = filters.mes.slice(5, 7) || toTwoDigit(today.month);
    const activeMonthInfo =
        MONTH_OPTIONS.find((m) => m.value === activeMonthCode) ?? MONTH_OPTIONS[0];
    const isCurrentMonth = filters.mes === today.isoMonth;
    const defaultCutoffForMonth = isCurrentMonth ? today.day : daysInMonth;

    // Mes anterior / siguiente para paginación mensual bajo demanda
    const prevMonthIso = useMemo(() => shiftMonthIso(filters.mes, -1), [filters.mes]);
    const nextMonthIso = useMemo(() => shiftMonthIso(filters.mes, 1), [filters.mes]);
    const canGoNextMonth = nextMonthIso <= today.isoMonth;
    const hasOlderRecords = filters.mes > earliestMonthIso;

    const selectedVendedor = useMemo(
        () =>
            filters.vendedorId !== 'all'
                ? vendedores.find((v) => v.id === filters.vendedorId) ?? null
                : null,
        [filters.vendedorId, vendedores]
    );

    const yearOptions = useMemo(() => {
        const set = new Set<number>([...availableYears, today.year, activeYear]);
        return Array.from(set).sort((a, b) => b - a);
    }, [availableYears, today.year, activeYear]);

    const dayOptions = useMemo(
        () => Array.from({ length: daysInMonth }, (_, i) => i + 1),
        [daysInMonth]
    );

    // Mapa de resumen diario para mostrar totales exactos del día en los encabezados de grupo
    const daySummaryMap = useMemo(() => {
        const map = new Map<string, ComisionDiaResumen>();
        for (const d of resumenPorDia) {
            map.set(d.diaKey, d);
        }
        return map;
    }, [resumenPorDia]);

    // Agrupar las ventas cargadas actualmente por día del mes
    const groupedPageSales = useMemo(() => {
        const groups: {
            diaKey: string;
            diaHeaderLabel: string;
            daySummary: ComisionDiaResumen | undefined;
            rows: ComisionVentaRow[];
        }[] = [];

        for (const sale of displayedVentas) {
            const last = groups[groups.length - 1];
            if (last && last.diaKey === sale.diaKey) {
                last.rows.push(sale);
            } else {
                groups.push({
                    diaKey: sale.diaKey,
                    diaHeaderLabel: sale.diaHeaderLabel,
                    daySummary: daySummaryMap.get(sale.diaKey),
                    rows: [sale],
                });
            }
        }
        return groups;
    }, [displayedVentas, daySummaryMap]);

    const periodoLabel = `Del 1 al ${filters.hastaDia} ${activeMonthInfo.short} ${activeYear}`;

    const navigateWithParams = (updates: Record<string, string | null>) => {
        const params = new URLSearchParams(searchParams.toString());

        for (const [key, value] of Object.entries(updates)) {
            const isDefault =
                !value ||
                value === 'all' ||
                (key === 'page' && value === '1') ||
                (key === 'vista' && value === 'detalle');
            if (isDefault) {
                params.delete(key);
            } else {
                params.set(key, value);
            }
        }

        const qs = params.toString();
        startTransition(() => {
            router.push(qs ? `/dashboard/comisiones?${qs}` : '/dashboard/comisiones', {
                scroll: false,
            });
        });
    };

    const navigateToMonth = (targetMesIso: string) => {
        const clampedMes = targetMesIso > today.isoMonth ? today.isoMonth : targetMesIso;
        const targetYear = Number(clampedMes.slice(0, 4));
        const targetMonthNum = Number(clampedMes.slice(5, 7));
        const targetDays = new Date(Date.UTC(targetYear, targetMonthNum, 0)).getUTCDate();
        const nextCutoff = clampedMes === today.isoMonth ? today.day : targetDays;

        navigateWithParams({
            mes: clampedMes === today.isoMonth ? null : clampedMes,
            hastaDia: clampedMes === today.isoMonth ? null : String(nextCutoff),
            page: '1',
        });
    };

    const handleMonthOrYearChange = (nextYear: number, nextMonthCode: string) => {
        navigateToMonth(`${nextYear}-${nextMonthCode}`);
    };

    // Cargar el siguiente lote de 20 ventas bajo demanda y agregarlo sin recargar toda la página
    const loadedEndOffset = loadedOffsetStart + displayedVentas.length;
    const remainingSalesInMonth = Math.max(0, totalCount - loadedEndOffset);

    const handleLoadMoreSales = async () => {
        if (isLoadingBatch || remainingSalesInMonth <= 0) return;
        setIsLoadingBatch(true);
        try {
            const res = await loadComisionesVentasBatchAction({
                filters,
                offset: loadedEndOffset,
                limit: pageSize,
            });
            if (!res.ok || !res.rows) {
                toast.error(res.error || 'No se pudieron cargar más ventas.');
                return;
            }
            if (res.rows.length > 0) {
                setDisplayedVentas((prev) => {
                    const seen = new Set(prev.map((r) => r.ventaId));
                    const nextUnique = res.rows!.filter((r) => !seen.has(r.ventaId));
                    return [...prev, ...nextUnique];
                });
                const nextEnd = loadedEndOffset + res.rows.length;
                setActivePage(Math.min(totalPages, Math.ceil(nextEnd / pageSize)));
            }
        } catch {
            toast.error('Error de conexión al solicitar más ventas.');
        } finally {
            setIsLoadingBatch(false);
        }
    };

    // Navegar a una página exacta de 20 ventas bajo demanda sin re-escanear totales ni catálogos
    const handleGoToPage = async (targetPage: number) => {
        if (isLoadingBatch || targetPage < 1 || targetPage > totalPages) return;
        const targetOffset = (targetPage - 1) * pageSize;
        setIsLoadingBatch(true);
        try {
            const res = await loadComisionesVentasBatchAction({
                filters,
                offset: targetOffset,
                limit: pageSize,
            });
            if (!res.ok || !res.rows) {
                toast.error(res.error || 'No se pudo cargar la página solicitada.');
                return;
            }
            setDisplayedVentas(res.rows);
            setLoadedOffsetStart(targetOffset);
            setActivePage(targetPage);

            // Sincronizar ?page en la URL sin disparar re-render completo de RSC
            if (typeof window !== 'undefined') {
                const url = new URL(window.location.href);
                if (targetPage === 1) {
                    url.searchParams.delete('page');
                } else {
                    url.searchParams.set('page', String(targetPage));
                }
                window.history.replaceState(null, '', url.pathname + url.search);
            }
        } catch {
            toast.error('Error de conexión al cambiar de página.');
        } finally {
            setIsLoadingBatch(false);
        }
    };

    const handleSearchChange = (value: string) => {
        setSearchInput(value);
        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }
        searchTimerRef.current = setTimeout(() => {
            navigateWithParams({
                search: value.trim() || null,
                page: '1',
            });
        }, 300);
    };

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }
        navigateWithParams({
            search: searchInput.trim() || null,
            page: '1',
        });
    };

    const handleClearAll = () => {
        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }
        setSearchInput('');
        startTransition(() => {
            router.push('/dashboard/comisiones', { scroll: false });
        });
    };

    const isFiltered = Boolean(
        filters.mes !== today.isoMonth ||
            filters.hastaDia !== defaultCutoffForMonth ||
            (isAdmin && filters.vendedorId !== 'all') ||
            (isAdmin && filters.sucursalId !== 'all') ||
            filters.search
    );

    const openEditRate = (vendedorOption: ComisionVendedorOption) => {
        setEditingVendedor(vendedorOption);
        setIsConfigOpen(true);
    };

    const editingVendorSalesTotal = useMemo(() => {
        if (!editingVendedor) return 0;
        return (
            resumenPorVendedor.find((r) => r.vendedorId === editingVendedor.id)?.montoVendido ?? 0
        );
    }, [editingVendedor, resumenPorVendedor]);

    const handleExportCSV = async () => {
        try {
            setIsExporting(true);
            const res = await exportarComisionesCSVAction(filters);
            if (!res.success || !res.csvContent) {
                toast.error(res.error || 'No se pudo generar la liquidación CSV.');
                return;
            }

            const blob = new Blob([res.csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const sellerSlug = selectedVendedor
                ? `_${selectedVendedor.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`
                : '';
            link.setAttribute('href', url);
            link.setAttribute(
                'download',
                `comisiones_${filters.mes}_hasta_dia_${filters.hastaDia}${sellerSlug}.csv`
            );
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            toast.success(
                `Liquidación exportada (${res.count} ventas · Total ${formatSoles(res.totalComision ?? 0)}).`
            );
        } catch {
            toast.error('Ocurrió un error al descargar el archivo CSV.');
        } finally {
            setIsExporting(false);
        }
    };

    const { pages, showLeftEllipsis, showRightEllipsis } = usePagination({
        currentPage: activePage,
        totalPages,
        paginationItemsToDisplay: 5,
    });

    const isBusy = isPending || isLoadingBatch;
    const rangeStart = totalCount === 0 ? 0 : loadedOffsetStart + 1;
    const rangeEnd = Math.min(loadedEndOffset, totalCount);

    const subtitleText = selectedVendedor
        ? `${periodoLabel} · ${selectedVendedor.name}`
        : isAdmin
          ? `${periodoLabel} · Todos los vendedores`
          : `${periodoLabel} · Tus comisiones`;

    return (
        <div className="flex flex-col gap-6 w-full">
            {/* Encabezado con paginación mensual directa */}
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                            Comisiones por ventas
                        </h1>
                        {isCurrentMonth && (
                            <span className="inline-flex items-center rounded-md bg-muted px-2.5 py-0.5 text-[13px] font-medium text-muted-foreground">
                                Mes en curso
                            </span>
                        )}
                        {isBusy && (
                            <Loader2
                                className="size-4 text-primary animate-spin shrink-0"
                                aria-label="Cargando ventas del servidor"
                            />
                        )}
                    </div>
                    <p className="text-[15px] text-muted-foreground leading-relaxed tabular-nums">
                        {subtitleText}
                    </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {/* Paginador mensual rápido: solo carga el mes solicitado */}
                    <div
                        role="group"
                        aria-label="Navegar entre meses"
                        className="inline-flex items-center rounded-lg bg-muted/55 p-1 gap-0.5"
                    >
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => navigateToMonth(prevMonthIso)}
                            aria-label={`Ver ${formatMonthDisplay(prevMonthIso)}`}
                            title={`Cargar ${formatMonthDisplay(prevMonthIso)}`}
                            className="h-7 px-2 text-[13px] gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <ChevronLeft className="size-3.5" />
                            <span className="hidden sm:inline">Mes anterior</span>
                        </Button>

                        <span className="px-2.5 text-[13px] font-medium text-foreground tabular-nums whitespace-nowrap">
                            {activeMonthInfo.label} {activeYear}
                        </span>

                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isBusy || !canGoNextMonth}
                            onClick={() => navigateToMonth(nextMonthIso)}
                            aria-label={`Ver ${formatMonthDisplay(nextMonthIso)}`}
                            title={
                                canGoNextMonth
                                    ? `Cargar ${formatMonthDisplay(nextMonthIso)}`
                                    : 'Ya estás en el mes en curso'
                            }
                            className="h-7 px-2 text-[13px] gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <span className="hidden sm:inline">Siguiente</span>
                            <ChevronRight className="size-3.5" />
                        </Button>
                    </div>

                    {isFiltered && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleClearAll}
                            disabled={isBusy}
                            className="h-9 px-3 text-sm gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <RotateCcw className="size-3.5" />
                            <span>Mes actual</span>
                        </Button>
                    )}

                    {isAdmin && selectedVendedor && (
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => openEditRate(selectedVendedor)}
                            className="h-9 px-3.5 text-sm font-medium gap-1.5 cursor-pointer"
                        >
                            <SlidersHorizontal className="size-3.5" />
                            <span>Ajustar tasa</span>
                        </Button>
                    )}

                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={handleExportCSV}
                        disabled={isExporting || totalCount === 0}
                        className="h-9 px-3.5 text-sm font-medium gap-1.5 cursor-pointer"
                    >
                        {isExporting ? (
                            <>
                                <Loader2 className="size-3.5 animate-spin" />
                                <span>Exportando...</span>
                            </>
                        ) : (
                            <>
                                <Download className="size-3.5" />
                                <span>Exportar CSV</span>
                            </>
                        )}
                    </Button>
                </div>
            </header>

            {/* Banda focal asimétrica de liquidación a pagar */}
            <section
                aria-label="Resumen de comisiones a pagar"
                className="rounded-xl bg-muted/45 p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
                <div className="lg:col-span-5 space-y-1">
                    <div className="text-[13px] font-medium text-muted-foreground">
                        {selectedVendedor
                            ? `Total a pagar a ${selectedVendedor.name}`
                            : 'Total en comisiones a pagar'}
                    </div>
                    <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                        {formatSoles(metrics.totalComisionAPagar)}
                    </div>
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                        {periodoLabel} · {metrics.ventasValidas}{' '}
                        {metrics.ventasValidas === 1 ? 'venta comisionable' : 'ventas comisionables'}
                        {metrics.ventasAnuladas > 0
                            ? ` · ${metrics.ventasAnuladas} ${
                                  metrics.ventasAnuladas === 1 ? 'anulada' : 'anuladas'
                              }`
                            : ''}
                    </p>
                </div>

                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-5 sm:gap-6">
                    <div className="space-y-0.5">
                        <div className="text-[13px] text-muted-foreground">Ventas del corte</div>
                        <div className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {formatSoles(metrics.montoTotalVendido)}
                        </div>
                        <div className="text-[13px] text-muted-foreground tabular-nums">
                            {metrics.ventasConSaldo > 0
                                ? `${metrics.ventasConSaldo} con saldo pendiente`
                                : 'Todas liquidadas'}
                        </div>
                    </div>

                    <div className="space-y-0.5">
                        <div className="text-[13px] text-muted-foreground">
                            {selectedVendedor ? 'Porcentaje del vendedor' : 'Tasa efectiva'}
                        </div>
                        <div className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {selectedVendedor
                                ? formatPercent(selectedVendedor.tasaComision)
                                : formatPercent(metrics.tasaEfectivaPromedio)}
                        </div>
                        <div className="text-[13px] text-muted-foreground tabular-nums">
                            {selectedVendedor
                                ? selectedVendedor.origenTasa === 'personalizada'
                                    ? 'Tasa personalizada'
                                    : 'Tasa general del sistema'
                                : `General: ${formatPercent(defaultRate)}`}
                        </div>
                    </div>

                    <div className="space-y-0.5 col-span-2 sm:col-span-1">
                        <div className="text-[13px] text-muted-foreground">Promedio diario</div>
                        <div className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {formatSoles(metrics.comisionPromedioDiaria)}
                        </div>
                        <div className="text-[13px] text-muted-foreground tabular-nums">
                            {metrics.diasConVentas}{' '}
                            {metrics.diasConVentas === 1 ? 'día con ventas' : 'días con ventas'}
                        </div>
                    </div>
                </div>
            </section>

            {/* Controles de filtrado: Vendedor, Mes, Año, Día de corte (hasta) y Vista */}
            <section aria-label="Filtros de comisiones" className="space-y-3.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
                        {isAdmin ? (
                            <div className="relative col-span-2 sm:col-span-1">
                                <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                                <select
                                    aria-label="Filtrar por vendedor"
                                    value={filters.vendedorId}
                                    onChange={(e) =>
                                        navigateWithParams({
                                            vendedorId:
                                                e.target.value === 'all' ? null : e.target.value,
                                            page: '1',
                                        })
                                    }
                                    className="h-10 w-full sm:w-auto sm:min-w-52 rounded-md border border-border/80 bg-background pl-9 pr-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                                >
                                    <option value="all">Todos los vendedores</option>
                                    {vendedores.map((v) => (
                                        <option key={v.id} value={v.id}>
                                            {v.name} ({formatPercent(v.tasaComision)})
                                        </option>
                                    ))}
                                </select>
                            </div>
                        ) : (
                            <div className="col-span-2 sm:col-span-1 inline-flex h-10 items-center gap-2 rounded-md bg-muted/50 px-3 text-sm text-foreground">
                                <User className="size-4 text-muted-foreground" />
                                <span>{selectedVendedor?.name || 'Mis ventas'}</span>
                            </div>
                        )}

                        {/* Mes */}
                        <select
                            aria-label="Seleccionar mes"
                            value={activeMonthCode}
                            onChange={(e) => handleMonthOrYearChange(activeYear, e.target.value)}
                            className="h-10 rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                        >
                            {MONTH_OPTIONS.map((m) => {
                                const optionIso = `${activeYear}-${m.value}`;
                                const isFuture = optionIso > today.isoMonth;
                                return (
                                    <option key={m.value} value={m.value} disabled={isFuture}>
                                        {m.label}
                                    </option>
                                );
                            })}
                        </select>

                        {/* Año */}
                        <select
                            aria-label="Seleccionar año"
                            value={String(activeYear)}
                            onChange={(e) =>
                                handleMonthOrYearChange(Number(e.target.value), activeMonthCode)
                            }
                            className="h-10 rounded-md border border-border/80 bg-background px-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                        >
                            {yearOptions.map((yr) => (
                                <option key={yr} value={String(yr)}>
                                    {yr}
                                </option>
                            ))}
                        </select>

                        {/* Hasta el día del mes */}
                        <div className="relative col-span-2 sm:col-span-1">
                            <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                            <select
                                aria-label="Corte hasta el día del mes"
                                value={String(filters.hastaDia)}
                                onChange={(e) =>
                                    navigateWithParams({
                                        hastaDia: e.target.value,
                                        page: '1',
                                    })
                                }
                                className="h-10 w-full sm:w-auto rounded-md border border-border/80 bg-background pl-9 pr-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                            >
                                {dayOptions.map((d) => {
                                    const isTodayDay = isCurrentMonth && d === today.day;
                                    const isEndOfMonth = d === daysInMonth;
                                    const suffix = isTodayDay
                                        ? ' · Hoy'
                                        : isEndOfMonth
                                          ? ' · Fin de mes'
                                          : '';
                                    return (
                                        <option key={d} value={String(d)}>
                                            Hasta el {d} {activeMonthInfo.short}
                                            {suffix}
                                        </option>
                                    );
                                })}
                            </select>
                        </div>
                    </div>

                    {/* Atajos rápidos de día de corte dentro del mes */}
                    <div
                        role="group"
                        aria-label="Atajos de corte del mes"
                        className="inline-flex items-center gap-1 rounded-lg bg-muted/45 p-1 self-start lg:self-auto"
                    >
                        <button
                            type="button"
                            onClick={() =>
                                navigateWithParams({
                                    hastaDia: String(Math.min(15, daysInMonth)),
                                    page: '1',
                                })
                            }
                            className={`rounded-md px-2.5 py-1.5 text-[13px] tabular-nums transition-[background-color,color] duration-150 cursor-pointer ${
                                filters.hastaDia === Math.min(15, daysInMonth)
                                    ? 'bg-background text-foreground font-medium'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            Quincena (15)
                        </button>

                        {isCurrentMonth && today.day !== 15 && today.day !== daysInMonth && (
                            <button
                                type="button"
                                onClick={() =>
                                    navigateWithParams({
                                        hastaDia: String(today.day),
                                        page: '1',
                                    })
                                }
                                className={`rounded-md px-2.5 py-1.5 text-[13px] tabular-nums transition-[background-color,color] duration-150 cursor-pointer ${
                                    filters.hastaDia === today.day
                                        ? 'bg-background text-foreground font-medium'
                                        : 'text-muted-foreground hover:text-foreground'
                                }`}
                            >
                                Hoy ({today.day})
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() =>
                                navigateWithParams({
                                    hastaDia: String(daysInMonth),
                                    page: '1',
                                })
                            }
                            className={`rounded-md px-2.5 py-1.5 text-[13px] tabular-nums transition-[background-color,color] duration-150 cursor-pointer ${
                                filters.hastaDia === daysInMonth
                                    ? 'bg-background text-foreground font-medium'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            Mes completo ({daysInMonth})
                        </button>
                    </div>
                </div>

                {/* Fila secundaria: Búsqueda + Sucursal + Cambio de vista (Detalle vs Diario) */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex flex-col sm:flex-row gap-2.5 flex-1 min-w-0">
                        <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0">
                            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                            <Input
                                type="text"
                                value={searchInput}
                                onChange={(e) => handleSearchChange(e.target.value)}
                                placeholder="Buscar por N° de recibo, cliente o vendedor..."
                                aria-label="Buscar venta en comisiones"
                                className="h-9 pl-9 pr-9 text-sm bg-background border-border/80"
                            />
                            {searchInput && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (searchTimerRef.current) {
                                            clearTimeout(searchTimerRef.current);
                                        }
                                        setSearchInput('');
                                        navigateWithParams({ search: null, page: '1' });
                                    }}
                                    aria-label="Limpiar búsqueda"
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                    <X className="size-4" />
                                </button>
                            )}
                        </form>

                        {isAdmin && sucursales.length > 0 && (
                            <select
                                aria-label="Filtrar por sucursal"
                                value={filters.sucursalId}
                                onChange={(e) =>
                                    navigateWithParams({
                                        sucursalId:
                                            e.target.value === 'all' ? null : e.target.value,
                                        page: '1',
                                    })
                                }
                                className="h-9 rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                            >
                                <option value="all">Todas las sucursales</option>
                                {sucursales.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.nombre}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>

                    <div
                        role="tablist"
                        aria-label="Modo de visualización de la tabla"
                        className="inline-flex items-center gap-1 rounded-lg bg-muted/55 p-1 self-start md:self-auto"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={vista === 'detalle'}
                            onClick={() => navigateWithParams({ vista: 'detalle' })}
                            className={`rounded-md px-3 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer ${
                                vista === 'detalle'
                                    ? 'bg-background text-foreground font-medium'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            Detalle por venta
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={vista === 'diario'}
                            onClick={() => navigateWithParams({ vista: 'diario' })}
                            className={`rounded-md px-3 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer ${
                                vista === 'diario'
                                    ? 'bg-background text-foreground font-medium'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            Resumen diario ({resumenPorDia.length})
                        </button>
                    </div>
                </div>
            </section>

            {/* Resumen de liquidación por vendedor (cuando el admin ve todos los vendedores) */}
            {isAdmin && filters.vendedorId === 'all' && resumenPorVendedor.length > 0 && (
                <section aria-label="Liquidación por vendedor" className="space-y-2.5">
                    <div className="flex items-baseline justify-between gap-2">
                        <h2 className="text-sm font-semibold text-foreground">
                            Liquidación por vendedor ({periodoLabel})
                        </h2>
                        <span className="text-[13px] text-muted-foreground">
                            Selecciona un vendedor para filtrar sus ventas
                        </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                        {resumenPorVendedor.map((item) => {
                            const vendorOption = vendedores.find((v) => v.id === item.vendedorId);
                            return (
                                <div
                                    key={item.vendedorId}
                                    onClick={() =>
                                        navigateWithParams({
                                            vendedorId: item.vendedorId,
                                            page: '1',
                                        })
                                    }
                                    className="rounded-xl bg-muted/35 hover:bg-muted/55 p-4 transition-[background-color] duration-150 cursor-pointer flex items-center justify-between gap-3"
                                >
                                    <div className="min-w-0 space-y-0.5">
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-semibold text-foreground truncate">
                                                {item.vendedorNombre}
                                            </span>
                                            <span className="rounded bg-background px-1.5 py-0.5 text-xs font-medium text-foreground tabular-nums shrink-0">
                                                {formatPercent(item.tasaComision)}
                                            </span>
                                        </div>
                                        <div className="text-[13px] text-muted-foreground tabular-nums">
                                            {item.ventasValidas}{' '}
                                            {item.ventasValidas === 1 ? 'venta' : 'ventas'} ·{' '}
                                            {formatSoles(item.montoVendido)}
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                        <div className="text-right">
                                            <div className="text-base font-semibold text-foreground tabular-nums">
                                                {formatSoles(item.totalAPagar)}
                                            </div>
                                            <div className="text-xs text-muted-foreground">
                                                A pagar
                                            </div>
                                        </div>

                                        {vendorOption && (
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openEditRate(vendorOption);
                                                }}
                                                aria-label={`Editar porcentaje de ${item.vendedorNombre}`}
                                                title="Editar porcentaje de comisión"
                                                className="rounded-md p-1.5 text-muted-foreground hover:text-foreground hover:bg-background transition-[background-color,color] duration-150 cursor-pointer"
                                            >
                                                <Percent className="size-3.5" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}

            {/* Tabla principal */}
            {vista === 'diario' ? (
                /* Modo Resumen Diario */
                <div
                    className={`rounded-xl bg-card border border-border/80 overflow-hidden transition-opacity duration-150 ${
                        isBusy ? 'opacity-55 pointer-events-none' : 'opacity-100'
                    }`}
                >
                    <Table className="min-w-175">
                        <TableHeader className="bg-muted/45">
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground">
                                    Día del mes
                                </TableHead>
                                <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground text-right">
                                    Ventas
                                </TableHead>
                                <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground text-right">
                                    Vendedores
                                </TableHead>
                                <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground text-right">
                                    Total vendido
                                </TableHead>
                                <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground text-right">
                                    % Comisión
                                </TableHead>
                                <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground text-right">
                                    Comisión del día
                                </TableHead>
                            </TableRow>
                        </TableHeader>

                        <TableBody>
                            {resumenPorDia.length > 0 ? (
                                resumenPorDia.map((day) => (
                                    <TableRow
                                        key={day.diaKey}
                                        className="hover:bg-muted/35 transition-[background-color] duration-150"
                                    >
                                        <TableCell className="px-4 py-3">
                                            <div className="text-sm font-medium text-foreground">
                                                {day.diaHeaderLabel}
                                            </div>
                                            {day.ventasAnuladas > 0 && (
                                                <div className="text-[13px] text-muted-foreground tabular-nums">
                                                    {day.ventasAnuladas}{' '}
                                                    {day.ventasAnuladas === 1
                                                        ? 'anulada'
                                                        : 'anuladas'}
                                                </div>
                                            )}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-sm text-foreground tabular-nums">
                                            {day.ventasValidas}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-sm text-muted-foreground tabular-nums">
                                            {day.vendedoresCount}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-sm font-medium text-foreground tabular-nums">
                                            {formatSoles(day.montoVendido)}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-sm text-muted-foreground tabular-nums">
                                            {formatPercent(day.tasaPromedio)}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-sm font-semibold text-foreground tabular-nums">
                                            {formatSoles(day.montoComision)}
                                        </TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                <TableRow className="hover:bg-transparent">
                                    <TableCell colSpan={6} className="py-12 px-6 text-center">
                                        <div className="max-w-md mx-auto space-y-2.5">
                                            <Receipt className="size-8 mx-auto text-muted-foreground/60" />
                                            <p className="text-[15px] font-medium text-foreground">
                                                Sin ventas en {periodoLabel}
                                            </p>
                                            <p className="text-sm text-muted-foreground">
                                                No se registraron ventas para este mes y corte. Puedes consultar el mes anterior bajo demanda.
                                            </p>
                                            <div className="pt-1 flex items-center justify-center gap-2">
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() => navigateToMonth(prevMonthIso)}
                                                    className="h-9 text-sm gap-1.5 cursor-pointer"
                                                >
                                                    <ChevronLeft className="size-4" />
                                                    <span>Ver {formatMonthDisplay(prevMonthIso)}</span>
                                                </Button>
                                            </div>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>

                        {resumenPorDia.length > 0 && (
                            <TableFooter>
                                <TableRow>
                                    <TableCell className="px-4 py-3 text-sm font-semibold text-foreground">
                                        Total del corte ({periodoLabel})
                                    </TableCell>
                                    <TableCell className="px-4 py-3 text-right text-sm font-semibold text-foreground tabular-nums">
                                        {metrics.ventasValidas}
                                    </TableCell>
                                    <TableCell className="px-4 py-3 text-right text-sm text-muted-foreground">
                                        —
                                    </TableCell>
                                    <TableCell className="px-4 py-3 text-right text-sm font-semibold text-foreground tabular-nums">
                                        {formatSoles(metrics.montoTotalVendido)}
                                    </TableCell>
                                    <TableCell className="px-4 py-3 text-right text-sm font-medium text-muted-foreground tabular-nums">
                                        {formatPercent(metrics.tasaEfectivaPromedio)}
                                    </TableCell>
                                    <TableCell className="px-4 py-3 text-right text-base font-semibold text-foreground tabular-nums">
                                        {formatSoles(metrics.totalComisionAPagar)}
                                    </TableCell>
                                </TableRow>
                            </TableFooter>
                        )}
                    </Table>
                </div>
            ) : (
                /* Modo Detalle por venta agrupado por día */
                <>
                    {/* Vista móvil y tablet (< lg) */}
                    <div
                        className={`lg:hidden space-y-5 transition-opacity duration-150 ${
                            isBusy ? 'opacity-60 pointer-events-none' : 'opacity-100'
                        }`}
                    >
                        {groupedPageSales.length > 0 ? (
                            groupedPageSales.map((group) => (
                                <div key={group.diaKey} className="space-y-2.5">
                                    <div className="flex items-baseline justify-between gap-2 px-1">
                                        <span className="text-sm font-semibold text-foreground">
                                            {group.diaHeaderLabel}
                                        </span>
                                        {group.daySummary && (
                                            <span className="text-[13px] font-medium text-muted-foreground tabular-nums">
                                                Comisión día: {formatSoles(group.daySummary.montoComision)}
                                            </span>
                                        )}
                                    </div>

                                    {group.rows.map((v) => (
                                        <div
                                            key={v.ventaId}
                                            className="rounded-xl bg-muted/40 p-4 space-y-3"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0 space-y-0.5">
                                                    <div className="text-sm font-semibold text-foreground tabular-nums truncate">
                                                        {v.numeroRecibo} · {v.horaFormateada}
                                                    </div>
                                                    <div className="text-[13px] text-muted-foreground truncate">
                                                        {v.vendedorNombre} · {v.sucursalNombre}
                                                    </div>
                                                </div>
                                                <div className="shrink-0">
                                                    {renderVentaEstadoBadge(v)}
                                                </div>
                                            </div>

                                            <div className="grid grid-cols-3 gap-2 text-[13px]">
                                                <div>
                                                    <div className="text-muted-foreground">Venta</div>
                                                    <div
                                                        className={`font-medium tabular-nums ${
                                                            v.anulado
                                                                ? 'line-through text-muted-foreground'
                                                                : 'text-foreground'
                                                        }`}
                                                    >
                                                        {formatSoles(v.totalVenta)}
                                                    </div>
                                                </div>
                                                <div>
                                                    <div className="text-muted-foreground">% Com.</div>
                                                    <div className="font-medium text-foreground tabular-nums">
                                                        {formatPercent(v.porcentajeComision)}
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-muted-foreground">A pagar</div>
                                                    <div className="font-semibold text-foreground tabular-nums">
                                                        {formatSoles(v.montoComision)}
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="text-[13px] text-muted-foreground truncate">
                                                {v.clienteNombre} · {v.metodoPagoNombre}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ))
                        ) : (
                            <div className="rounded-xl bg-muted/40 p-8 text-center space-y-2.5">
                                <Receipt className="size-8 mx-auto text-muted-foreground/60" />
                                <p className="text-[15px] font-medium text-foreground">
                                    Sin ventas en {periodoLabel}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                    No hay ventas registradas en este mes hasta el día de corte.
                                </p>
                                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => navigateToMonth(prevMonthIso)}
                                        className="h-9 text-sm gap-1.5 cursor-pointer"
                                    >
                                        <ChevronLeft className="size-4" />
                                        <span>Ver {formatMonthDisplay(prevMonthIso)}</span>
                                    </Button>
                                    {isFiltered && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={handleClearAll}
                                            className="h-9 text-sm cursor-pointer"
                                        >
                                            Volver al mes actual
                                        </Button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Vista escritorio (>= lg) */}
                    <div className="hidden lg:block rounded-xl bg-card border border-border/80 overflow-hidden">
                        <Table className="min-w-215">
                            <TableHeader className="bg-muted/45">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground">
                                        Hora y recibo
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground">
                                        Vendedor
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground">
                                        Cliente y pago
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground">
                                        Estado
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground text-right">
                                        Monto venta
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground text-right">
                                        % Comisión
                                    </TableHead>
                                    <TableHead className="h-11 px-4 text-[13px] font-semibold text-foreground text-right">
                                        Comisión a pagar
                                    </TableHead>
                                </TableRow>
                            </TableHeader>

                            <TableBody
                                className={`transition-opacity duration-150 ${
                                    isBusy ? 'opacity-55 pointer-events-none' : 'opacity-100'
                                }`}
                            >
                                {groupedPageSales.length > 0 ? (
                                    groupedPageSales.map((group) => (
                                        <Fragment key={group.diaKey}>
                                            {/* Fila agrupadora del día */}
                                            <TableRow className="bg-muted/35 hover:bg-muted/35">
                                                <TableCell
                                                    colSpan={4}
                                                    className="px-4 py-2.5 text-[13px] font-semibold text-foreground"
                                                >
                                                    <span>{group.diaHeaderLabel}</span>
                                                    {group.daySummary && (
                                                        <span className="ml-2 font-normal text-muted-foreground tabular-nums">
                                                            · {group.daySummary.ventasValidas}{' '}
                                                            {group.daySummary.ventasValidas === 1
                                                                ? 'venta'
                                                                : 'ventas'}
                                                        </span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="px-4 py-2.5 text-right text-[13px] font-medium text-muted-foreground tabular-nums">
                                                    {group.daySummary
                                                        ? formatSoles(group.daySummary.montoVendido)
                                                        : '—'}
                                                </TableCell>
                                                <TableCell className="px-4 py-2.5 text-right text-[13px] text-muted-foreground">
                                                    Subtotal día
                                                </TableCell>
                                                <TableCell className="px-4 py-2.5 text-right text-[13px] font-semibold text-foreground tabular-nums">
                                                    {group.daySummary
                                                        ? formatSoles(group.daySummary.montoComision)
                                                        : '—'}
                                                </TableCell>
                                            </TableRow>

                                            {/* Ventas individuales de ese día */}
                                            {group.rows.map((v) => (
                                                <TableRow
                                                    key={v.ventaId}
                                                    className="hover:bg-muted/25 transition-[background-color] duration-150"
                                                >
                                                    <TableCell className="px-4 py-3 align-middle">
                                                        <div className="text-sm font-medium text-foreground tabular-nums whitespace-nowrap">
                                                            {v.numeroRecibo}
                                                        </div>
                                                        <div className="text-[13px] text-muted-foreground tabular-nums">
                                                            {v.horaFormateada} · {v.tipoReciboNombre} ·{' '}
                                                            {v.sucursalNombre}
                                                        </div>
                                                    </TableCell>

                                                    <TableCell className="px-4 py-3 align-middle">
                                                        {isAdmin && filters.vendedorId === 'all' ? (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    navigateWithParams({
                                                                        vendedorId: v.vendedorId,
                                                                        page: '1',
                                                                    })
                                                                }
                                                                className="text-sm font-medium text-foreground hover:underline text-left cursor-pointer"
                                                            >
                                                                {v.vendedorNombre}
                                                            </button>
                                                        ) : (
                                                            <span className="text-sm font-medium text-foreground">
                                                                {v.vendedorNombre}
                                                            </span>
                                                        )}
                                                    </TableCell>

                                                    <TableCell className="px-4 py-3 align-middle max-w-56">
                                                        <div
                                                            className="text-sm text-foreground truncate"
                                                            title={v.clienteNombre}
                                                        >
                                                            {v.clienteNombre}
                                                        </div>
                                                        <div className="text-[13px] text-muted-foreground truncate">
                                                            {v.metodoPagoNombre}
                                                        </div>
                                                    </TableCell>

                                                    <TableCell className="px-4 py-3 align-middle">
                                                        {renderVentaEstadoBadge(v)}
                                                    </TableCell>

                                                    <TableCell className="px-4 py-3 align-middle text-right">
                                                        <span
                                                            className={`text-sm tabular-nums whitespace-nowrap ${
                                                                v.anulado
                                                                    ? 'line-through text-muted-foreground'
                                                                    : 'text-foreground font-medium'
                                                            }`}
                                                        >
                                                            {formatSoles(v.totalVenta)}
                                                        </span>
                                                    </TableCell>

                                                    <TableCell className="px-4 py-3 align-middle text-right">
                                                        <div className="text-sm font-medium text-foreground tabular-nums">
                                                            {formatPercent(v.porcentajeComision)}
                                                        </div>
                                                        <div className="text-xs text-muted-foreground">
                                                            {v.origenComision === 'personalizada'
                                                                ? 'Personalizada'
                                                                : 'General'}
                                                        </div>
                                                    </TableCell>

                                                    <TableCell className="px-4 py-3 align-middle text-right">
                                                        <span
                                                            className={`text-sm font-semibold tabular-nums whitespace-nowrap ${
                                                                v.anulado
                                                                    ? 'text-muted-foreground'
                                                                    : 'text-foreground'
                                                            }`}
                                                        >
                                                            {formatSoles(v.montoComision)}
                                                        </span>
                                                        {v.anulado && (
                                                            <div className="text-xs text-muted-foreground">
                                                                No comisiona
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </Fragment>
                                    ))
                                ) : (
                                    <TableRow className="hover:bg-transparent">
                                        <TableCell colSpan={7} className="py-12 px-6 text-center">
                                            <div className="max-w-md mx-auto space-y-2.5">
                                                <Receipt className="size-8 mx-auto text-muted-foreground/60" />
                                                <p className="text-[15px] font-medium text-foreground">
                                                    Sin ventas en {periodoLabel}
                                                </p>
                                                <p className="text-sm text-muted-foreground">
                                                    Solo se consultó {activeMonthInfo.label.toLowerCase()} {activeYear}. Puedes cargar meses anteriores bajo demanda.
                                                </p>
                                                <div className="pt-1 flex items-center justify-center gap-2">
                                                    <Button
                                                        type="button"
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() => navigateToMonth(prevMonthIso)}
                                                        className="h-9 text-sm gap-1.5 cursor-pointer"
                                                    >
                                                        <ChevronLeft className="size-4" />
                                                        <span>
                                                            Ver {formatMonthDisplay(prevMonthIso)}
                                                        </span>
                                                    </Button>
                                                    {isFiltered && (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={handleClearAll}
                                                            className="h-9 text-sm cursor-pointer"
                                                        >
                                                            Volver al mes actual
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>

                            {groupedPageSales.length > 0 && (
                                <TableFooter>
                                    <TableRow>
                                        <TableCell
                                            colSpan={4}
                                            className="px-4 py-3 text-sm font-semibold text-foreground"
                                        >
                                            {selectedVendedor
                                                ? `Total acumulado a pagar a ${selectedVendedor.name} (${periodoLabel})`
                                                : `Total acumulado del periodo (${periodoLabel})`}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-sm font-semibold text-foreground tabular-nums">
                                            {formatSoles(metrics.montoTotalVendido)}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-sm font-medium text-muted-foreground tabular-nums">
                                            {formatPercent(metrics.tasaEfectivaPromedio)}
                                        </TableCell>
                                        <TableCell className="px-4 py-3 text-right text-base font-semibold text-foreground tabular-nums">
                                            {formatSoles(metrics.totalComisionAPagar)}
                                        </TableCell>
                                    </TableRow>
                                </TableFooter>
                            )}
                        </Table>
                    </div>
                </>
            )}

            {/* Barra de paginación bajo demanda: lotes de 20 ventas dentro del mes + navegación entre meses */}
            <div className="flex flex-col gap-3 pt-1">
                {vista === 'detalle' && totalCount > 0 && (
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                        <p className="text-[13px] text-muted-foreground tabular-nums">
                            Mostrando {rangeStart}–{rangeEnd} de {totalCount}{' '}
                            {totalCount === 1 ? 'venta' : 'ventas'} de{' '}
                            {activeMonthInfo.label.toLowerCase()} {activeYear} · Página {activePage}{' '}
                            de {totalPages}
                        </p>

                        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2">
                            {remainingSalesInMonth > 0 && (
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={isBusy}
                                    onClick={handleLoadMoreSales}
                                    className="h-8 px-3 text-[13px] font-medium gap-1.5 cursor-pointer"
                                >
                                    {isLoadingBatch ? (
                                        <>
                                            <Loader2 className="size-3.5 animate-spin" />
                                            <span>Cargando...</span>
                                        </>
                                    ) : (
                                        <>
                                            <Plus className="size-3.5" />
                                            <span className="tabular-nums">
                                                Cargar {Math.min(pageSize, remainingSalesInMonth)}{' '}
                                                más ({remainingSalesInMonth} restantes)
                                            </span>
                                        </>
                                    )}
                                </Button>
                            )}

                            {totalPages > 1 && (
                                <Pagination className="w-auto mx-0">
                                    <PaginationContent>
                                        <PaginationItem>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                disabled={activePage <= 1 || isBusy}
                                                onClick={() => handleGoToPage(activePage - 1)}
                                                aria-label="Página anterior"
                                                className="h-8 px-2.5 text-[13px] gap-1 cursor-pointer"
                                            >
                                                <ChevronLeft className="size-4" />
                                                <span>Anterior</span>
                                            </Button>
                                        </PaginationItem>

                                        {showLeftEllipsis && (
                                            <>
                                                <PaginationItem>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={isBusy}
                                                        onClick={() => handleGoToPage(1)}
                                                        className="h-8 w-8 p-0 text-[13px] tabular-nums cursor-pointer"
                                                    >
                                                        1
                                                    </Button>
                                                </PaginationItem>
                                                <PaginationItem>
                                                    <PaginationEllipsis />
                                                </PaginationItem>
                                            </>
                                        )}

                                        {pages.map((pageNumber) => {
                                            const isActive = pageNumber === activePage;
                                            return (
                                                <PaginationItem key={pageNumber}>
                                                    <Button
                                                        type="button"
                                                        variant={isActive ? 'default' : 'ghost'}
                                                        size="sm"
                                                        disabled={isBusy}
                                                        onClick={() => handleGoToPage(pageNumber)}
                                                        aria-current={isActive ? 'page' : undefined}
                                                        className="h-8 w-8 p-0 text-[13px] tabular-nums cursor-pointer"
                                                    >
                                                        {pageNumber}
                                                    </Button>
                                                </PaginationItem>
                                            );
                                        })}

                                        {showRightEllipsis && (
                                            <>
                                                <PaginationItem>
                                                    <PaginationEllipsis />
                                                </PaginationItem>
                                                <PaginationItem>
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="sm"
                                                        disabled={isBusy}
                                                        onClick={() => handleGoToPage(totalPages)}
                                                        className="h-8 w-8 p-0 text-[13px] tabular-nums cursor-pointer"
                                                    >
                                                        {totalPages}
                                                    </Button>
                                                </PaginationItem>
                                            </>
                                        )}

                                        <PaginationItem>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                disabled={activePage >= totalPages || isBusy}
                                                onClick={() => handleGoToPage(activePage + 1)}
                                                aria-label="Página siguiente"
                                                className="h-8 px-2.5 text-[13px] gap-1 cursor-pointer"
                                            >
                                                <span>Siguiente</span>
                                                <ChevronRight className="size-4" />
                                            </Button>
                                        </PaginationItem>
                                    </PaginationContent>
                                </Pagination>
                            )}
                        </div>
                    </div>
                )}

                {/* Paginación de periodos mensuales al pie para cargar otros meses solo cuando se pidan */}
                <div className="rounded-xl bg-muted/35 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-2.5">
                    <span className="text-[13px] text-muted-foreground tabular-nums">
                        {hasOlderRecords
                            ? `Solo se cargan las ventas de ${activeMonthInfo.label.toLowerCase()} ${activeYear}. Navega a otros meses cuando lo necesites.`
                            : `Viendo el mes más antiguo con ventas registradas (${activeMonthInfo.label.toLowerCase()} ${activeYear}).`}
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => navigateToMonth(prevMonthIso)}
                            className="h-8 px-3 text-[13px] gap-1.5 cursor-pointer"
                        >
                            <ChevronLeft className="size-3.5" />
                            <span>{formatMonthDisplay(prevMonthIso)}</span>
                        </Button>

                        {canGoNextMonth && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => navigateToMonth(nextMonthIso)}
                                className="h-8 px-3 text-[13px] gap-1.5 cursor-pointer"
                            >
                                <span>{formatMonthDisplay(nextMonthIso)}</span>
                                <ChevronRight className="size-3.5" />
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            <SheetConfigComision
                vendedor={editingVendedor}
                defaultRate={defaultRate}
                montoVendidoPeriodo={editingVendorSalesTotal}
                periodoLabel={periodoLabel}
                open={isConfigOpen}
                onOpenChange={setIsConfigOpen}
            />
        </div>
    );
}
