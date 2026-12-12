'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
    AlertCircle,
    Calendar,
    ChevronLeft,
    ChevronRight,
    Loader2,
    Plus,
    Receipt,
    RefreshCw,
    RotateCcw,
    Search,
    Store,
    X,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
    EgresoCajaAbiertaOption,
    EgresoEstadoFiltro,
    EgresoMotivo,
    EgresoMotivoFiltro,
    EgresoRow,
    EgresosFilters,
    EgresosPaginatedResponse,
    EgresoSucursalOption,
} from '@/interfaces/egresos';
import { getEgresosPaginatedAction } from '@/server/actions/egresos/get-egresos-action';
import { usePagination } from '@/hooks/use-pagination';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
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
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import ModalNuevoEgreso from './ModalNuevoEgreso';

interface TablaEgresosProps {
    initialData: EgresosPaginatedResponse;
    initialFilters: EgresosFilters;
    sucursales: EgresoSucursalOption[];
    cajasAbiertas: EgresoCajaAbiertaOption[];
    availableYears: number[];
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

const MOTIVO_OPTIONS: { value: EgresoMotivo; label: string }[] = [
    { value: 'compras', label: 'Compras' },
    { value: 'servicios', label: 'Servicios' },
    { value: 'remuneracion', label: 'Remuneración' },
    { value: 'administrativo', label: 'Administrativo' },
    { value: 'comision', label: 'Comisión' },
    { value: 'otros', label: 'Otros' },
];

const solesFormatter = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function formatSoles(value: number): string {
    return `S/ ${solesFormatter.format(value)}`;
}

function getLimaTodayParts(): {
    year: string;
    month: string;
    day: string;
    isoDate: string;
} {
    const parts = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'America/Lima',
    }).formatToParts(new Date());

    const year = parts.find((p) => p.type === 'year')?.value || String(new Date().getFullYear());
    const month = parts.find((p) => p.type === 'month')?.value || toTwoDigits(1);
    const day = parts.find((p) => p.type === 'day')?.value || toTwoDigits(1);
    return {
        year,
        month,
        day,
        isoDate: `${year}-${month}-${day}`,
    };
}

function formatDateLabel(isoDate: string): string {
    const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return isoDate;
    const monthItem = MONTH_OPTIONS.find((m) => m.value === match[2]);
    const shortMonth = monthItem ? monthItem.label.slice(0, 3).toLowerCase() : match[2];
    return `${Number(match[3])} ${shortMonth} ${match[1]}`;
}

function getMonthLabel(mesValue: string): string {
    return MONTH_OPTIONS.find((m) => m.value === mesValue)?.label || mesValue;
}

function buildQueryString(filters: EgresosFilters, page: number, isAdmin: boolean): string {
    const params = new URLSearchParams();
    if (page > 1) params.set('page', String(page));
    if (filters.fecha) {
        params.set('fecha', filters.fecha);
    } else {
        if (filters.mes) params.set('mes', filters.mes);
        if (filters.anio) params.set('anio', filters.anio);
    }
    if (filters.motivo !== 'all') params.set('motivo', filters.motivo);
    if (filters.estado !== 'all') params.set('estado', filters.estado);
    if (isAdmin && filters.sucursalId && filters.sucursalId !== 'all') {
        params.set('sucursalId', filters.sucursalId);
    }
    if (filters.search.trim()) {
        params.set('search', filters.search.trim());
    }
    return params.toString();
}

function renderMotivoPill(row: EgresoRow) {
    const toneClass =
        row.motivo === 'compras'
            ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
            : 'bg-muted text-foreground/85';

    return (
        <span
            className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-[13px] font-medium whitespace-nowrap ${toneClass}`}
        >
            {row.motivoLabel}
        </span>
    );
}

function renderEstadoPill(estado: EgresoRow['estado']) {
    if (estado === 'anulado') {
        return (
            <span className="inline-flex items-center rounded-md bg-destructive/12 px-2.5 py-0.5 text-[13px] font-medium text-destructive">
                Anulado
            </span>
        );
    }
    return (
        <span className="inline-flex items-center rounded-md bg-emerald-500/12 px-2.5 py-0.5 text-[13px] font-medium text-emerald-800 dark:text-emerald-300">
            Activo
        </span>
    );
}

export default function TablaEgresos({
    initialData,
    initialFilters,
    sucursales,
    cajasAbiertas,
    availableYears,
    isAdmin,
}: TablaEgresosProps) {
    const router = useRouter();
    const today = useMemo(() => getLimaTodayParts(), []);

    const [data, setData] = useState<EgresosPaginatedResponse>(initialData);
    const [filters, setFilters] = useState<EgresosFilters>(initialFilters);
    const [searchInput, setSearchInput] = useState(initialFilters.search);
    const [isLoading, setIsLoading] = useState(false);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [isCreateOpen, setIsCreateOpen] = useState(false);

    const requestSeqRef = useRef(0);
    const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const filtersRef = useRef<EgresosFilters>(initialFilters);

    useEffect(() => {
        filtersRef.current = filters;
    }, [filters]);

    useEffect(() => {
        return () => {
            requestSeqRef.current += 1;
            if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        };
    }, []);

    const syncBrowserUrl = useCallback(
        (nextFilters: EgresosFilters, nextPage: number) => {
            if (typeof window === 'undefined') return;
            const qs = buildQueryString(nextFilters, nextPage, isAdmin);
            const nextUrl = qs ? `/dashboard/egresos?${qs}` : '/dashboard/egresos';
            window.history.replaceState(null, '', nextUrl);
        },
        [isAdmin]
    );

    const fetchPage = useCallback(
        async (nextFilters: EgresosFilters, nextPage: number) => {
            const currentSeq = ++requestSeqRef.current;

            setFilters(nextFilters);
            filtersRef.current = nextFilters;
            setIsLoading(true);
            setFetchError(null);
            syncBrowserUrl(nextFilters, nextPage);

            try {
                const res = await getEgresosPaginatedAction({
                    page: nextPage,
                    search: nextFilters.search,
                    fecha: nextFilters.fecha,
                    mes: nextFilters.mes,
                    anio: nextFilters.anio,
                    motivo: nextFilters.motivo,
                    estado: nextFilters.estado,
                    sucursalId: nextFilters.sucursalId,
                });

                if (requestSeqRef.current !== currentSeq) return;

                if (!res.ok || !res.data) {
                    const message = res.error || 'No se pudieron obtener los egresos.';
                    setFetchError(message);
                    toast.error(message);
                    return;
                }

                setData(res.data);
            } catch {
                if (requestSeqRef.current !== currentSeq) return;
                const message = 'Ocurrió un error al consultar los egresos.';
                setFetchError(message);
                toast.error(message);
            } finally {
                if (requestSeqRef.current === currentSeq) {
                    setIsLoading(false);
                }
            }
        },
        [syncBrowserUrl]
    );

    const handleFechaChange = (fechaVal: string) => {
        const next: EgresosFilters = {
            ...filtersRef.current,
            fecha: fechaVal,
            mes: fechaVal ? '' : filtersRef.current.mes,
            anio: fechaVal ? '' : filtersRef.current.anio,
        };
        void fetchPage(next, 1);
    };

    const handleMesChange = (mesVal: string) => {
        void fetchPage({ ...filtersRef.current, fecha: '', mes: mesVal }, 1);
    };

    const handleAnioChange = (anioVal: string) => {
        void fetchPage({ ...filtersRef.current, fecha: '', anio: anioVal }, 1);
    };

    const handleMotivoChange = (motivoVal: string) => {
        void fetchPage(
            { ...filtersRef.current, motivo: (motivoVal as EgresoMotivoFiltro) || 'all' },
            1
        );
    };

    const handleEstadoChange = (estadoVal: string) => {
        void fetchPage(
            { ...filtersRef.current, estado: (estadoVal as EgresoEstadoFiltro) || 'all' },
            1
        );
    };

    const handleSucursalChange = (sucursalVal: string) => {
        if (!isAdmin) return;
        void fetchPage({ ...filtersRef.current, sucursalId: sucursalVal || 'all' }, 1);
    };

    const handleSearchChange = (value: string) => {
        setSearchInput(value);
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        searchTimerRef.current = setTimeout(() => {
            void fetchPage({ ...filtersRef.current, search: value.trim() }, 1);
        }, 320);
    };

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        void fetchPage({ ...filtersRef.current, search: searchInput.trim() }, 1);
    };

    const handleClearSearch = () => {
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        setSearchInput('');
        void fetchPage({ ...filtersRef.current, search: '' }, 1);
    };

    const handleQuickPeriod = (preset: 'all' | 'hoy' | 'este_mes' | 'este_anio') => {
        const base = filtersRef.current;
        if (preset === 'all') {
            void fetchPage({ ...base, fecha: '', mes: '', anio: '' }, 1);
            return;
        }
        if (preset === 'hoy') {
            void fetchPage({ ...base, fecha: today.isoDate, mes: '', anio: '' }, 1);
            return;
        }
        if (preset === 'este_mes') {
            void fetchPage({ ...base, fecha: '', mes: today.month, anio: today.year }, 1);
            return;
        }
        void fetchPage({ ...base, fecha: '', mes: '', anio: today.year }, 1);
    };

    const handleClearAllFilters = () => {
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        setSearchInput('');
        const resetFilters: EgresosFilters = {
            search: '',
            fecha: '',
            mes: '',
            anio: '',
            motivo: 'all',
            estado: 'all',
            sucursalId: isAdmin ? 'all' : filtersRef.current.sucursalId,
        };
        void fetchPage(resetFilters, 1);
    };

    const handlePageChange = (targetPage: number) => {
        if (targetPage < 1 || targetPage > data.totalPages || targetPage === data.currentPage) {
            return;
        }
        void fetchPage(filtersRef.current, targetPage);
    };

    const handleCreated = () => {
        router.refresh();
        void fetchPage(filtersRef.current, 1);
    };

    const yearOptions = useMemo(() => {
        const set = new Set<number>([...availableYears, Number(today.year)]);
        if (filters.anio) {
            const parsed = Number(filters.anio);
            if (Number.isFinite(parsed)) set.add(parsed);
        }
        return Array.from(set).sort((a, b) => b - a);
    }, [availableYears, today.year, filters.anio]);

    const activeQuickPeriod = useMemo(() => {
        if (!filters.fecha && !filters.mes && !filters.anio) return 'all';
        if (filters.fecha === today.isoDate) return 'hoy';
        if (!filters.fecha && filters.mes === today.month && filters.anio === today.year) {
            return 'este_mes';
        }
        if (!filters.fecha && !filters.mes && filters.anio === today.year) {
            return 'este_anio';
        }
        return 'custom';
    }, [filters.fecha, filters.mes, filters.anio, today.isoDate, today.month, today.year]);

    const isFiltered = Boolean(
        filters.search ||
        filters.fecha ||
        filters.mes ||
        filters.anio ||
        filters.motivo !== 'all' ||
        filters.estado !== 'all' ||
        (isAdmin && filters.sucursalId !== 'all')
    );

    const scopeSubtitle = useMemo(() => {
        const periodPart = filters.fecha
            ? `Fecha ${formatDateLabel(filters.fecha)}`
            : filters.mes && filters.anio
                ? `${getMonthLabel(filters.mes)} ${filters.anio}`
                : filters.anio
                    ? `Año ${filters.anio}`
                    : filters.mes
                        ? `${getMonthLabel(filters.mes)} (todos los años)`
                        : 'Historial completo';

        const branchPart = !isAdmin
            ? sucursales[0]?.nombre || 'Tu sucursal'
            : filters.sucursalId !== 'all'
                ? sucursales.find((s) => s.id === filters.sucursalId)?.nombre || 'Sucursal'
                : 'Todas las sucursales';

        return `${periodPart} · ${branchPart}`;
    }, [filters.fecha, filters.mes, filters.anio, filters.sucursalId, isAdmin, sucursales]);

    const activeChips = useMemo(() => {
        const chips: {
            key: 'fecha' | 'mes' | 'anio' | 'motivo' | 'estado' | 'sucursal';
            label: string;
        }[] = [];

        if (filters.fecha) {
            chips.push({ key: 'fecha', label: `Fecha: ${formatDateLabel(filters.fecha)}` });
        }
        if (!filters.fecha && filters.mes) {
            chips.push({ key: 'mes', label: `Mes: ${getMonthLabel(filters.mes)}` });
        }
        if (!filters.fecha && filters.anio) {
            chips.push({ key: 'anio', label: `Año: ${filters.anio}` });
        }
        if (filters.motivo !== 'all') {
            const label =
                MOTIVO_OPTIONS.find((m) => m.value === filters.motivo)?.label || filters.motivo;
            chips.push({ key: 'motivo', label: `Motivo: ${label}` });
        }
        if (filters.estado !== 'all') {
            chips.push({
                key: 'estado',
                label: `Estado: ${filters.estado === 'activo' ? 'Activos' : 'Anulados'}`,
            });
        }
        if (isAdmin && filters.sucursalId !== 'all') {
            const suc = sucursales.find((s) => s.id === filters.sucursalId);
            chips.push({
                key: 'sucursal',
                label: `Sucursal: ${suc?.nombre || 'Sede'}`,
            });
        }

        return chips;
    }, [
        filters.fecha,
        filters.mes,
        filters.anio,
        filters.motivo,
        filters.estado,
        filters.sucursalId,
        isAdmin,
        sucursales,
    ]);

    const handleRemoveChip = (
        key: 'fecha' | 'mes' | 'anio' | 'motivo' | 'estado' | 'sucursal'
    ) => {
        const current = filtersRef.current;
        if (key === 'fecha') void fetchPage({ ...current, fecha: '' }, 1);
        else if (key === 'mes') void fetchPage({ ...current, mes: '' }, 1);
        else if (key === 'anio') void fetchPage({ ...current, anio: '' }, 1);
        else if (key === 'motivo') void fetchPage({ ...current, motivo: 'all' }, 1);
        else if (key === 'estado') void fetchPage({ ...current, estado: 'all' }, 1);
        else void fetchPage({ ...current, sucursalId: 'all' }, 1);
    };

    const { pages, showLeftEllipsis, showRightEllipsis } = usePagination({
        currentPage: data.currentPage,
        totalPages: data.totalPages,
        paginationItemsToDisplay: 5,
    });

    const rangeStart =
        data.totalCount === 0 ? 0 : (data.currentPage - 1) * data.pageSize + 1;
    const rangeEnd = Math.min(data.currentPage * data.pageSize, data.totalCount);

    const comprasShare =
        data.metrics.montoTotalActivo > 0
            ? Math.round((data.metrics.montoCompras / data.metrics.montoTotalActivo) * 100)
            : 0;
    const otrosShare =
        data.metrics.montoTotalActivo > 0
            ? Math.round((data.metrics.montoOtrosEgresos / data.metrics.montoTotalActivo) * 100)
            : 0;

    return (
        <div className="flex flex-col gap-6 w-full">
            {/* Encabezado */}
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                            Egresos
                        </h1>
                        {isLoading && (
                            <Loader2
                                className="size-4 text-muted-foreground animate-spin shrink-0"
                                aria-label="Cargando egresos"
                            />
                        )}
                    </div>
                    <p className="text-[15px] text-muted-foreground leading-relaxed">
                        {scopeSubtitle}
                    </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {isFiltered && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleClearAllFilters}
                            disabled={isLoading}
                            className="h-9 px-3 text-sm gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <RotateCcw className="size-3.5" />
                            <span>Limpiar filtros</span>
                        </Button>
                    )}

                    <Button
                        type="button"
                        size="sm"
                        onClick={() => setIsCreateOpen(true)}
                        className="h-9 px-3.5 text-sm font-medium gap-1.5 cursor-pointer"
                    >
                        <Plus className="size-4" />
                        <span>Nuevo egreso</span>
                    </Button>
                </div>
            </header>

            {/* Banda resumen asimétrica */}
            <section
                aria-label="Resumen de egresos"
                aria-busy={isLoading}
                className="rounded-xl bg-muted/45 p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
                <div className="lg:col-span-5 space-y-1.5">
                    <div className="text-[13px] font-medium text-muted-foreground">
                        Total egresado en el periodo
                    </div>
                    {isLoading ? (
                        <>
                            <Skeleton className="h-10 w-44 rounded-md" />
                            <Skeleton className="h-4 w-56 rounded-md" />
                        </>
                    ) : (
                        <>
                            <div className="text-3xl sm:text-4xl font-semibold tracking-tight text-foreground tabular-nums">
                                {formatSoles(data.metrics.montoTotalActivo)}
                            </div>
                            <p className="text-[13px] text-muted-foreground tabular-nums">
                                {data.metrics.totalRegistros}{' '}
                                {data.metrics.totalRegistros === 1
                                    ? 'egreso registrado'
                                    : 'egresos registrados'}
                                {data.metrics.registrosAnulados > 0
                                    ? ` · ${data.metrics.registrosAnulados} ${data.metrics.registrosAnulados === 1
                                        ? 'anulado'
                                        : 'anulados'
                                    }`
                                    : ''}
                            </p>
                        </>
                    )}
                </div>

                <dl className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-5 sm:gap-6">
                    <div className="space-y-1">
                        <dt className="text-[13px] text-muted-foreground">Por compras</dt>
                        {isLoading ? (
                            <>
                                <Skeleton className="h-7 w-28 rounded-md" />
                                <Skeleton className="h-4 w-24 rounded-md" />
                            </>
                        ) : (
                            <>
                                <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                                    {formatSoles(data.metrics.montoCompras)}
                                </dd>
                                <dd className="text-[13px] text-muted-foreground tabular-nums">
                                    {comprasShare}% del total activo
                                </dd>
                            </>
                        )}
                    </div>

                    <div className="space-y-1">
                        <dt className="text-[13px] text-muted-foreground">Otros egresos</dt>
                        {isLoading ? (
                            <>
                                <Skeleton className="h-7 w-28 rounded-md" />
                                <Skeleton className="h-4 w-24 rounded-md" />
                            </>
                        ) : (
                            <>
                                <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                                    {formatSoles(data.metrics.montoOtrosEgresos)}
                                </dd>
                                <dd className="text-[13px] text-muted-foreground tabular-nums">
                                    {otrosShare}% del total activo
                                </dd>
                            </>
                        )}
                    </div>

                    <div className="space-y-1 col-span-2 sm:col-span-1">
                        <dt className="text-[13px] text-muted-foreground">Activos</dt>
                        {isLoading ? (
                            <>
                                <Skeleton className="h-7 w-20 rounded-md" />
                                <Skeleton className="h-4 w-28 rounded-md" />
                            </>
                        ) : (
                            <>
                                <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                                    {data.metrics.registrosActivos}
                                </dd>
                                <dd className="text-[13px] text-muted-foreground tabular-nums">
                                    {data.metrics.montoAnulado > 0
                                        ? `Anulado: ${formatSoles(data.metrics.montoAnulado)}`
                                        : 'Sin anulaciones'}
                                </dd>
                            </>
                        )}
                    </div>
                </dl>
            </section>

            {/* Filtros */}
            <section
                aria-label="Filtros de egresos"
                aria-busy={isLoading}
                className="rounded-xl bg-muted/30 p-4"
            >
                <fieldset
                    disabled={isLoading}
                    className="space-y-3.5 border-0 p-0 m-0 min-w-0"
                >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0">
                            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                            <Input
                                type="text"
                                value={searchInput}
                                onChange={(e) => handleSearchChange(e.target.value)}
                                placeholder="Buscar por descripción, serie, número, usuario o sucursal..."
                                aria-label="Buscar egresos"
                                className="h-10 pl-9 pr-9 text-sm bg-background border-border/80 disabled:opacity-50"
                            />
                            {searchInput && (
                                <button
                                    type="button"
                                    onClick={handleClearSearch}
                                    aria-label="Limpiar búsqueda"
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50"
                                >
                                    <X className="size-4" />
                                </button>
                            )}
                        </form>

                        <div
                            role="group"
                            aria-label="Atajos de periodo"
                            className="inline-flex items-center gap-1 rounded-lg bg-muted/60 p-1 self-start md:self-auto"
                        >
                            {(
                                [
                                    { id: 'all', label: 'Todo' },
                                    { id: 'hoy', label: 'Hoy' },
                                    { id: 'este_mes', label: 'Este mes' },
                                    { id: 'este_anio', label: 'Este año' },
                                ] as const
                            ).map((preset) => {
                                const active = activeQuickPeriod === preset.id;
                                return (
                                    <button
                                        key={preset.id}
                                        type="button"
                                        onClick={() => handleQuickPeriod(preset.id)}
                                        className={`rounded-md px-2.5 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${active
                                                ? 'bg-background text-foreground font-medium'
                                                : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                    >
                                        {preset.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                        <div className="relative">
                            <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                            <input
                                type="date"
                                aria-label="Filtrar por fecha"
                                value={filters.fecha}
                                onChange={(e) => handleFechaChange(e.target.value)}
                                className="h-9 w-full rounded-md border border-border/80 bg-background pl-9 pr-3 text-[13px] text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            />
                        </div>

                        <select
                            aria-label="Filtrar por mes"
                            value={filters.mes}
                            onChange={(e) => handleMesChange(e.target.value)}
                            className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <option value="">Todos los meses</option>
                            {MONTH_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>
                                    {m.label}
                                </option>
                            ))}
                        </select>

                        <select
                            aria-label="Filtrar por año"
                            value={filters.anio}
                            onChange={(e) => handleAnioChange(e.target.value)}
                            className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <option value="">Todos los años</option>
                            {yearOptions.map((yr) => (
                                <option key={yr} value={String(yr)}>
                                    {yr}
                                </option>
                            ))}
                        </select>

                        <select
                            aria-label="Filtrar por motivo"
                            value={filters.motivo}
                            onChange={(e) => handleMotivoChange(e.target.value)}
                            className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <option value="all">Todos los motivos</option>
                            {MOTIVO_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>
                                    {m.label}
                                </option>
                            ))}
                        </select>

                        <select
                            aria-label="Filtrar por estado"
                            value={filters.estado}
                            onChange={(e) => handleEstadoChange(e.target.value)}
                            className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            <option value="all">Todos los estados</option>
                            <option value="activo">Activos</option>
                            <option value="anulado">Anulados</option>
                        </select>

                        {isAdmin && sucursales.length > 0 ? (
                            <select
                                aria-label="Filtrar por sucursal"
                                value={filters.sucursalId}
                                onChange={(e) => handleSucursalChange(e.target.value)}
                                className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <option value="all">Todas las sucursales</option>
                                {sucursales.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.nombre}
                                    </option>
                                ))}
                            </select>
                        ) : !isAdmin && sucursales[0] ? (
                            <div className="inline-flex h-9 items-center gap-1.5 rounded-md bg-muted/60 px-3 text-[13px] text-muted-foreground truncate">
                                <Store className="size-3.5 shrink-0" />
                                <span className="truncate">{sucursales[0].nombre}</span>
                            </div>
                        ) : null}
                    </div>

                    {activeChips.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            {activeChips.map((chip) => (
                                <button
                                    key={chip.key}
                                    type="button"
                                    onClick={() => handleRemoveChip(chip.key)}
                                    className="inline-flex items-center gap-1.5 rounded-md bg-background hover:bg-muted px-2.5 py-1 text-[13px] text-foreground transition-[background-color] duration-150 cursor-pointer disabled:opacity-50"
                                >
                                    <span>{chip.label}</span>
                                    <X className="size-3.5 text-muted-foreground" />
                                </button>
                            ))}
                        </div>
                    )}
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
                        onClick={() => void fetchPage(filtersRef.current, data.currentPage)}
                        className="h-8 text-[13px] gap-1.5 cursor-pointer"
                    >
                        <RefreshCw className="size-3.5" />
                        <span>Reintentar</span>
                    </Button>
                </div>
            )}

            {/* Vista móvil y tablet (< lg) */}
            <div className="lg:hidden space-y-3" aria-busy={isLoading}>
                {isLoading ? (
                    Array.from({ length: 5 }, (_, idx) => (
                        <div
                            key={`mobile-skel-${idx}`}
                            className="rounded-xl bg-muted/35 p-4 space-y-3"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <Skeleton className="h-5 w-24 rounded" />
                                <Skeleton className="h-5 w-16 rounded" />
                            </div>
                            <Skeleton className="h-4 w-full rounded" />
                            <div className="flex items-center justify-between gap-3">
                                <Skeleton className="h-4 w-32 rounded" />
                                <Skeleton className="h-5 w-20 rounded" />
                            </div>
                        </div>
                    ))
                ) : data.egresos.length > 0 ? (
                    data.egresos.map((row) => (
                        <div
                            key={row.id}
                            className="rounded-xl bg-muted/35 p-4 space-y-2.5"
                        >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <div className="flex items-center gap-2">
                                    {renderMotivoPill(row)}
                                    {renderEstadoPill(row.estado)}
                                </div>
                                <div
                                    className={`text-base font-semibold tabular-nums ${row.estado === 'anulado'
                                            ? 'text-muted-foreground line-through'
                                            : 'text-destructive'
                                        }`}
                                >
                                    -{formatSoles(row.monto)}
                                </div>
                            </div>

                            <p className="text-sm font-medium text-foreground leading-snug wrap-break-word">
                                {row.descripcion}
                            </p>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground tabular-nums">
                                <span>
                                    {row.fechaFormateada}, {row.horaFormateada} ·{' '}
                                    {row.sucursalNombre}
                                </span>
                                <span>
                                    {row.comprobanteRef
                                        ? `${row.tipoDocumentoLabel} ${row.comprobanteRef}`
                                        : row.tipoDocumentoLabel}
                                </span>
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="rounded-xl bg-muted/35 p-8 text-center space-y-2.5">
                        <Receipt className="size-8 mx-auto text-muted-foreground/60" />
                        <p className="text-[15px] font-medium text-foreground">
                            No hay egresos para mostrar
                        </p>
                        <p className="text-sm text-muted-foreground">
                            {isFiltered
                                ? 'Ningún egreso coincide con los filtros aplicados.'
                                : 'Registra un nuevo egreso para comenzar a llevar el control de salidas.'}
                        </p>
                        {isFiltered ? (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={handleClearAllFilters}
                                className="h-9 text-sm cursor-pointer"
                            >
                                Limpiar filtros
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setIsCreateOpen(true)}
                                className="h-9 text-sm gap-1.5 cursor-pointer"
                            >
                                <Plus className="size-4" />
                                <span>Nuevo egreso</span>
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {/* Vista escritorio (>= lg): tabla con TableHeader sticky */}
            <div
                aria-busy={isLoading}
                className="hidden lg:block relative rounded-xl bg-card border border-border/80 overflow-hidden *:data-[slot=table-container]:max-h-[70vh]"
            >
                {isLoading && (
                    <div
                        role="status"
                        aria-live="polite"
                        className="absolute inset-0 z-30 flex items-start justify-center bg-background/75 pt-24 px-4"
                    >
                        <div className="inline-flex items-center gap-2.5 rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background">
                            <Loader2 className="size-4 animate-spin shrink-0" />
                            <span>Cargando egresos...</span>
                        </div>
                    </div>
                )}

                <Table className="min-w-220">
                    <TableHeader className="sticky top-0 z-20 bg-card">
                        <TableRow className="bg-muted hover:bg-muted">
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Fecha y sede
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Motivo
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Descripción
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Comprobante
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Registrado por
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Estado
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-right text-[13px] font-semibold text-foreground">
                                Monto
                            </TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody>
                        {isLoading ? (
                            Array.from({ length: 10 }, (_, idx) => (
                                <TableRow
                                    key={`skel-${idx}`}
                                    className="hover:bg-transparent"
                                >
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-4 w-28 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-5 w-20 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-4 w-64 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-4 w-24 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-4 w-24 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-5 w-16 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="ml-auto h-4 w-20 rounded" />
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : data.egresos.length > 0 ? (
                            data.egresos.map((row) => (
                                <TableRow
                                    key={row.id}
                                    className="hover:bg-muted/35 transition-[background-color] duration-150"
                                >
                                    <TableCell className="px-4 py-3 whitespace-nowrap">
                                        <div className="text-sm text-foreground tabular-nums">
                                            {row.fechaFormateada}
                                        </div>
                                        <div className="text-[13px] text-muted-foreground tabular-nums">
                                            {row.horaFormateada} · {row.sucursalNombre}
                                        </div>
                                    </TableCell>

                                    <TableCell className="px-4 py-3">
                                        {renderMotivoPill(row)}
                                    </TableCell>

                                    <TableCell className="px-4 py-3 max-w-sm whitespace-normal">
                                        <div
                                            className="text-sm font-medium text-foreground leading-snug line-clamp-2"
                                            title={row.descripcion}
                                        >
                                            {row.descripcion}
                                        </div>
                                        <div className="text-[13px] text-muted-foreground tabular-nums mt-0.5">
                                            {row.codigoCorto}
                                        </div>
                                    </TableCell>

                                    <TableCell className="px-4 py-3 whitespace-nowrap">
                                        <div className="text-sm text-foreground">
                                            {row.tipoDocumentoLabel}
                                        </div>
                                        <div className="text-[13px] text-muted-foreground tabular-nums">
                                            {row.comprobanteRef || 'Sin número'}
                                        </div>
                                    </TableCell>

                                    <TableCell className="px-4 py-3 whitespace-nowrap">
                                        <div className="text-sm text-foreground truncate max-w-40">
                                            {row.registradoPorNombre}
                                        </div>
                                    </TableCell>

                                    <TableCell className="px-4 py-3 whitespace-nowrap">
                                        {renderEstadoPill(row.estado)}
                                    </TableCell>

                                    <TableCell className="px-4 py-3 text-right whitespace-nowrap">
                                        <span
                                            className={`text-sm font-semibold tabular-nums ${row.estado === 'anulado'
                                                    ? 'text-muted-foreground line-through'
                                                    : 'text-destructive'
                                                }`}
                                        >
                                            -{formatSoles(row.monto)}
                                        </span>
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : (
                            <TableRow className="hover:bg-transparent">
                                <TableCell colSpan={7} className="py-12 px-6 text-center">
                                    <div className="max-w-md mx-auto space-y-2.5">
                                        <Receipt className="size-8 mx-auto text-muted-foreground/60" />
                                        <p className="text-[15px] font-medium text-foreground">
                                            No hay egresos para mostrar
                                        </p>
                                        <p className="text-sm text-muted-foreground">
                                            {isFiltered
                                                ? 'Ningún egreso coincide con los filtros seleccionados.'
                                                : 'Aún no existen egresos registrados en el sistema.'}
                                        </p>
                                        <div className="pt-1">
                                            {isFiltered ? (
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={handleClearAllFilters}
                                                    className="h-9 text-sm cursor-pointer"
                                                >
                                                    Limpiar filtros
                                                </Button>
                                            ) : (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    onClick={() => setIsCreateOpen(true)}
                                                    className="h-9 text-sm gap-1.5 cursor-pointer"
                                                >
                                                    <Plus className="size-4" />
                                                    <span>Registrar primer egreso</span>
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>

            {/* Paginación (15 por página) */}
            {data.totalCount > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                        Mostrando {rangeStart}–{rangeEnd} de {data.totalCount}{' '}
                        {data.totalCount === 1 ? 'egreso' : 'egresos'} · Página {data.currentPage}{' '}
                        de {data.totalPages} ({data.pageSize} por página)
                    </p>

                    {data.totalPages > 1 && (
                        <Pagination className="w-auto mx-0">
                            <PaginationContent>
                                <PaginationItem>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={!data.hasPreviousPage || isLoading}
                                        onClick={() => handlePageChange(data.currentPage - 1)}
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
                                                disabled={isLoading}
                                                onClick={() => handlePageChange(1)}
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
                                    const isActive = pageNumber === data.currentPage;
                                    return (
                                        <PaginationItem key={pageNumber}>
                                            <Button
                                                type="button"
                                                variant={isActive ? 'default' : 'ghost'}
                                                size="sm"
                                                disabled={isLoading}
                                                onClick={() => handlePageChange(pageNumber)}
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
                                                disabled={isLoading}
                                                onClick={() => handlePageChange(data.totalPages)}
                                                className="h-8 w-8 p-0 text-[13px] tabular-nums cursor-pointer"
                                            >
                                                {data.totalPages}
                                            </Button>
                                        </PaginationItem>
                                    </>
                                )}

                                <PaginationItem>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={!data.hasNextPage || isLoading}
                                        onClick={() => handlePageChange(data.currentPage + 1)}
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
            )}

            <ModalNuevoEgreso
                open={isCreateOpen}
                onOpenChange={setIsCreateOpen}
                cajasAbiertas={cajasAbiertas}
                activeSucursalId={filters.sucursalId}
                onCreated={handleCreated}
            />
        </div>
    );
}
