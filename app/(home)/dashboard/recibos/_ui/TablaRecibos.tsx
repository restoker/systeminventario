'use client';

import React, { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ColumnDef } from '@tanstack/react-table';
import {
    columnVisibilityFeature,
    flexRender,
    rowPaginationFeature,
    tableFeatures,
    useTable,
} from '@tanstack/react-table';
import {
    Calendar,
    Check,
    ChevronLeft,
    ChevronRight,
    Copy,
    Download,
    Eye,
    FileText,
    Loader2,
    Receipt,
    RotateCcw,
    Search,
    Store,
    X,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
    ReciboEstadoFiltro,
    ReciboMetodoPagoOption,
    ReciboOrdenFiltro,
    ReciboRow,
    ReciboSucursalOption,
    RecibosFilters,
    RecibosMetrics,
    TipoReciboCountOption,
} from '@/interfaces/recibos';
import { exportarRecibosCSVAction } from '@/server/actions/recibos/recibos-actions';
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
import SheetReciboDetalle from './SheetReciboDetalle';

interface TablaRecibosProps {
    recibos: ReciboRow[];
    totalCount: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
    metrics: RecibosMetrics;
    tipoReciboTabs: TipoReciboCountOption[];
    metodosPago: ReciboMetodoPagoOption[];
    sucursales: ReciboSucursalOption[];
    availableYears: number[];
    isAdmin: boolean;
    filters: RecibosFilters;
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

function toTwoDigitMonth(monthNumber: number): string {
    return monthNumber < 10 ? `0${monthNumber}` : String(monthNumber);
}

const MONTH_OPTIONS = MONTH_NAMES.map((label, index) => ({
    value: toTwoDigitMonth(index + 1),
    label,
}));

const solesFormatter = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function formatSoles(value: number): string {
    return `S/ ${solesFormatter.format(value)}`;
}

function getLimaTodayParts(): { year: number; month: string; day: string; isoDay: string; isoMonth: string } {
    const parts = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'America/Lima',
    }).formatToParts(new Date());

    const year = Number(parts.find((p) => p.type === 'year')?.value || new Date().getFullYear());
    const month = parts.find((p) => p.type === 'month')?.value || toTwoDigitMonth(1);
    const day = parts.find((p) => p.type === 'day')?.value || toTwoDigitMonth(1);
    return {
        year,
        month,
        day,
        isoDay: `${year}-${month}-${day}`,
        isoMonth: `${year}-${month}`,
    };
}

function getPreviousMonthIso(year: number, monthStr: string): string {
    const monthNum = Number(monthStr);
    if (monthNum === 1) {
        return `${year - 1}-12`;
    }
    return `${year}-${toTwoDigitMonth(monthNum - 1)}`;
}

function formatMonthLabel(mesIso: string): string {
    const match = mesIso.match(/^(\d{4})-(\d{2})$/);
    if (!match) return mesIso;
    const monthItem = MONTH_OPTIONS.find((m) => m.value === match[2]);
    return monthItem ? `${monthItem.label} ${match[1]}` : mesIso;
}

function formatDayLabel(diaIso: string): string {
    const match = diaIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return diaIso;
    const monthItem = MONTH_OPTIONS.find((m) => m.value === match[2]);
    const shortMonth = monthItem ? monthItem.label.slice(0, 3).toLowerCase() : match[2];
    return `${Number(match[3])} ${shortMonth} ${match[1]}`;
}

function renderEstadoBadge(row: ReciboRow) {
    if (row.comprobanteEstado === false) {
        return (
            <span className="inline-flex items-center rounded-md bg-destructive/12 px-2.5 py-0.5 text-[13px] font-medium text-destructive">
                Anulado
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
    if (row.sinComprobante) {
        return (
            <span className="inline-flex items-center rounded-md bg-muted px-2.5 py-0.5 text-[13px] font-medium text-muted-foreground">
                Sin comprobante
            </span>
        );
    }
    return (
        <span className="inline-flex items-center rounded-md bg-emerald-500/12 px-2.5 py-0.5 text-[13px] font-medium text-emerald-800 dark:text-emerald-300">
            Emitido
        </span>
    );
}

export default function TablaRecibos({
    recibos,
    totalCount,
    currentPage,
    totalPages,
    pageSize,
    metrics,
    tipoReciboTabs,
    metodosPago,
    sucursales,
    availableYears,
    isAdmin,
    filters,
}: TablaRecibosProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [isPending, startTransition] = useTransition();

    const todayInfo = useMemo(() => getLimaTodayParts(), []);
    const previousMonthIso = useMemo(
        () => getPreviousMonthIso(todayInfo.year, todayInfo.month),
        [todayInfo.year, todayInfo.month]
    );

    // Sincronización controlada del campo de búsqueda con URL
    const [prevFilterSearch, setPrevFilterSearch] = useState(filters.search || '');
    const [searchInput, setSearchInput] = useState(filters.search || '');
    const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Año auxiliar cuando el usuario elige mes (derivado de URL si hay mes activo)
    const parsedMesMonth = filters.mes ? filters.mes.slice(5, 7) : '';
    const [manualYear, setManualYear] = useState<number>(todayInfo.year);
    const selectedYear = filters.mes ? Number(filters.mes.slice(0, 4)) || todayInfo.year : manualYear;

    const [copiedId, setCopiedId] = useState<string | null>(null);
    const [isExporting, setIsExporting] = useState(false);
    const [selectedRecibo, setSelectedRecibo] = useState<ReciboRow | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);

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

    const navigateWithParams = (updates: Record<string, string | null>) => {
        const params = new URLSearchParams(searchParams.toString());

        for (const [key, value] of Object.entries(updates)) {
            const isDefault =
                !value ||
                value === 'all' ||
                (key === 'page' && value === '1') ||
                (key === 'sortBy' && value === 'recientes');
            if (isDefault) {
                params.delete(key);
            } else {
                params.set(key, value);
            }
        }

        const qs = params.toString();
        startTransition(() => {
            router.push(qs ? `/dashboard/recibos?${qs}` : '/dashboard/recibos', {
                scroll: false,
            });
        });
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

    const handleClearSearch = () => {
        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }
        setSearchInput('');
        navigateWithParams({
            search: null,
            page: '1',
        });
    };

    const handleMonthChange = (monthVal: string) => {
        if (!monthVal) {
            navigateWithParams({ mes: null, dia: null, page: '1' });
            return;
        }
        navigateWithParams({
            mes: `${selectedYear}-${monthVal}`,
            dia: null,
            page: '1',
        });
    };

    const handleYearChange = (yearVal: string) => {
        const yr = Number(yearVal);
        setManualYear(yr);
        const monthToUse = parsedMesMonth || todayInfo.month;
        navigateWithParams({
            mes: `${yr}-${monthToUse}`,
            dia: null,
            page: '1',
        });
    };

    const handleDayChange = (dayVal: string) => {
        navigateWithParams({
            dia: dayVal || null,
            mes: null,
            page: '1',
        });
    };

    const handleClearAllFilters = () => {
        if (searchTimerRef.current) {
            clearTimeout(searchTimerRef.current);
        }
        setSearchInput('');
        startTransition(() => {
            router.push('/dashboard/recibos', { scroll: false });
        });
    };

    const handleCopyNumero = (e: React.MouseEvent, numero: string, ventaId: string) => {
        e.stopPropagation();
        navigator.clipboard.writeText(numero);
        setCopiedId(ventaId);
        toast.success(`Recibo copiado: ${numero}`);
        setTimeout(() => setCopiedId(null), 1800);
    };

    const openDetalle = (row: ReciboRow) => {
        setSelectedRecibo(row);
        setIsDetailOpen(true);
    };

    const handleExportCSV = async () => {
        try {
            setIsExporting(true);
            const res = await exportarRecibosCSVAction(filters);
            if (!res.success || !res.csvContent) {
                toast.error(res.error || 'No fue posible exportar los recibos.');
                return;
            }

            const blob = new Blob([res.csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const suffix = filters.dia || filters.mes || todayInfo.isoDay;
            link.setAttribute('href', url);
            link.setAttribute('download', `recibos_${suffix}.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            toast.success(`Listado exportado (${res.count} recibos).`);
        } catch {
            toast.error('Ocurrió un error al descargar el archivo CSV.');
        } finally {
            setIsExporting(false);
        }
    };

    const isFiltered = Boolean(
        filters.search ||
            filters.mes ||
            filters.dia ||
            filters.tipoRecibo !== 'all' ||
            filters.metodoPagoId !== 'all' ||
            filters.estado !== 'all' ||
            (isAdmin && filters.sucursalId && filters.sucursalId !== 'all') ||
            filters.sortBy !== 'recientes'
    );

    const yearOptions = useMemo(() => {
        const set = new Set<number>([...availableYears, todayInfo.year, selectedYear]);
        return Array.from(set).sort((a, b) => b - a);
    }, [availableYears, todayInfo.year, selectedYear]);

    const scopeSubtitle = useMemo(() => {
        const periodPart = filters.dia
            ? `Día ${formatDayLabel(filters.dia)}`
            : filters.mes
              ? formatMonthLabel(filters.mes)
              : 'Historial completo';

        const branchPart = !isAdmin
            ? sucursales[0]?.nombre || 'Tu sucursal'
            : filters.sucursalId !== 'all'
              ? sucursales.find((s) => s.id === filters.sucursalId)?.nombre || 'Sucursal'
              : 'Todas las sucursales';

        return `${periodPart} · ${branchPart}`;
    }, [filters.dia, filters.mes, filters.sucursalId, isAdmin, sucursales]);

    const activeQuickPeriod = (() => {
        if (!filters.dia && !filters.mes) return 'all';
        if (filters.dia === todayInfo.isoDay) return 'hoy';
        if (!filters.dia && filters.mes === todayInfo.isoMonth) return 'este_mes';
        if (!filters.dia && filters.mes === previousMonthIso) return 'mes_pasado';
        return 'custom';
    })();

    const activeChips = useMemo(() => {
        const chips: { key: string; label: string; onRemove: () => void }[] = [];

        if (filters.dia) {
            chips.push({
                key: 'dia',
                label: `Día: ${formatDayLabel(filters.dia)}`,
                onRemove: () => navigateWithParams({ dia: null, page: '1' }),
            });
        } else if (filters.mes) {
            chips.push({
                key: 'mes',
                label: `Mes: ${formatMonthLabel(filters.mes)}`,
                onRemove: () => navigateWithParams({ mes: null, page: '1' }),
            });
        }

        if (filters.metodoPagoId !== 'all') {
            const pago = metodosPago.find((p) => p.id === filters.metodoPagoId);
            chips.push({
                key: 'pago',
                label: `Pago: ${pago?.nombre || 'Método'}`,
                onRemove: () => navigateWithParams({ metodoPagoId: null, page: '1' }),
            });
        }

        if (filters.estado !== 'all') {
            const estadoLabels: Record<ReciboEstadoFiltro, string> = {
                all: 'Todos',
                pagado: 'Emitidos / Pagados',
                pendiente: 'Con saldo pendiente',
                anulado: 'Anulados',
            };
            chips.push({
                key: 'estado',
                label: `Estado: ${estadoLabels[filters.estado]}`,
                onRemove: () => navigateWithParams({ estado: null, page: '1' }),
            });
        }

        if (isAdmin && filters.sucursalId !== 'all') {
            const suc = sucursales.find((s) => s.id === filters.sucursalId);
            chips.push({
                key: 'sucursal',
                label: `Sucursal: ${suc?.nombre || 'Sede'}`,
                onRemove: () => navigateWithParams({ sucursalId: null, page: '1' }),
            });
        }

        return chips;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filters.dia, filters.mes, filters.metodoPagoId, filters.estado, filters.sucursalId, isAdmin, metodosPago, sucursales]);

    const columns: ColumnDef<typeof features, ReciboRow>[] = useMemo(
        () => [
            {
                accessorKey: 'numeroRecibo',
                header: 'Recibo',
                cell: ({ row }) => {
                    const r = row.original;
                    const isCopied = copiedId === r.ventaId;

                    return (
                        <div className="flex items-start gap-3 py-1 min-w-0">
                            <div className="size-9 rounded-lg bg-muted flex items-center justify-center shrink-0 text-muted-foreground mt-0.5">
                                {r.sinComprobante ? (
                                    <FileText className="size-4" />
                                ) : (
                                    <Receipt className="size-4 text-foreground/80" />
                                )}
                            </div>
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <span className="text-sm font-semibold text-foreground tabular-nums whitespace-nowrap">
                                        {r.numeroRecibo}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={(e) =>
                                            handleCopyNumero(e, r.numeroRecibo, r.ventaId)
                                        }
                                        className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-[background-color,color] duration-150 cursor-pointer"
                                        aria-label={`Copiar recibo ${r.numeroRecibo}`}
                                    >
                                        {isCopied ? (
                                            <Check className="size-3.5 text-emerald-600" />
                                        ) : (
                                            <Copy className="size-3.5" />
                                        )}
                                    </button>
                                </div>
                                <div className="text-[13px] text-muted-foreground truncate mt-0.5">
                                    {r.tipoReciboNombre}
                                    {r.serie ? ` · Serie ${r.serie}` : ''}
                                </div>
                            </div>
                        </div>
                    );
                },
            },
            {
                accessorKey: 'fechaIso',
                header: 'Fecha y sucursal',
                cell: ({ row }) => {
                    const r = row.original;
                    return (
                        <div className="py-1">
                            <div className="text-sm text-foreground tabular-nums whitespace-nowrap">
                                {r.fechaFormateada}
                            </div>
                            <div className="text-[13px] text-muted-foreground tabular-nums truncate max-w-44">
                                {r.horaFormateada} · {r.sucursalNombre}
                            </div>
                        </div>
                    );
                },
            },
            {
                accessorKey: 'clienteNombre',
                header: 'Cliente',
                cell: ({ row }) => {
                    const r = row.original;
                    return (
                        <div className="py-1 min-w-0 max-w-56">
                            <div
                                className="text-sm font-medium text-foreground truncate"
                                title={r.clienteNombre}
                            >
                                {r.clienteNombre}
                            </div>
                            <div className="text-[13px] text-muted-foreground tabular-nums truncate mt-0.5">
                                {r.numeroDocumento
                                    ? `${r.tipoDocumentoNombre ? `${r.tipoDocumentoNombre} · ` : ''}${r.numeroDocumento}`
                                    : 'Sin documento'}
                            </div>
                        </div>
                    );
                },
            },
            {
                accessorKey: 'metodoPagoNombre',
                header: 'Pago y detalle',
                cell: ({ row }) => {
                    const r = row.original;
                    return (
                        <div className="py-1 min-w-0 max-w-48">
                            <div className="text-sm text-foreground truncate">
                                {r.metodoPagoNombre}
                            </div>
                            <div className="text-[13px] text-muted-foreground tabular-nums truncate mt-0.5">
                                {r.unidadesCount} {r.unidadesCount === 1 ? 'ud.' : 'uds.'} ·{' '}
                                {r.vendedorNombre}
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
                    const r = row.original;
                    return (
                        <div className="text-right py-1">
                            <div
                                className={`text-sm font-semibold tabular-nums whitespace-nowrap ${
                                    r.comprobanteEstado === false
                                        ? 'text-muted-foreground line-through'
                                        : 'text-foreground'
                                }`}
                            >
                                {formatSoles(r.total)}
                            </div>
                            {r.descuento > 0 ? (
                                <div className="text-[13px] text-muted-foreground tabular-nums">
                                    Desc. -{formatSoles(r.descuento)}
                                </div>
                            ) : r.recargo > 0 ? (
                                <div className="text-[13px] text-muted-foreground tabular-nums">
                                    Rec. +{formatSoles(r.recargo)}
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
            data: recibos,
            columns,
            manualPagination: true,
            rowCount: totalCount,
            state: {
                pagination: {
                    pageIndex: currentPage - 1,
                    pageSize,
                },
            },
        },
        (state) => ({ pagination: state.pagination })
    );

    const { pages, showLeftEllipsis, showRightEllipsis } = usePagination({
        currentPage,
        totalPages,
        paginationItemsToDisplay: 5,
    });

    const rangeStart = totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
    const rangeEnd = Math.min(currentPage * pageSize, totalCount);

    return (
        <div className="flex flex-col gap-6 w-full">
            {/* Encabezado */}
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                            Recibos de venta
                        </h1>
                        {isPending && (
                            <Loader2
                                className="size-4 text-primary animate-spin shrink-0"
                                aria-label="Cargando recibos del servidor"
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
                            disabled={isPending}
                            className="h-9 px-3 text-sm gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <RotateCcw className="size-3.5" />
                            <span>Limpiar</span>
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

            {/* Banda resumen asimétrica (sin cajas repetidas ni sombras) */}
            <section
                aria-label="Resumen de recibos"
                className="rounded-xl bg-muted/45 p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
                <div className="lg:col-span-5 space-y-1">
                    <div className="text-[13px] font-medium text-muted-foreground">
                        Importe facturado en el periodo
                    </div>
                    <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                        {formatSoles(metrics.montoTotal)}
                    </div>
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                        {metrics.totalRecibos}{' '}
                        {metrics.totalRecibos === 1 ? 'recibo registrado' : 'recibos registrados'}
                        {metrics.montoDescuentos > 0
                            ? ` · Desc. ${formatSoles(metrics.montoDescuentos)}`
                            : ''}
                        {metrics.recibosAnulados > 0
                            ? ` · ${metrics.recibosAnulados} ${
                                  metrics.recibosAnulados === 1 ? 'anulado' : 'anulados'
                              }`
                            : ''}
                    </p>
                </div>

                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-5 sm:gap-6">
                    <div className="space-y-0.5">
                        <div className="text-[13px] text-muted-foreground">Ticket promedio</div>
                        <div className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {formatSoles(metrics.ticketPromedio)}
                        </div>
                        <div className="text-[13px] text-muted-foreground">
                            Por recibo vigente
                        </div>
                    </div>

                    <div className="space-y-0.5">
                        <div className="text-[13px] text-muted-foreground">Pagados al día</div>
                        <div className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {metrics.recibosPagados}
                        </div>
                        <div className="text-[13px] text-muted-foreground tabular-nums">
                            {metrics.totalRecibos > 0
                                ? `${Math.round(
                                      (metrics.recibosPagados / metrics.totalRecibos) * 100
                                  )}% del listado`
                                : 'Sin movimientos'}
                        </div>
                    </div>

                    <div className="space-y-0.5 col-span-2 sm:col-span-1">
                        <div className="text-[13px] text-muted-foreground">Saldo pendiente</div>
                        <div
                            className={
                                metrics.montoSaldoPendiente > 0.009
                                    ? 'text-xl sm:text-2xl font-semibold text-amber-700 dark:text-amber-300 tabular-nums'
                                    : 'text-xl sm:text-2xl font-semibold text-foreground tabular-nums'
                            }
                        >
                            {formatSoles(metrics.montoSaldoPendiente)}
                        </div>
                        <div className="text-[13px] text-muted-foreground tabular-nums">
                            {metrics.recibosPendientes > 0
                                ? `${metrics.recibosPendientes} ${
                                      metrics.recibosPendientes === 1
                                          ? 'recibo pendiente'
                                          : 'recibos pendientes'
                                  }`
                                : 'Sin saldos pendientes'}
                        </div>
                    </div>
                </div>
            </section>

            {/* Controles de filtrado */}
            <section aria-label="Filtros de recibos" className="space-y-3.5">
                {/* Fila 1: Pestañas de tipo de recibo + atajos rápidos de fecha */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div
                        role="tablist"
                        aria-label="Tipo de recibo"
                        className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted/55 p-1"
                    >
                        {tipoReciboTabs.map((tab) => {
                            const active = filters.tipoRecibo === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() =>
                                        navigateWithParams({
                                            tipoRecibo: tab.id === 'all' ? null : tab.id,
                                            page: '1',
                                        })
                                    }
                                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer ${
                                        active
                                            ? 'bg-background text-foreground font-medium'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    <span>{tab.nombre}</span>
                                    <span className="tabular-nums opacity-75">{tab.count}</span>
                                </button>
                            );
                        })}
                    </div>

                    <div
                        role="group"
                        aria-label="Atajos de periodo"
                        className="inline-flex items-center gap-1 rounded-lg bg-muted/45 p-1"
                    >
                        {[
                            { id: 'all', label: 'Todo', params: { dia: null, mes: null } },
                            {
                                id: 'hoy',
                                label: 'Hoy',
                                params: { dia: todayInfo.isoDay, mes: null },
                            },
                            {
                                id: 'este_mes',
                                label: 'Este mes',
                                params: { dia: null, mes: todayInfo.isoMonth },
                            },
                            {
                                id: 'mes_pasado',
                                label: 'Mes anterior',
                                params: { dia: null, mes: previousMonthIso },
                            },
                        ].map((preset) => {
                            const active = activeQuickPeriod === preset.id;
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() =>
                                        navigateWithParams({
                                            ...preset.params,
                                            page: '1',
                                        })
                                    }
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

                {/* Fila 2: Búsqueda + Filtros por Mes, Año y Día */}
                <div className="flex flex-col lg:flex-row gap-3">
                    <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0">
                        <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                        <Input
                            type="text"
                            value={searchInput}
                            onChange={(e) => handleSearchChange(e.target.value)}
                            placeholder="Buscar por N° de recibo, cliente, DNI, RUC o cajero..."
                            aria-label="Buscar recibo"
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

                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
                        {/* Filtro por Mes */}
                        <select
                            aria-label="Filtrar por mes"
                            value={parsedMesMonth}
                            onChange={(e) => handleMonthChange(e.target.value)}
                            className="h-10 rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                        >
                            <option value="">Todos los meses</option>
                            {MONTH_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>
                                    {m.label}
                                </option>
                            ))}
                        </select>

                        {/* Selector de Año */}
                        <select
                            aria-label="Filtrar por año"
                            value={String(selectedYear)}
                            onChange={(e) => handleYearChange(e.target.value)}
                            className="h-10 rounded-md border border-border/80 bg-background px-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                        >
                            {yearOptions.map((yr) => (
                                <option key={yr} value={String(yr)}>
                                    {yr}
                                </option>
                            ))}
                        </select>

                        {/* Filtro por Día exacto */}
                        <div className="relative col-span-2 sm:col-span-1">
                            <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                            <input
                                type="date"
                                aria-label="Filtrar por día exacto"
                                value={filters.dia}
                                onChange={(e) => handleDayChange(e.target.value)}
                                className="h-10 w-full sm:w-44 rounded-md border border-border/80 bg-background pl-9 pr-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                            />
                        </div>
                    </div>
                </div>

                {/* Fila 3: Filtros complementarios (Método de pago, Estado, Sucursal, Orden) */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <select
                            aria-label="Filtrar por método de pago"
                            value={filters.metodoPagoId}
                            onChange={(e) =>
                                navigateWithParams({
                                    metodoPagoId:
                                        e.target.value === 'all' ? null : e.target.value,
                                    page: '1',
                                })
                            }
                            className="h-9 rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                        >
                            <option value="all">Todos los métodos de pago</option>
                            {metodosPago.map((mp) => (
                                <option key={mp.id} value={mp.id}>
                                    {mp.nombre}
                                </option>
                            ))}
                        </select>

                        <select
                            aria-label="Filtrar por estado del recibo"
                            value={filters.estado}
                            onChange={(e) =>
                                navigateWithParams({
                                    estado:
                                        e.target.value === 'all' ? null : e.target.value,
                                    page: '1',
                                })
                            }
                            className="h-9 rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                        >
                            <option value="all">Todos los estados</option>
                            <option value="pagado">Emitidos / Pagados</option>
                            <option value="pendiente">Con saldo pendiente</option>
                            <option value="anulado">Anulados</option>
                        </select>

                        {isAdmin && sucursales.length > 0 ? (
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
                        ) : !isAdmin && sucursales[0] ? (
                            <div className="inline-flex h-9 items-center gap-1.5 rounded-md bg-muted/50 px-3 text-[13px] text-muted-foreground">
                                <Store className="size-3.5" />
                                <span>Sucursal: {sucursales[0].nombre}</span>
                            </div>
                        ) : null}
                    </div>

                    <select
                        aria-label="Ordenar recibos"
                        value={filters.sortBy}
                        onChange={(e) =>
                            navigateWithParams({
                                sortBy: e.target.value as ReciboOrdenFiltro,
                                page: '1',
                            })
                        }
                        className="h-9 rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                    >
                        <option value="recientes">Más recientes primero</option>
                        <option value="antiguos">Más antiguos primero</option>
                        <option value="mayor_monto">Mayor importe</option>
                        <option value="menor_monto">Menor importe</option>
                    </select>
                </div>

                {/* Chips removibles de filtros activos */}
                {activeChips.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {activeChips.map((chip) => (
                            <button
                                key={chip.key}
                                type="button"
                                onClick={chip.onRemove}
                                className="inline-flex items-center gap-1.5 rounded-md bg-muted/70 hover:bg-muted px-2.5 py-1 text-[13px] text-foreground transition-[background-color] duration-150 cursor-pointer"
                            >
                                <span>{chip.label}</span>
                                <X className="size-3.5 text-muted-foreground" />
                            </button>
                        ))}
                    </div>
                )}
            </section>

            {/* Vista móvil y tablet (< lg) */}
            <div
                className={`lg:hidden space-y-3 transition-opacity duration-150 ${
                    isPending ? 'opacity-60 pointer-events-none' : 'opacity-100'
                }`}
            >
                {recibos.length > 0 ? (
                    recibos.map((r) => (
                        <div
                            key={r.ventaId}
                            onClick={() => openDetalle(r)}
                            className="rounded-xl bg-muted/40 p-4 space-y-3 cursor-pointer hover:bg-muted/60 transition-[background-color] duration-150"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 space-y-0.5">
                                    <div className="text-sm font-semibold text-foreground tabular-nums truncate">
                                        {r.numeroRecibo}
                                    </div>
                                    <div className="text-[13px] text-muted-foreground tabular-nums">
                                        {r.tipoReciboNombre} · {r.fechaFormateada},{' '}
                                        {r.horaFormateada}
                                    </div>
                                </div>
                                <div className="shrink-0">{renderEstadoBadge(r)}</div>
                            </div>

                            <div className="grid grid-cols-2 gap-3 text-[13px]">
                                <div className="min-w-0">
                                    <div className="text-muted-foreground">Cliente</div>
                                    <div className="font-medium text-foreground truncate">
                                        {r.clienteNombre}
                                    </div>
                                </div>
                                <div className="text-right">
                                    <div className="text-muted-foreground">Total</div>
                                    <div className="font-semibold text-foreground tabular-nums">
                                        {formatSoles(r.total)}
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-[13px] text-muted-foreground truncate">
                                    {r.metodoPagoNombre} · {r.sucursalNombre}
                                </span>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        openDetalle(r);
                                    }}
                                    className="h-8 px-3 text-[13px] font-medium gap-1.5 cursor-pointer"
                                >
                                    <Eye className="size-3.5" />
                                    <span>Ver recibo</span>
                                </Button>
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="rounded-xl bg-muted/40 p-8 text-center space-y-2.5">
                        <Receipt className="size-8 mx-auto text-muted-foreground/60" />
                        <p className="text-[15px] font-medium text-foreground">
                            No hay recibos para mostrar
                        </p>
                        <p className="text-sm text-muted-foreground">
                            {isFiltered
                                ? 'Ningún recibo coincide con los filtros de fecha o tipo seleccionados.'
                                : 'Cuando se registren ventas en el punto de venta sus recibos aparecerán aquí.'}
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

            {/* Vista escritorio (>= lg) */}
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
                            isPending ? 'opacity-55 pointer-events-none' : 'opacity-100'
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
                                            No hay recibos para mostrar
                                        </p>
                                        <p className="text-sm text-muted-foreground">
                                            {isFiltered
                                                ? 'Ningún recibo coincide con el periodo, tipo o búsqueda seleccionados.'
                                                : 'Aún no existen ventas registradas para listar recibos en esta vista.'}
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

            {/* Pie de paginación en servidor (20 en 20) */}
            {totalCount > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                        Mostrando {rangeStart}–{rangeEnd} de {totalCount}{' '}
                        {totalCount === 1 ? 'recibo' : 'recibos'} · Página {currentPage} de{' '}
                        {totalPages} ({pageSize} por página)
                    </p>

                    {totalPages > 1 && (
                        <Pagination className="w-auto mx-0">
                            <PaginationContent>
                                <PaginationItem>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={currentPage <= 1 || isPending}
                                        onClick={() =>
                                            navigateWithParams({
                                                page: String(currentPage - 1),
                                            })
                                        }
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
                                                disabled={isPending}
                                                onClick={() =>
                                                    navigateWithParams({ page: '1' })
                                                }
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
                                    const isActive = pageNumber === currentPage;
                                    return (
                                        <PaginationItem key={pageNumber}>
                                            <Button
                                                type="button"
                                                variant={isActive ? 'default' : 'ghost'}
                                                size="sm"
                                                disabled={isPending}
                                                onClick={() =>
                                                    navigateWithParams({
                                                        page: String(pageNumber),
                                                    })
                                                }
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
                                                disabled={isPending}
                                                onClick={() =>
                                                    navigateWithParams({
                                                        page: String(totalPages),
                                                    })
                                                }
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
                                        disabled={currentPage >= totalPages || isPending}
                                        onClick={() =>
                                            navigateWithParams({
                                                page: String(currentPage + 1),
                                            })
                                        }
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

            <SheetReciboDetalle
                recibo={selectedRecibo}
                open={isDetailOpen}
                onOpenChange={setIsDetailOpen}
            />
        </div>
    );
}
