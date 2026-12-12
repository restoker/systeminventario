'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
    AlertCircle,
    ArrowLeftRight,
    ArrowRight,
    Calendar,
    Check,
    ChevronLeft,
    ChevronRight,
    Copy,
    Eye,
    Loader2,
    Plus,
    RefreshCw,
    RotateCcw,
    Search,
    X,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
    TrasladoEstado,
    TrasladoEstadoFiltro,
    TrasladoRow,
    TrasladosFilters,
    TrasladosListResponse,
} from '@/interfaces/traslados';
import { getTrasladosAction } from '@/server/actions/traslados/traslados-actions';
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
import SheetTrasladoDetalle from './SheetTrasladoDetalle';

interface HistorialTrasladosProps {
    initialData: TrasladosListResponse;
    initialFilters: TrasladosFilters;
    availableYears: number[];
    scopedSucursalNombre?: string | null;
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

function getLimaTodayParts(): {
    year: string;
    month: string;
    day: string;
    isoDate: string;
    prevMonthYear: string;
    prevMonth: string;
} {
    const parts = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'America/Lima',
    }).formatToParts(new Date());

    const yearNum = Number(
        parts.find((p) => p.type === 'year')?.value || new Date().getFullYear()
    );
    const monthNum = Number(parts.find((p) => p.type === 'month')?.value || 1);
    const dayNum = Number(parts.find((p) => p.type === 'day')?.value || 1);

    const prevYear = monthNum === 1 ? yearNum - 1 : yearNum;
    const prevMonth = monthNum === 1 ? 12 : monthNum - 1;

    return {
        year: String(yearNum),
        month: toTwoDigits(monthNum),
        day: toTwoDigits(dayNum),
        isoDate: `${yearNum}-${toTwoDigits(monthNum)}-${toTwoDigits(dayNum)}`,
        prevMonthYear: String(prevYear),
        prevMonth: toTwoDigits(prevMonth),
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

function getDaysCountForSelection(anioStr: string, mesStr: string): number {
    if (!mesStr) return 31;
    const year = Number(anioStr) || new Date().getFullYear();
    const month = Number(mesStr);
    if (!Number.isFinite(month) || month < 1 || month > 12) return 31;
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function buildQueryString(filters: TrasladosFilters, page: number): string {
    const params = new URLSearchParams();
    const hasDateFilter = Boolean(
        filters.fecha || filters.dia || filters.mes || filters.anio
    );

    if (!hasDateFilter && page > 1) params.set('page', String(page));
    if (filters.fecha) {
        params.set('fecha', filters.fecha);
    } else {
        if (filters.dia) params.set('dia', filters.dia);
        if (filters.mes) params.set('mes', filters.mes);
        if (filters.anio) params.set('anio', filters.anio);
    }
    if (filters.estado !== 'all') params.set('estado', filters.estado);
    if (filters.search.trim()) params.set('search', filters.search.trim());
    return params.toString();
}

function renderEstadoPill(estado: TrasladoEstado) {
    if (estado === 'recibido') {
        return (
            <span className="inline-flex items-center rounded-md bg-emerald-500/12 px-2.5 py-0.5 text-[13px] font-medium text-emerald-800 dark:text-emerald-300">
                Recibido
            </span>
        );
    }
    if (estado === 'recibido_parcial') {
        return (
            <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2.5 py-0.5 text-[13px] font-medium text-amber-800 dark:text-amber-300">
                Parcial
            </span>
        );
    }
    if (estado === 'cancelado') {
        return (
            <span className="inline-flex items-center rounded-md bg-destructive/12 px-2.5 py-0.5 text-[13px] font-medium text-destructive">
                Cancelado
            </span>
        );
    }
    return (
        <span className="inline-flex items-center rounded-md bg-muted px-2.5 py-0.5 text-[13px] font-medium text-foreground/85">
            Pendiente
        </span>
    );
}

export default function HistorialTraslados({
    initialData,
    initialFilters,
    availableYears,
    scopedSucursalNombre,
}: HistorialTrasladosProps) {
    const today = useMemo(() => getLimaTodayParts(), []);

    const [data, setData] = useState<TrasladosListResponse>(initialData);
    const [filters, setFilters] = useState<TrasladosFilters>(initialFilters);
    const [searchInput, setSearchInput] = useState(initialFilters.search);
    const [isLoading, setIsLoading] = useState(false);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [selectedTraslado, setSelectedTraslado] = useState<TrasladoRow | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);

    const requestSeqRef = useRef(0);
    const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const filtersRef = useRef<TrasladosFilters>(initialFilters);

    useEffect(() => {
        filtersRef.current = filters;
    }, [filters]);

    useEffect(() => {
        return () => {
            requestSeqRef.current += 1;
            if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        };
    }, []);

    const syncBrowserUrl = useCallback((nextFilters: TrasladosFilters, nextPage: number) => {
        if (typeof window === 'undefined') return;
        const qs = buildQueryString(nextFilters, nextPage);
        const nextUrl = qs ? `/dashboard/traslados?${qs}` : '/dashboard/traslados';
        window.history.replaceState(null, '', nextUrl);
    }, []);

    const fetchTraslados = useCallback(
        async (nextFilters: TrasladosFilters, nextPage: number) => {
            const currentSeq = ++requestSeqRef.current;

            setFilters(nextFilters);
            filtersRef.current = nextFilters;
            setIsLoading(true);
            setFetchError(null);
            syncBrowserUrl(nextFilters, nextPage);

            try {
                const res = await getTrasladosAction({
                    page: nextPage,
                    fecha: nextFilters.fecha,
                    dia: nextFilters.dia,
                    mes: nextFilters.mes,
                    anio: nextFilters.anio,
                    estado: nextFilters.estado,
                    search: nextFilters.search,
                });

                if (requestSeqRef.current !== currentSeq) return;

                if (!res.ok || !res.data) {
                    const message = res.error || 'No se pudieron obtener los traslados.';
                    setFetchError(message);
                    toast.error(message);
                    return;
                }

                setData(res.data);
            } catch {
                if (requestSeqRef.current !== currentSeq) return;
                const message = 'Ocurrió un error al consultar los traslados.';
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
        const next: TrasladosFilters = {
            ...filtersRef.current,
            fecha: fechaVal,
            dia: fechaVal ? '' : filtersRef.current.dia,
            mes: fechaVal ? '' : filtersRef.current.mes,
            anio: fechaVal ? '' : filtersRef.current.anio,
        };
        void fetchTraslados(next, 1);
    };

    const handleDiaChange = (diaVal: string) => {
        const next: TrasladosFilters = {
            ...filtersRef.current,
            fecha: '',
            dia: diaVal,
        };
        void fetchTraslados(next, 1);
    };

    const handleMesChange = (mesVal: string) => {
        const current = filtersRef.current;
        const maxDays = getDaysCountForSelection(current.anio || today.year, mesVal);
        const adjustedDia =
            current.dia && Number(current.dia) > maxDays ? '' : current.dia;

        const next: TrasladosFilters = {
            ...current,
            fecha: '',
            mes: mesVal,
            dia: adjustedDia,
            anio: mesVal ? current.anio || today.year : current.anio,
        };
        void fetchTraslados(next, 1);
    };

    const handleAnioChange = (anioVal: string) => {
        const current = filtersRef.current;
        const maxDays = getDaysCountForSelection(anioVal, current.mes);
        const adjustedDia =
            current.dia && Number(current.dia) > maxDays ? '' : current.dia;

        const next: TrasladosFilters = {
            ...current,
            fecha: '',
            anio: anioVal,
            dia: adjustedDia,
        };
        void fetchTraslados(next, 1);
    };

    const handleEstadoChange = (estadoVal: string) => {
        void fetchTraslados(
            {
                ...filtersRef.current,
                estado: (estadoVal as TrasladoEstadoFiltro) || 'all',
            },
            1
        );
    };

    const handleSearchChange = (value: string) => {
        setSearchInput(value);
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        searchTimerRef.current = setTimeout(() => {
            void fetchTraslados({ ...filtersRef.current, search: value.trim() }, 1);
        }, 320);
    };

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        void fetchTraslados({ ...filtersRef.current, search: searchInput.trim() }, 1);
    };

    const handleClearSearch = () => {
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        setSearchInput('');
        void fetchTraslados({ ...filtersRef.current, search: '' }, 1);
    };

    const handleQuickPeriod = (preset: 'all' | 'hoy' | 'este_mes' | 'mes_anterior') => {
        const base = filtersRef.current;
        if (preset === 'all') {
            void fetchTraslados({ ...base, fecha: '', dia: '', mes: '', anio: '' }, 1);
            return;
        }
        if (preset === 'hoy') {
            void fetchTraslados(
                { ...base, fecha: today.isoDate, dia: '', mes: '', anio: '' },
                1
            );
            return;
        }
        if (preset === 'este_mes') {
            void fetchTraslados(
                { ...base, fecha: '', dia: '', mes: today.month, anio: today.year },
                1
            );
            return;
        }
        void fetchTraslados(
            {
                ...base,
                fecha: '',
                dia: '',
                mes: today.prevMonth,
                anio: today.prevMonthYear,
            },
            1
        );
    };

    const handleClearAllFilters = () => {
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        setSearchInput('');
        void fetchTraslados(
            {
                fecha: '',
                dia: '',
                mes: '',
                anio: '',
                estado: 'all',
                search: '',
            },
            1
        );
    };

    const handlePageChange = (targetPage: number) => {
        if (
            data.isDateFiltered ||
            targetPage < 1 ||
            targetPage > data.totalPages ||
            targetPage === data.currentPage
        ) {
            return;
        }
        void fetchTraslados(filtersRef.current, targetPage);
    };

    const handleCopyCodigo = (e: React.MouseEvent, codigo: string, id: string) => {
        e.stopPropagation();
        navigator.clipboard.writeText(codigo);
        setCopiedId(id);
        toast.success(`Código copiado: ${codigo}`);
        setTimeout(() => setCopiedId(null), 1800);
    };

    const openDetalle = (row: TrasladoRow) => {
        setSelectedTraslado(row);
        setIsDetailOpen(true);
    };

    const yearOptions = useMemo(() => {
        const set = new Set<number>([...availableYears, Number(today.year)]);
        if (filters.anio) {
            const parsed = Number(filters.anio);
            if (Number.isFinite(parsed)) set.add(parsed);
        }
        return Array.from(set).sort((a, b) => b - a);
    }, [availableYears, today.year, filters.anio]);

    const dayOptions = useMemo(() => {
        const maxDays = getDaysCountForSelection(
            filters.anio || today.year,
            filters.mes
        );
        return Array.from({ length: maxDays }, (_, idx) => {
            const num = idx + 1;
            return {
                value: toTwoDigits(num),
                label: `Día ${num}`,
            };
        });
    }, [filters.anio, filters.mes, today.year]);

    const activeQuickPeriod = useMemo(() => {
        if (!filters.fecha && !filters.dia && !filters.mes && !filters.anio) return 'all';
        if (filters.fecha === today.isoDate) return 'hoy';
        if (
            !filters.fecha &&
            !filters.dia &&
            filters.mes === today.month &&
            filters.anio === today.year
        ) {
            return 'este_mes';
        }
        if (
            !filters.fecha &&
            !filters.dia &&
            filters.mes === today.prevMonth &&
            filters.anio === today.prevMonthYear
        ) {
            return 'mes_anterior';
        }
        return 'custom';
    }, [
        filters.fecha,
        filters.dia,
        filters.mes,
        filters.anio,
        today.isoDate,
        today.month,
        today.year,
        today.prevMonth,
        today.prevMonthYear,
    ]);

    const isFiltered = Boolean(
        filters.fecha ||
            filters.dia ||
            filters.mes ||
            filters.anio ||
            filters.estado !== 'all' ||
            filters.search
    );

    const scopeSubtitle = useMemo(() => {
        const periodPart = filters.fecha
            ? `Fecha ${formatDateLabel(filters.fecha)}`
            : filters.dia && filters.mes && filters.anio
              ? `${Number(filters.dia)} de ${getMonthLabel(filters.mes).toLowerCase()} ${filters.anio}`
              : filters.mes && filters.anio
                ? `${getMonthLabel(filters.mes)} ${filters.anio}`
                : filters.dia && filters.mes
                  ? `Día ${Number(filters.dia)} de ${getMonthLabel(filters.mes)}`
                  : filters.dia
                    ? `Día ${Number(filters.dia)} de cada mes`
                    : filters.mes
                      ? `${getMonthLabel(filters.mes)} (todos los años)`
                      : filters.anio
                        ? `Año ${filters.anio}`
                        : 'Historial completo (15 más recientes por página)';

        return scopedSucursalNombre
            ? `${periodPart} · Sede ${scopedSucursalNombre}`
            : periodPart;
    }, [filters.fecha, filters.dia, filters.mes, filters.anio, scopedSucursalNombre]);

    const activeChips = useMemo(() => {
        const chips: {
            key: 'fecha' | 'dia' | 'mes' | 'anio' | 'estado';
            label: string;
        }[] = [];

        if (filters.fecha) {
            chips.push({
                key: 'fecha',
                label: `Fecha: ${formatDateLabel(filters.fecha)}`,
            });
        }
        if (!filters.fecha && filters.dia) {
            chips.push({ key: 'dia', label: `Día: ${Number(filters.dia)}` });
        }
        if (!filters.fecha && filters.mes) {
            chips.push({ key: 'mes', label: `Mes: ${getMonthLabel(filters.mes)}` });
        }
        if (!filters.fecha && filters.anio) {
            chips.push({ key: 'anio', label: `Año: ${filters.anio}` });
        }
        if (filters.estado !== 'all') {
            const labels: Record<TrasladoEstadoFiltro, string> = {
                all: 'Todos',
                recibido: 'Recibidos',
                pendiente: 'Pendientes',
                recibido_parcial: 'Recibido parcial',
                cancelado: 'Cancelados',
            };
            chips.push({ key: 'estado', label: `Estado: ${labels[filters.estado]}` });
        }

        return chips;
    }, [filters.fecha, filters.dia, filters.mes, filters.anio, filters.estado]);

    const handleRemoveChip = (key: 'fecha' | 'dia' | 'mes' | 'anio' | 'estado') => {
        const current = filtersRef.current;
        if (key === 'fecha') void fetchTraslados({ ...current, fecha: '' }, 1);
        else if (key === 'dia') void fetchTraslados({ ...current, dia: '' }, 1);
        else if (key === 'mes') void fetchTraslados({ ...current, mes: '' }, 1);
        else if (key === 'anio') void fetchTraslados({ ...current, anio: '' }, 1);
        else void fetchTraslados({ ...current, estado: 'all' }, 1);
    };

    const { pages, showLeftEllipsis, showRightEllipsis } = usePagination({
        currentPage: data.currentPage,
        totalPages: data.totalPages,
        paginationItemsToDisplay: 5,
    });

    const rangeStart =
        data.totalCount === 0 ? 0 : (data.currentPage - 1) * data.pageSize + 1;
    const rangeEnd = data.isDateFiltered
        ? data.traslados.length
        : Math.min(data.currentPage * data.pageSize, data.totalCount);

    return (
        <div className="flex flex-col gap-6 w-full">
            {/* Encabezado */}
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                            Traslados
                        </h1>
                        {isLoading && (
                            <Loader2
                                className="size-4 text-muted-foreground animate-spin shrink-0"
                                aria-label="Cargando traslados"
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

                    <Link
                        href="/dashboard/inventario/stock"
                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                        <Plus className="size-4" />
                        <span>Nuevo traslado</span>
                    </Link>
                </div>
            </header>

            {/* Banda resumen asimétrica */}
            <section
                aria-label="Resumen de traslados"
                aria-busy={isLoading}
                className="rounded-xl bg-muted/45 p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
                <div className="lg:col-span-5 space-y-1.5">
                    <div className="text-[13px] font-medium text-muted-foreground">
                        {data.isDateFiltered
                            ? 'Traslados en el periodo filtrado'
                            : 'Traslados registrados'}
                    </div>
                    {isLoading ? (
                        <>
                            <Skeleton className="h-10 w-32 rounded-md" />
                            <Skeleton className="h-4 w-56 rounded-md" />
                        </>
                    ) : (
                        <>
                            <div className="text-3xl sm:text-4xl font-semibold tracking-tight text-foreground tabular-nums">
                                {data.metrics.totalTraslados}
                            </div>
                            <p className="text-[13px] text-muted-foreground tabular-nums">
                                {data.metrics.totalUnidadesEnviadas}{' '}
                                {data.metrics.totalUnidadesEnviadas === 1
                                    ? 'unidad enviada'
                                    : 'unidades enviadas'}{' '}
                                ·{' '}
                                {data.isDateFiltered
                                    ? 'Todos los del periodo'
                                    : 'Paginado de 15 en 15'}
                            </p>
                        </>
                    )}
                </div>

                <dl className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-5 sm:gap-6">
                    <div className="space-y-1">
                        <dt className="text-[13px] text-muted-foreground">Recibidos</dt>
                        {isLoading ? (
                            <>
                                <Skeleton className="h-7 w-16 rounded-md" />
                                <Skeleton className="h-4 w-24 rounded-md" />
                            </>
                        ) : (
                            <>
                                <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                                    {data.metrics.recibidos}
                                </dd>
                                <dd className="text-[13px] text-muted-foreground tabular-nums">
                                    {data.metrics.totalTraslados > 0
                                        ? `${Math.round(
                                              (data.metrics.recibidos /
                                                  data.metrics.totalTraslados) *
                                                  100
                                          )}% completados`
                                        : 'Sin movimientos'}
                                </dd>
                            </>
                        )}
                    </div>

                    <div className="space-y-1">
                        <dt className="text-[13px] text-muted-foreground">
                            Pendientes / Parciales
                        </dt>
                        {isLoading ? (
                            <>
                                <Skeleton className="h-7 w-16 rounded-md" />
                                <Skeleton className="h-4 w-28 rounded-md" />
                            </>
                        ) : (
                            <>
                                <dd
                                    className={`text-xl sm:text-2xl font-semibold tabular-nums ${
                                        data.metrics.pendientes + data.metrics.parciales > 0
                                            ? 'text-amber-700 dark:text-amber-300'
                                            : 'text-foreground'
                                    }`}
                                >
                                    {data.metrics.pendientes + data.metrics.parciales}
                                </dd>
                                <dd className="text-[13px] text-muted-foreground tabular-nums">
                                    {data.metrics.pendientes} pend. · {data.metrics.parciales}{' '}
                                    parc.
                                </dd>
                            </>
                        )}
                    </div>

                    <div className="space-y-1 col-span-2 sm:col-span-1">
                        <dt className="text-[13px] text-muted-foreground">Cancelados</dt>
                        {isLoading ? (
                            <>
                                <Skeleton className="h-7 w-16 rounded-md" />
                                <Skeleton className="h-4 w-24 rounded-md" />
                            </>
                        ) : (
                            <>
                                <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                                    {data.metrics.cancelados}
                                </dd>
                                <dd className="text-[13px] text-muted-foreground">
                                    {data.metrics.cancelados > 0
                                        ? 'Anulados en origen'
                                        : 'Sin cancelaciones'}
                                </dd>
                            </>
                        )}
                    </div>
                </dl>
            </section>

            {/* Barra de filtros por Fecha, Día, Mes, Año y Estado */}
            <section
                aria-label="Filtros de traslados"
                aria-busy={isLoading}
                className="rounded-xl bg-muted/30 p-4"
            >
                <fieldset
                    disabled={isLoading}
                    className="space-y-4 border-0 p-0 m-0 min-w-0"
                >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0">
                            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                            <Input
                                type="text"
                                value={searchInput}
                                onChange={(e) => handleSearchChange(e.target.value)}
                                placeholder="Buscar por código TR-, motivo, sucursal o responsable..."
                                aria-label="Buscar traslados"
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
                                    { id: 'all', label: 'Últimos 15' },
                                    { id: 'hoy', label: 'Hoy' },
                                    { id: 'este_mes', label: 'Este mes' },
                                    { id: 'mes_anterior', label: 'Mes anterior' },
                                ] as const
                            ).map((preset) => {
                                const active = activeQuickPeriod === preset.id;
                                return (
                                    <button
                                        key={preset.id}
                                        type="button"
                                        onClick={() => handleQuickPeriod(preset.id)}
                                        className={`rounded-md px-2.5 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                            active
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        {/* Fecha exacta */}
                        <div className="space-y-1.5">
                            <label
                                htmlFor="traslado-fecha"
                                className="block text-[13px] font-medium text-muted-foreground"
                            >
                                Fecha
                            </label>
                            <div className="relative">
                                <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                                <input
                                    id="traslado-fecha"
                                    type="date"
                                    value={filters.fecha}
                                    onChange={(e) => handleFechaChange(e.target.value)}
                                    className="h-9 w-full rounded-md border border-border/80 bg-background pl-9 pr-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                />
                            </div>
                        </div>

                        {/* Día */}
                        <div className="space-y-1.5">
                            <label
                                htmlFor="traslado-dia"
                                className="block text-[13px] font-medium text-muted-foreground"
                            >
                                Día
                            </label>
                            <select
                                id="traslado-dia"
                                value={filters.dia}
                                onChange={(e) => handleDiaChange(e.target.value)}
                                className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <option value="">Todos los días</option>
                                {dayOptions.map((d) => (
                                    <option key={d.value} value={d.value}>
                                        {d.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* Mes */}
                        <div className="space-y-1.5">
                            <label
                                htmlFor="traslado-mes"
                                className="block text-[13px] font-medium text-muted-foreground"
                            >
                                Mes
                            </label>
                            <select
                                id="traslado-mes"
                                value={filters.mes}
                                onChange={(e) => handleMesChange(e.target.value)}
                                className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <option value="">Todos los meses</option>
                                {MONTH_OPTIONS.map((m) => (
                                    <option key={m.value} value={m.value}>
                                        {m.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* Año */}
                        <div className="space-y-1.5">
                            <label
                                htmlFor="traslado-anio"
                                className="block text-[13px] font-medium text-muted-foreground"
                            >
                                Año
                            </label>
                            <select
                                id="traslado-anio"
                                value={filters.anio}
                                onChange={(e) => handleAnioChange(e.target.value)}
                                className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <option value="">Todos los años</option>
                                {yearOptions.map((yr) => (
                                    <option key={yr} value={String(yr)}>
                                        {yr}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {/* Estado */}
                        <div className="space-y-1.5">
                            <label
                                htmlFor="traslado-estado"
                                className="block text-[13px] font-medium text-muted-foreground"
                            >
                                Estado
                            </label>
                            <select
                                id="traslado-estado"
                                value={filters.estado}
                                onChange={(e) => handleEstadoChange(e.target.value)}
                                className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <option value="all">Todos los estados</option>
                                <option value="recibido">Recibidos</option>
                                <option value="pendiente">Pendientes</option>
                                <option value="recibido_parcial">Recibido parcial</option>
                                <option value="cancelado">Cancelados</option>
                            </select>
                        </div>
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
                        onClick={() => void fetchTraslados(filtersRef.current, data.currentPage)}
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
                                <Skeleton className="h-5 w-28 rounded" />
                                <Skeleton className="h-5 w-20 rounded" />
                            </div>
                            <Skeleton className="h-4 w-3/4 rounded" />
                            <Skeleton className="h-4 w-1/2 rounded" />
                        </div>
                    ))
                ) : data.traslados.length > 0 ? (
                    data.traslados.map((row) => (
                        <div
                            key={row.id}
                            onClick={() => openDetalle(row)}
                            className="rounded-xl bg-muted/35 p-4 space-y-3 cursor-pointer hover:bg-muted/55 transition-[background-color] duration-150"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 space-y-0.5">
                                    <div className="text-sm font-semibold text-foreground tabular-nums">
                                        {row.codigo}
                                    </div>
                                    <div className="text-[13px] text-muted-foreground tabular-nums">
                                        {row.fechaFormateada}, {row.horaFormateada}
                                    </div>
                                </div>
                                {renderEstadoPill(row.estado)}
                            </div>

                            <div className="flex items-center gap-2 text-sm font-medium text-foreground flex-wrap">
                                <span className="truncate">{row.sucursalOrigenNombre}</span>
                                <ArrowRight className="size-3.5 text-muted-foreground shrink-0" />
                                <span className="truncate">{row.sucursalDestinoNombre}</span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[13px] text-muted-foreground">
                                <span className="truncate tabular-nums">
                                    {row.unidadesEnviadas}{' '}
                                    {row.unidadesEnviadas === 1 ? 'ud.' : 'uds.'} ·{' '}
                                    {row.creadoPorNombre}
                                </span>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        openDetalle(row);
                                    }}
                                    className="h-8 px-3 text-[13px] font-medium gap-1.5 cursor-pointer shrink-0"
                                >
                                    <Eye className="size-3.5" />
                                    <span>Detalle</span>
                                </Button>
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="rounded-xl bg-muted/35 p-8 text-center space-y-2.5">
                        <ArrowLeftRight className="size-8 mx-auto text-muted-foreground/60" />
                        <p className="text-[15px] font-medium text-foreground">
                            No hay traslados para mostrar
                        </p>
                        <p className="text-sm text-muted-foreground">
                            {isFiltered
                                ? 'Ningún traslado coincide con la fecha, día o mes seleccionados.'
                                : 'Cuando se realicen traslados entre sucursales aparecerán listados aquí.'}
                        </p>
                        {isFiltered && (
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={handleClearAllFilters}
                                className="h-9 text-sm cursor-pointer"
                            >
                                Limpiar filtros
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {/* Vista escritorio (>= lg): tabla con TableHeader sticky */}
            <div
                aria-busy={isLoading}
                className="hidden lg:block relative rounded-xl bg-card border border-border/80 overflow-hidden [&>[data-slot=table-container]]:max-h-[70vh] [&>[data-slot=table-container]]:overflow-auto"
            >
                {isLoading && (
                    <div
                        role="status"
                        aria-live="polite"
                        className="absolute inset-0 z-30 flex items-start justify-center bg-background/75 pt-24 px-4"
                    >
                        <div className="inline-flex items-center gap-2.5 rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background">
                            <Loader2 className="size-4 animate-spin shrink-0" />
                            <span>Cargando traslados...</span>
                        </div>
                    </div>
                )}

                <Table className="min-w-225">
                    <TableHeader className="sticky top-0 z-20 bg-card">
                        <TableRow className="bg-muted hover:bg-muted">
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Código y motivo
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Fecha
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Ruta
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Productos
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Responsable
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-[13px] font-semibold text-foreground">
                                Estado
                            </TableHead>
                            <TableHead className="h-11 bg-muted px-4 text-right text-[13px] font-semibold text-foreground">
                                <span className="sr-only">Detalle</span>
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
                                        <Skeleton className="h-4 w-32 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-4 w-24 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-4 w-48 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-4 w-32 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-4 w-24 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="h-5 w-20 rounded" />
                                    </TableCell>
                                    <TableCell className="px-4 py-3">
                                        <Skeleton className="ml-auto h-7 w-14 rounded" />
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : data.traslados.length > 0 ? (
                            data.traslados.map((row) => {
                                const isCopied = copiedId === row.id;

                                return (
                                    <TableRow
                                        key={row.id}
                                        onClick={() => openDetalle(row)}
                                        className="hover:bg-muted/35 transition-[background-color] duration-150 cursor-pointer"
                                    >
                                        <TableCell className="px-4 py-3 max-w-60">
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-sm font-semibold text-foreground tabular-nums whitespace-nowrap">
                                                    {row.codigo}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={(e) =>
                                                        handleCopyCodigo(e, row.codigo, row.id)
                                                    }
                                                    className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-[background-color,color] duration-150 cursor-pointer"
                                                    aria-label={`Copiar código ${row.codigo}`}
                                                >
                                                    {isCopied ? (
                                                        <Check className="size-3.5 text-emerald-600" />
                                                    ) : (
                                                        <Copy className="size-3.5" />
                                                    )}
                                                </button>
                                            </div>
                                            <div
                                                className="text-[13px] text-muted-foreground truncate mt-0.5"
                                                title={row.motivo}
                                            >
                                                {row.motivo}
                                            </div>
                                        </TableCell>

                                        <TableCell className="px-4 py-3 whitespace-nowrap">
                                            <div className="text-sm text-foreground tabular-nums">
                                                {row.fechaFormateada}
                                            </div>
                                            <div className="text-[13px] text-muted-foreground tabular-nums">
                                                {row.horaFormateada}
                                            </div>
                                        </TableCell>

                                        <TableCell className="px-4 py-3">
                                            <div className="flex items-center gap-2 text-sm text-foreground">
                                                <span className="font-medium truncate max-w-36">
                                                    {row.sucursalOrigenNombre}
                                                </span>
                                                <ArrowRight className="size-3.5 text-muted-foreground shrink-0" />
                                                <span className="font-medium truncate max-w-36">
                                                    {row.sucursalDestinoNombre}
                                                </span>
                                            </div>
                                            <div className="text-[13px] text-muted-foreground tabular-nums mt-0.5">
                                                {row.sucursalOrigenCodigo} → {row.sucursalDestinoCodigo}
                                            </div>
                                        </TableCell>

                                        <TableCell className="px-4 py-3 max-w-52">
                                            <div className="text-sm font-medium text-foreground tabular-nums whitespace-nowrap">
                                                {row.unidadesEnviadas}{' '}
                                                {row.unidadesEnviadas === 1 ? 'unidad' : 'unidades'}
                                                <span className="text-muted-foreground font-normal">
                                                    {' '}
                                                    · {row.itemsCount}{' '}
                                                    {row.itemsCount === 1 ? 'prod.' : 'prods.'}
                                                </span>
                                            </div>
                                            {row.primerProductoNombre && (
                                                <div
                                                    className="text-[13px] text-muted-foreground truncate mt-0.5"
                                                    title={row.primerProductoNombre}
                                                >
                                                    {row.primerProductoNombre}
                                                    {row.itemsCount > 1
                                                        ? ` y ${row.itemsCount - 1} más`
                                                        : ''}
                                                </div>
                                            )}
                                        </TableCell>

                                        <TableCell className="px-4 py-3 max-w-44">
                                            <div
                                                className="text-sm text-foreground truncate"
                                                title={row.creadoPorNombre}
                                            >
                                                {row.creadoPorNombre}
                                            </div>
                                            {row.recibidoPorNombre &&
                                                row.recibidoPorNombre !== row.creadoPorNombre && (
                                                    <div className="text-[13px] text-muted-foreground truncate mt-0.5">
                                                        Recibe: {row.recibidoPorNombre}
                                                    </div>
                                                )}
                                        </TableCell>

                                        <TableCell className="px-4 py-3 whitespace-nowrap">
                                            {renderEstadoPill(row.estado)}
                                        </TableCell>

                                        <TableCell className="px-4 py-3 text-right whitespace-nowrap">
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    openDetalle(row);
                                                }}
                                                className="h-8 px-2.5 text-[13px] font-medium text-muted-foreground hover:text-foreground gap-1.5 cursor-pointer"
                                            >
                                                <Eye className="size-3.5" />
                                                <span>Ver</span>
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                );
                            })
                        ) : (
                            <TableRow className="hover:bg-transparent">
                                <TableCell colSpan={7} className="py-12 px-6 text-center">
                                    <div className="max-w-md mx-auto space-y-2.5">
                                        <ArrowLeftRight className="size-8 mx-auto text-muted-foreground/60" />
                                        <p className="text-[15px] font-medium text-foreground">
                                            No hay traslados para mostrar
                                        </p>
                                        <p className="text-sm text-muted-foreground">
                                            {isFiltered
                                                ? 'Ningún traslado coincide con la fecha, día, mes o estado seleccionados.'
                                                : 'Aún no existen traslados registrados entre sucursales.'}
                                        </p>
                                        {isFiltered && (
                                            <div className="pt-1">
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={handleClearAllFilters}
                                                    className="h-9 text-sm cursor-pointer"
                                                >
                                                    Limpiar filtros
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>

            {/* Pie: paginación de 15 en 15 (sin filtro de fecha) o conteo completo del periodo filtrado */}
            {data.totalCount > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                        {data.isDateFiltered ? (
                            <>
                                Mostrando {data.traslados.length} de {data.totalCount}{' '}
                                {data.totalCount === 1 ? 'traslado' : 'traslados'} del periodo
                                filtrado
                            </>
                        ) : (
                            <>
                                Mostrando {rangeStart}–{rangeEnd} de {data.totalCount}{' '}
                                {data.totalCount === 1 ? 'traslado' : 'traslados'} · Página{' '}
                                {data.currentPage} de {data.totalPages} ({data.pageSize} por
                                página)
                            </>
                        )}
                    </p>

                    {!data.isDateFiltered && data.totalPages > 1 && (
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

            <SheetTrasladoDetalle
                traslado={selectedTraslado}
                open={isDetailOpen}
                onOpenChange={setIsDetailOpen}
            />
        </div>
    );
}
