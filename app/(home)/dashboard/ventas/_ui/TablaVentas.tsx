'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { ColumnDef } from '@tanstack/react-table';
import {
    columnVisibilityFeature,
    flexRender,
    rowPaginationFeature,
    tableFeatures,
    useTable,
} from '@tanstack/react-table';
import {
    AlertCircle,
    Calendar,
    Check,
    ChevronLeft,
    ChevronRight,
    Copy,
    Eye,
    Loader2,
    Plus,
    Receipt,
    RefreshCw,
    RotateCcw,
    Search,
    User,
    X,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
    VentaRow,
    VentasFilters,
    VentasPaginatedResponse,
    VentaUsuarioOption,
} from '@/interfaces/ventas';
import { getVentasPaginatedAction } from '@/server/actions/venta/ventas-actions';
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
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import SheetVentaDetalle from './SheetVentaDetalle';

interface TablaVentasProps {
    initialData: VentasPaginatedResponse;
    initialFilters: VentasFilters;
    usuarios: VentaUsuarioOption[];
    availableYears: number[];
    isAdmin: boolean;
    currentUserName: string;
}

const features = tableFeatures({
    rowPaginationFeature,
    columnVisibilityFeature,
});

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

function toTwoDigitNumber(num: number): string {
    return num < 10 ? `0${num}` : String(num);
}

const MONTH_OPTIONS = MONTH_NAMES.map((label, index) => ({
    value: toTwoDigitNumber(index + 1),
    label,
}));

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
    const month = parts.find((p) => p.type === 'month')?.value || toTwoDigitNumber(1);
    const day = parts.find((p) => p.type === 'day')?.value || toTwoDigitNumber(1);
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

function buildQueryString(filters: VentasFilters, page: number, isAdmin: boolean): string {
    const params = new URLSearchParams();
    if (page > 1) params.set('page', String(page));
    if (filters.fecha) {
        params.set('fecha', filters.fecha);
    } else {
        if (filters.mes) params.set('mes', filters.mes);
        if (filters.anio) params.set('anio', filters.anio);
    }
    if (isAdmin && filters.usuarioId && filters.usuarioId !== 'all') {
        params.set('usuarioId', filters.usuarioId);
    }
    if (filters.search.trim()) {
        params.set('search', filters.search.trim());
    }
    return params.toString();
}

function renderEstadoBadge(row: VentaRow) {
    if (row.comprobanteEstado === false) {
        return (
            <span className="inline-flex items-center rounded-md bg-destructive/12 px-2.5 py-0.5 text-[13px] font-medium text-destructive">
                Anulada
            </span>
        );
    }
    if (row.saldoPendiente > 0.009) {
        return (
            <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2.5 py-0.5 text-[13px] font-medium text-amber-800 dark:text-amber-300 tabular-nums">
                Debe {formatSoles(row.saldoPendiente)}
            </span>
        );
    }
    if (!row.pagado) {
        return (
            <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2.5 py-0.5 text-[13px] font-medium text-amber-800 dark:text-amber-300">
                Pendiente
            </span>
        );
    }
    return (
        <span className="inline-flex items-center rounded-md bg-emerald-500/12 px-2.5 py-0.5 text-[13px] font-medium text-emerald-800 dark:text-emerald-300">
            Pagada
        </span>
    );
}

export default function TablaVentas({
    initialData,
    initialFilters,
    usuarios,
    availableYears,
    isAdmin,
    currentUserName,
}: TablaVentasProps) {
    const today = useMemo(() => getLimaTodayParts(), []);

    const [data, setData] = useState<VentasPaginatedResponse>(initialData);
    const [filters, setFilters] = useState<VentasFilters>(initialFilters);
    const [searchInput, setSearchInput] = useState(initialFilters.search);
    const [isLoading, setIsLoading] = useState(false);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [selectedVenta, setSelectedVenta] = useState<VentaRow | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);

    const requestSeqRef = useRef(0);
    const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const filtersRef = useRef<VentasFilters>(initialFilters);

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
        (nextFilters: VentasFilters, nextPage: number) => {
            if (typeof window === 'undefined') return;
            const qs = buildQueryString(nextFilters, nextPage, isAdmin);
            const nextUrl = qs ? `/dashboard/ventas?${qs}` : '/dashboard/ventas';
            window.history.replaceState(null, '', nextUrl);
        },
        [isAdmin]
    );

    const fetchPage = useCallback(
        async (nextFilters: VentasFilters, nextPage: number) => {
            const currentSeq = ++requestSeqRef.current;

            setFilters(nextFilters);
            filtersRef.current = nextFilters;
            setIsLoading(true);
            setFetchError(null);
            syncBrowserUrl(nextFilters, nextPage);

            try {
                const result = await getVentasPaginatedAction({
                    page: nextPage,
                    fecha: nextFilters.fecha,
                    mes: nextFilters.mes,
                    anio: nextFilters.anio,
                    usuarioId: nextFilters.usuarioId,
                    search: nextFilters.search,
                });

                if (requestSeqRef.current !== currentSeq) {
                    return;
                }

                if (!result.ok || !result.data) {
                    const message = result.error || 'No se pudieron obtener las ventas.';
                    setFetchError(message);
                    toast.error(message);
                    return;
                }

                setData(result.data);
            } catch {
                if (requestSeqRef.current !== currentSeq) {
                    return;
                }
                const message = 'Ocurrió un error al consultar las ventas.';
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
        const next: VentasFilters = {
            ...filtersRef.current,
            fecha: fechaVal,
            mes: fechaVal ? '' : filtersRef.current.mes,
            anio: fechaVal ? '' : filtersRef.current.anio,
        };
        void fetchPage(next, 1);
    };

    const handleMesChange = (mesVal: string) => {
        const next: VentasFilters = {
            ...filtersRef.current,
            fecha: '',
            mes: mesVal,
        };
        void fetchPage(next, 1);
    };

    const handleAnioChange = (anioVal: string) => {
        const next: VentasFilters = {
            ...filtersRef.current,
            fecha: '',
            anio: anioVal,
        };
        void fetchPage(next, 1);
    };

    const handleUsuarioChange = (usuarioVal: string) => {
        if (!isAdmin) return;
        const next: VentasFilters = {
            ...filtersRef.current,
            usuarioId: usuarioVal || 'all',
        };
        void fetchPage(next, 1);
    };

    const handleSearchChange = (value: string) => {
        setSearchInput(value);
        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }
        searchTimerRef.current = setTimeout(() => {
            const next: VentasFilters = {
                ...filtersRef.current,
                search: value.trim(),
            };
            void fetchPage(next, 1);
        }, 320);
    };

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }
        const next: VentasFilters = {
            ...filtersRef.current,
            search: searchInput.trim(),
        };
        void fetchPage(next, 1);
    };

    const handleClearSearch = () => {
        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }
        setSearchInput('');
        const next: VentasFilters = {
            ...filtersRef.current,
            search: '',
        };
        void fetchPage(next, 1);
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
        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }
        setSearchInput('');
        const resetFilters: VentasFilters = {
            fecha: '',
            mes: '',
            anio: '',
            usuarioId: isAdmin ? 'all' : filtersRef.current.usuarioId,
            search: '',
        };
        void fetchPage(resetFilters, 1);
    };

    const handlePageChange = (targetPage: number) => {
        if (targetPage < 1 || targetPage > data.totalPages || targetPage === data.currentPage) {
            return;
        }
        void fetchPage(filtersRef.current, targetPage);
    };

    const handleCopyRef = (e: React.MouseEvent, refCode: string, ventaId: string) => {
        e.stopPropagation();
        navigator.clipboard.writeText(refCode);
        setCopiedId(ventaId);
        toast.success(`Referencia copiada: ${refCode}`);
        setTimeout(() => setCopiedId(null), 1800);
    };

    const openDetalle = (row: VentaRow) => {
        setSelectedVenta(row);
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
        filters.fecha ||
            filters.mes ||
            filters.anio ||
            filters.search ||
            (isAdmin && filters.usuarioId && filters.usuarioId !== 'all')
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

        const userPart = !isAdmin
            ? currentUserName
            : filters.usuarioId !== 'all'
              ? usuarios.find((u) => u.id === filters.usuarioId)?.name || 'Usuario seleccionado'
              : 'Todos los usuarios';

        return `${periodPart} · ${userPart}`;
    }, [
        filters.fecha,
        filters.mes,
        filters.anio,
        filters.usuarioId,
        isAdmin,
        currentUserName,
        usuarios,
    ]);

    const activeChips = useMemo(() => {
        const chips: { key: 'fecha' | 'mes' | 'anio' | 'usuario'; label: string }[] = [];

        if (filters.fecha) {
            chips.push({
                key: 'fecha',
                label: `Fecha: ${formatDateLabel(filters.fecha)}`,
            });
        }
        if (!filters.fecha && filters.mes) {
            chips.push({
                key: 'mes',
                label: `Mes: ${getMonthLabel(filters.mes)}`,
            });
        }
        if (!filters.fecha && filters.anio) {
            chips.push({
                key: 'anio',
                label: `Año: ${filters.anio}`,
            });
        }
        if (isAdmin && filters.usuarioId !== 'all') {
            const usuario = usuarios.find((u) => u.id === filters.usuarioId);
            chips.push({
                key: 'usuario',
                label: `Usuario: ${usuario?.name || 'Seleccionado'}`,
            });
        }

        return chips;
    }, [filters.fecha, filters.mes, filters.anio, filters.usuarioId, isAdmin, usuarios]);

    const handleRemoveChip = (key: 'fecha' | 'mes' | 'anio' | 'usuario') => {
        if (key === 'fecha') {
            void fetchPage({ ...filtersRef.current, fecha: '' }, 1);
        } else if (key === 'mes') {
            void fetchPage({ ...filtersRef.current, mes: '' }, 1);
        } else if (key === 'anio') {
            void fetchPage({ ...filtersRef.current, anio: '' }, 1);
        } else {
            void fetchPage({ ...filtersRef.current, usuarioId: 'all' }, 1);
        }
    };

    const columns: ColumnDef<typeof features, VentaRow>[] = useMemo(
        () => [
            {
                accessorKey: 'codigoCorto',
                header: 'Venta',
                cell: ({ row }) => {
                    const v = row.original;
                    const primaryRef = v.numeroComprobante || v.codigoCorto;
                    const isCopied = copiedId === v.id;

                    return (
                        <div className="py-1 min-w-0">
                            <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold text-foreground tabular-nums whitespace-nowrap">
                                    {primaryRef}
                                </span>
                                <button
                                    type="button"
                                    onClick={(e) => handleCopyRef(e, primaryRef, v.id)}
                                    className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-[background-color,color] duration-150 cursor-pointer"
                                    aria-label={`Copiar referencia ${primaryRef}`}
                                >
                                    {isCopied ? (
                                        <Check className="size-3.5 text-emerald-600" />
                                    ) : (
                                        <Copy className="size-3.5" />
                                    )}
                                </button>
                            </div>
                            <div className="text-[13px] text-muted-foreground truncate mt-0.5">
                                {v.tipoComprobanteNombre}
                                {v.numeroComprobante ? ` · ${v.codigoCorto}` : ''}
                            </div>
                        </div>
                    );
                },
            },
            {
                accessorKey: 'fechaIso',
                header: 'Fecha',
                cell: ({ row }) => {
                    const v = row.original;
                    return (
                        <div className="py-1">
                            <div className="text-sm text-foreground tabular-nums whitespace-nowrap">
                                {v.fechaFormateada}
                            </div>
                            <div className="text-[13px] text-muted-foreground tabular-nums truncate max-w-44">
                                {v.horaFormateada} · {v.sucursalNombre}
                            </div>
                        </div>
                    );
                },
            },
            {
                accessorKey: 'clienteNombre',
                header: 'Cliente',
                cell: ({ row }) => {
                    const v = row.original;
                    return (
                        <div className="py-1 min-w-0 max-w-52">
                            <div
                                className="text-sm font-medium text-foreground truncate"
                                title={v.clienteNombre}
                            >
                                {v.clienteNombre}
                            </div>
                            <div className="text-[13px] text-muted-foreground tabular-nums truncate mt-0.5">
                                {v.numeroDocumento
                                    ? `${v.tipoDocumentoNombre ? `${v.tipoDocumentoNombre} · ` : ''}${v.numeroDocumento}`
                                    : 'Sin documento'}
                            </div>
                        </div>
                    );
                },
            },
            {
                accessorKey: 'vendedorNombre',
                header: 'Usuario',
                cell: ({ row }) => {
                    const v = row.original;
                    return (
                        <div className="py-1 min-w-0 max-w-44">
                            <div
                                className="text-sm font-medium text-foreground truncate"
                                title={v.vendedorNombre}
                            >
                                {v.vendedorNombre}
                            </div>
                            <div className="text-[13px] text-muted-foreground tabular-nums truncate mt-0.5">
                                {v.metodoPagoNombre} · {v.unidadesCount}{' '}
                                {v.unidadesCount === 1 ? 'ud.' : 'uds.'}
                            </div>
                        </div>
                    );
                },
            },
            {
                id: 'estado',
                header: 'Estado',
                cell: ({ row }) => <div className="py-1">{renderEstadoBadge(row.original)}</div>,
            },
            {
                accessorKey: 'total',
                header: () => <div className="text-right">Total</div>,
                cell: ({ row }) => {
                    const v = row.original;
                    return (
                        <div className="text-right py-1">
                            <div
                                className={`text-sm font-semibold tabular-nums whitespace-nowrap ${
                                    v.comprobanteEstado === false
                                        ? 'text-muted-foreground line-through'
                                        : 'text-foreground'
                                }`}
                            >
                                {formatSoles(v.total)}
                            </div>
                            {v.descuento > 0 ? (
                                <div className="text-[13px] text-muted-foreground tabular-nums">
                                    Desc. -{formatSoles(v.descuento)}
                                </div>
                            ) : v.recargo > 0 ? (
                                <div className="text-[13px] text-muted-foreground tabular-nums">
                                    Rec. +{formatSoles(v.recargo)}
                                </div>
                            ) : null}
                        </div>
                    );
                },
            },
            {
                id: 'acciones',
                header: () => <span className="sr-only">Detalle</span>,
                cell: ({ row }) => (
                    <div className="text-right">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                                e.stopPropagation();
                                openDetalle(row.original);
                            }}
                            className="h-8 px-2.5 text-[13px] font-medium text-muted-foreground hover:text-foreground gap-1.5 cursor-pointer"
                        >
                            <Eye className="size-3.5" />
                            <span>Ver</span>
                        </Button>
                    </div>
                ),
            },
        ],
        [copiedId]
    );

    const table = useTable(
        {
            features,
            data: data.ventas,
            columns,
            manualPagination: true,
            rowCount: data.totalCount,
            state: {
                pagination: {
                    pageIndex: data.currentPage - 1,
                    pageSize: data.pageSize,
                },
            },
        },
        (state) => ({ pagination: state.pagination })
    );

    const { pages, showLeftEllipsis, showRightEllipsis } = usePagination({
        currentPage: data.currentPage,
        totalPages: data.totalPages,
        paginationItemsToDisplay: 5,
    });

    const rangeStart =
        data.totalCount === 0 ? 0 : (data.currentPage - 1) * data.pageSize + 1;
    const rangeEnd = Math.min(data.currentPage * data.pageSize, data.totalCount);

    return (
        <div className="flex flex-col gap-6 w-full">
            {/* Encabezado directo sin adornos ni etiquetas decorativas */}
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                            {isAdmin ? 'Ventas' : 'Mis ventas'}
                        </h1>
                        {isLoading && (
                            <Loader2
                                className="size-4 text-muted-foreground animate-spin shrink-0"
                                aria-label="Cargando ventas"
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
                        href="/dashboard/pos"
                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                        <Plus className="size-4" />
                        <span>Nueva venta</span>
                    </Link>
                </div>
            </header>

            {/* Banda resumen asimétrica: jerarquía tipográfica sobre superficie tonal plana */}
            <section
                aria-label="Resumen de ventas"
                className="rounded-xl bg-muted/45 p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
                <div className="lg:col-span-5 space-y-1">
                    <div className="text-[13px] font-medium text-muted-foreground">
                        Total vendido en el periodo
                    </div>
                    <div className="text-3xl sm:text-4xl font-semibold tracking-tight text-foreground tabular-nums">
                        {formatSoles(data.metrics.montoTotal)}
                    </div>
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                        {data.metrics.totalVentas}{' '}
                        {data.metrics.totalVentas === 1
                            ? 'venta registrada'
                            : 'ventas registradas'}
                        {data.metrics.montoDescuentos > 0
                            ? ` · Desc. ${formatSoles(data.metrics.montoDescuentos)}`
                            : ''}
                        {data.metrics.ventasAnuladas > 0
                            ? ` · ${data.metrics.ventasAnuladas} ${
                                  data.metrics.ventasAnuladas === 1 ? 'anulada' : 'anuladas'
                              }`
                            : ''}
                    </p>
                </div>

                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-5 sm:gap-6">
                    <div className="space-y-0.5">
                        <div className="text-[13px] text-muted-foreground">Ticket promedio</div>
                        <div className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {formatSoles(data.metrics.ticketPromedio)}
                        </div>
                        <div className="text-[13px] text-muted-foreground">
                            Por venta vigente
                        </div>
                    </div>

                    <div className="space-y-0.5">
                        <div className="text-[13px] text-muted-foreground">Pagadas al día</div>
                        <div className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {data.metrics.ventasPagadas}
                        </div>
                        <div className="text-[13px] text-muted-foreground tabular-nums">
                            {data.metrics.totalVentas > 0
                                ? `${Math.round(
                                      (data.metrics.ventasPagadas / data.metrics.totalVentas) *
                                          100
                                  )}% del periodo`
                                : 'Sin movimientos'}
                        </div>
                    </div>

                    <div className="space-y-0.5 col-span-2 sm:col-span-1">
                        <div className="text-[13px] text-muted-foreground">Saldo pendiente</div>
                        <div
                            className={
                                data.metrics.montoSaldoPendiente > 0.009
                                    ? 'text-xl sm:text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums'
                                    : 'text-xl sm:text-2xl font-semibold text-foreground tabular-nums'
                            }
                        >
                            {formatSoles(data.metrics.montoSaldoPendiente)}
                        </div>
                        <div className="text-[13px] text-muted-foreground tabular-nums">
                            {data.metrics.ventasPendientes > 0
                                ? `${data.metrics.ventasPendientes} ${
                                      data.metrics.ventasPendientes === 1
                                          ? 'venta pendiente'
                                          : 'ventas pendientes'
                                  }`
                                : 'Sin saldos por cobrar'}
                        </div>
                    </div>
                </div>
            </section>

            {/* Barra de filtros explícitos: Fecha, Mes, Año, Usuario + búsqueda */}
            <section
                aria-label="Filtros de ventas"
                className="rounded-xl bg-muted/30 p-4 space-y-4"
            >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0">
                        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                        <Input
                            type="text"
                            value={searchInput}
                            onChange={(e) => handleSearchChange(e.target.value)}
                            placeholder="Buscar por cliente, DNI/RUC, comprobante o sucursal..."
                            aria-label="Buscar ventas"
                            className="h-10 pl-9 pr-9 text-sm bg-background border-border/80"
                        />
                        {searchInput && (
                            <button
                                type="button"
                                onClick={handleClearSearch}
                                aria-label="Limpiar búsqueda"
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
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
                                    disabled={isLoading}
                                    className={`rounded-md px-2.5 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer ${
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

                {/* Fila dedicada de filtros solicitados: Fecha, Mes, Año y Usuario */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* Fecha exacta */}
                    <div className="space-y-1.5">
                        <label
                            htmlFor="filtro-fecha"
                            className="block text-[13px] font-medium text-muted-foreground"
                        >
                            Fecha
                        </label>
                        <div className="relative">
                            <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                            <input
                                id="filtro-fecha"
                                type="date"
                                value={filters.fecha}
                                onChange={(e) => handleFechaChange(e.target.value)}
                                className="h-10 w-full rounded-md border border-border/80 bg-background pl-9 pr-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                            />
                        </div>
                    </div>

                    {/* Mes */}
                    <div className="space-y-1.5">
                        <label
                            htmlFor="filtro-mes"
                            className="block text-[13px] font-medium text-muted-foreground"
                        >
                            Mes
                        </label>
                        <select
                            id="filtro-mes"
                            value={filters.mes}
                            onChange={(e) => handleMesChange(e.target.value)}
                            className="h-10 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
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
                            htmlFor="filtro-anio"
                            className="block text-[13px] font-medium text-muted-foreground"
                        >
                            Año
                        </label>
                        <select
                            id="filtro-anio"
                            value={filters.anio}
                            onChange={(e) => handleAnioChange(e.target.value)}
                            className="h-10 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                        >
                            <option value="">Todos los años</option>
                            {yearOptions.map((yr) => (
                                <option key={yr} value={String(yr)}>
                                    {yr}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* Usuario */}
                    <div className="space-y-1.5">
                        <label
                            htmlFor="filtro-usuario"
                            className="block text-[13px] font-medium text-muted-foreground"
                        >
                            Usuario
                        </label>
                        {isAdmin ? (
                            <select
                                id="filtro-usuario"
                                value={filters.usuarioId}
                                onChange={(e) => handleUsuarioChange(e.target.value)}
                                className="h-10 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                            >
                                <option value="all">Todos los usuarios</option>
                                {usuarios.map((u) => (
                                    <option key={u.id} value={u.id}>
                                        {u.name}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            <div
                                id="filtro-usuario"
                                className="flex h-10 w-full items-center gap-2 rounded-md bg-muted/60 px-3 text-sm text-foreground"
                            >
                                <User className="size-4 text-muted-foreground shrink-0" />
                                <span className="truncate">{currentUserName}</span>
                            </div>
                        )}
                    </div>
                </div>

                {/* Chips removibles de filtros activos */}
                {activeChips.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {activeChips.map((chip) => (
                            <button
                                key={chip.key}
                                type="button"
                                onClick={() => handleRemoveChip(chip.key)}
                                disabled={isLoading}
                                className="inline-flex items-center gap-1.5 rounded-md bg-background hover:bg-muted px-2.5 py-1 text-[13px] text-foreground transition-[background-color] duration-150 cursor-pointer"
                            >
                                <span>{chip.label}</span>
                                <X className="size-3.5 text-muted-foreground" />
                            </button>
                        ))}
                    </div>
                )}
            </section>

            {/* Estado de error recuperable */}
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
            <div
                className={`lg:hidden space-y-3 transition-opacity duration-150 ${
                    isLoading ? 'opacity-55 pointer-events-none' : 'opacity-100'
                }`}
            >
                {data.ventas.length > 0 ? (
                    data.ventas.map((v) => {
                        const primaryRef = v.numeroComprobante || v.codigoCorto;
                        return (
                            <div
                                key={v.id}
                                onClick={() => openDetalle(v)}
                                className="rounded-xl bg-muted/35 p-4 space-y-3 cursor-pointer hover:bg-muted/55 transition-[background-color] duration-150"
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0 space-y-0.5">
                                        <div className="text-sm font-semibold text-foreground tabular-nums truncate">
                                            {primaryRef}
                                        </div>
                                        <div className="text-[13px] text-muted-foreground tabular-nums">
                                            {v.fechaFormateada}, {v.horaFormateada} · {v.sucursalNombre}
                                        </div>
                                    </div>
                                    <div className="shrink-0">{renderEstadoBadge(v)}</div>
                                </div>

                                <div className="grid grid-cols-2 gap-3 text-[13px]">
                                    <div className="min-w-0">
                                        <div className="text-muted-foreground">Cliente</div>
                                        <div className="font-medium text-foreground truncate">
                                            {v.clienteNombre}
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <div className="text-muted-foreground">Total</div>
                                        <div
                                            className={`font-semibold tabular-nums ${
                                                v.comprobanteEstado === false
                                                    ? 'text-muted-foreground line-through'
                                                    : 'text-foreground'
                                            }`}
                                        >
                                            {formatSoles(v.total)}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-1">
                                    <span className="text-[13px] text-muted-foreground truncate">
                                        {v.vendedorNombre} · {v.metodoPagoNombre}
                                    </span>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            openDetalle(v);
                                        }}
                                        className="h-8 px-3 text-[13px] font-medium gap-1.5 cursor-pointer"
                                    >
                                        <Eye className="size-3.5" />
                                        <span>Detalle</span>
                                    </Button>
                                </div>
                            </div>
                        );
                    })
                ) : (
                    <div className="rounded-xl bg-muted/35 p-8 text-center space-y-2.5">
                        <Receipt className="size-8 mx-auto text-muted-foreground/60" />
                        <p className="text-[15px] font-medium text-foreground">
                            No hay ventas para mostrar
                        </p>
                        <p className="text-sm text-muted-foreground">
                            {isFiltered
                                ? 'Ninguna venta coincide con los filtros seleccionados.'
                                : 'Cuando se registren ventas en el punto de venta aparecerán listadas aquí.'}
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

            {/* Vista escritorio (>= lg): tabla real de ventas */}
            <div className="hidden lg:block rounded-xl bg-card border border-border/80 overflow-hidden">
                <Table className="min-w-210">
                    <TableHeader className="bg-muted/45">
                        {table.getHeaderGroups().map((headerGroup) => (
                            <TableRow key={headerGroup.id} className="hover:bg-transparent">
                                {headerGroup.headers.map((header) => (
                                    <TableHead
                                        key={header.id}
                                        className="h-11 px-4 text-[13px] font-semibold text-foreground"
                                    >
                                        {header.isPlaceholder
                                            ? null
                                            : flexRender(
                                                  header.column.columnDef.header,
                                                  header.getContext()
                                              )}
                                    </TableHead>
                                ))}
                            </TableRow>
                        ))}
                    </TableHeader>

                    <TableBody
                        className={`transition-opacity duration-150 ${
                            isLoading ? 'opacity-55 pointer-events-none' : 'opacity-100'
                        }`}
                    >
                        {table.getRowModel().rows.length > 0 ? (
                            table.getRowModel().rows.map((row) => (
                                <TableRow
                                    key={row.id}
                                    onClick={() => openDetalle(row.original)}
                                    className="hover:bg-muted/35 transition-[background-color] duration-150 cursor-pointer"
                                >
                                    {row.getVisibleCells().map((cell) => (
                                        <TableCell key={cell.id} className="px-4 py-3 align-middle">
                                            {flexRender(
                                                cell.column.columnDef.cell,
                                                cell.getContext()
                                            )}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            ))
                        ) : (
                            <TableRow className="hover:bg-transparent">
                                <TableCell
                                    colSpan={columns.length}
                                    className="py-12 px-6 text-center"
                                >
                                    <div className="max-w-md mx-auto space-y-2.5">
                                        <Receipt className="size-8 mx-auto text-muted-foreground/60" />
                                        <p className="text-[15px] font-medium text-foreground">
                                            No hay ventas para mostrar
                                        </p>
                                        <p className="text-sm text-muted-foreground">
                                            {isFiltered
                                                ? 'Ninguna venta coincide con la fecha, mes, año o usuario seleccionados.'
                                                : 'Aún no existen ventas registradas en el sistema.'}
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

            {/* Paginación bajo demanda (15 resultados por petición al servidor) */}
            {data.totalCount > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                        Mostrando {rangeStart}–{rangeEnd} de {data.totalCount}{' '}
                        {data.totalCount === 1 ? 'venta' : 'ventas'} · Página {data.currentPage} de{' '}
                        {data.totalPages} ({data.pageSize} por página)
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

            <SheetVentaDetalle
                venta={selectedVenta}
                open={isDetailOpen}
                onOpenChange={setIsDetailOpen}
                isAdmin={isAdmin}
            />
        </div>
    );
}
