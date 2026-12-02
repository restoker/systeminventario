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
    Eye,
    Loader2,
    Plus,
    RotateCcw,
    Search,
    Store,
    Wallet,
    X,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
    OtroIngresoEstado,
    OtroIngresoEstadoCounts,
    OtroIngresoEstadoFiltro,
    OtroIngresoMetodoPagoOption,
    OtroIngresoOrdenFiltro,
    OtroIngresoRow,
    OtroIngresoSucursalOption,
    OtrosIngresosFilters,
    OtrosIngresosMetrics,
} from '@/interfaces/otros-ingresos';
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
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import ModalNuevoOtroIngreso from './ModalNuevoOtroIngreso';

interface TablaOtrosIngresosProps {
    ingresos: OtroIngresoRow[];
    totalCount: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
    metrics: OtrosIngresosMetrics;
    estadoCounts: OtroIngresoEstadoCounts;
    metodosPago: OtroIngresoMetodoPagoOption[];
    sucursales: OtroIngresoSucursalOption[];
    availableYears: number[];
    isAdmin: boolean;
    filters: OtrosIngresosFilters;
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

function toTwoDigit(num: number): string {
    return num < 10 ? `0${num}` : String(num);
}

const MONTH_OPTIONS = MONTH_NAMES.map((label, index) => ({
    value: toTwoDigit(index + 1),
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
    year: number;
    month: string;
    day: string;
    isoDay: string;
    isoMonth: string;
} {
    const parts = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'America/Lima',
    }).formatToParts(new Date());

    const year = Number(parts.find((p) => p.type === 'year')?.value || new Date().getFullYear());
    const month = parts.find((p) => p.type === 'month')?.value || toTwoDigit(1);
    const day = parts.find((p) => p.type === 'day')?.value || toTwoDigit(1);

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
    return `${year}-${toTwoDigit(monthNum - 1)}`;
}

function formatMonthLabel(mesIso: string): string {
    const match = mesIso.match(/^(\d{4})-(\d{2})$/);
    if (!match) return mesIso;
    const item = MONTH_OPTIONS.find((m) => m.value === match[2]);
    return item ? `${item.label} ${match[1]}` : mesIso;
}

function formatDayLabel(diaIso: string): string {
    const match = diaIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return diaIso;
    const item = MONTH_OPTIONS.find((m) => m.value === match[2]);
    const shortMonth = item ? item.label.slice(0, 3).toLowerCase() : match[2];
    return `${Number(match[3])} ${shortMonth} ${match[1]}`;
}

function renderEstadoBadge(estado: OtroIngresoEstado) {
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

export default function TablaOtrosIngresos({
    ingresos,
    totalCount,
    currentPage,
    totalPages,
    pageSize,
    metrics,
    estadoCounts,
    metodosPago,
    sucursales,
    availableYears,
    isAdmin,
    filters,
}: TablaOtrosIngresosProps) {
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

    const parsedMesMonth = filters.mes ? filters.mes.slice(5, 7) : '';
    const [manualYear, setManualYear] = useState<number>(todayInfo.year);
    const selectedYear = filters.mes
        ? Number(filters.mes.slice(0, 4)) || todayInfo.year
        : manualYear;

    const [selectedIngreso, setSelectedIngreso] = useState<OtroIngresoRow | null>(null);
    const [isDetailOpen, setIsDetailOpen] = useState(false);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [copiedId, setCopiedId] = useState<string | null>(null);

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
            router.push(
                qs ? `/dashboard/otros-ingresos?${qs}` : '/dashboard/otros-ingresos',
                { scroll: false }
            );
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
            router.push('/dashboard/otros-ingresos', { scroll: false });
        });
    };

    const openDetalle = (row: OtroIngresoRow) => {
        setSelectedIngreso(row);
        setIsDetailOpen(true);
    };

    const handleIngresoCreated = () => {
        if (currentPage !== 1) {
            navigateWithParams({ page: '1' });
        }
        startTransition(() => {
            router.refresh();
        });
    };

    const handleCopyId = (id: string) => {
        navigator.clipboard.writeText(id);
        setCopiedId(id);
        toast.success('Identificador copiado');
        setTimeout(() => setCopiedId(null), 1800);
    };

    const yearOptions = useMemo(() => {
        const set = new Set<number>(availableYears);
        set.add(selectedYear);
        set.add(todayInfo.year);
        return Array.from(set).sort((a, b) => b - a);
    }, [availableYears, selectedYear, todayInfo.year]);

    const activeQuickPeriod = useMemo(() => {
        if (filters.dia === todayInfo.isoDay) return 'hoy';
        if (!filters.dia && filters.mes === todayInfo.isoMonth) return 'este_mes';
        if (!filters.dia && filters.mes === previousMonthIso) return 'mes_pasado';
        if (!filters.dia && !filters.mes) return 'all';
        return 'custom';
    }, [filters.dia, filters.mes, todayInfo.isoDay, todayInfo.isoMonth, previousMonthIso]);

    const isFiltered = Boolean(
        filters.search ||
            filters.estado !== 'all' ||
            filters.tipoPagoId !== 'all' ||
            (isAdmin && filters.sucursalId !== 'all') ||
            filters.mes ||
            filters.dia
    );

    const activeChips = useMemo(() => {
        const chips: Array<{
            key: 'search' | 'dia' | 'mes' | 'tipoPagoId' | 'sucursalId' | 'estado';
            label: string;
        }> = [];

        if (filters.search) {
            chips.push({
                key: 'search',
                label: `Búsqueda: “${filters.search}”`,
            });
        }
        if (filters.dia) {
            chips.push({
                key: 'dia',
                label: `Día: ${formatDayLabel(filters.dia)}`,
            });
        } else if (filters.mes) {
            chips.push({
                key: 'mes',
                label: `Periodo: ${formatMonthLabel(filters.mes)}`,
            });
        }
        if (filters.tipoPagoId !== 'all') {
            const mp = metodosPago.find((m) => m.id === filters.tipoPagoId);
            if (mp) {
                chips.push({
                    key: 'tipoPagoId',
                    label: `Pago: ${mp.nombre}`,
                });
            }
        }
        if (isAdmin && filters.sucursalId !== 'all') {
            const suc = sucursales.find((s) => s.id === filters.sucursalId);
            if (suc) {
                chips.push({
                    key: 'sucursalId',
                    label: `Sucursal: ${suc.nombre}`,
                });
            }
        }
        if (filters.estado !== 'all') {
            chips.push({
                key: 'estado',
                label: `Estado: ${filters.estado === 'activo' ? 'Activos' : 'Anulados'}`,
            });
        }

        return chips;
    }, [filters, isAdmin, metodosPago, sucursales]);

    const handleRemoveChip = (
        key: 'search' | 'dia' | 'mes' | 'tipoPagoId' | 'sucursalId' | 'estado'
    ) => {
        if (key === 'search') {
            handleClearSearch();
            return;
        }
        navigateWithParams({ [key]: null, page: '1' });
    };

    const scopeSubtitle = useMemo(() => {
        const parts: string[] = [];
        if (filters.dia) {
            parts.push(`Movimientos del ${formatDayLabel(filters.dia)}`);
        } else if (filters.mes) {
            parts.push(`Movimientos de ${formatMonthLabel(filters.mes)}`);
        } else {
            parts.push('Ingresos registrados fuera del flujo regular de ventas');
        }

        if (!isAdmin && sucursales[0]) {
            parts.push(sucursales[0].nombre);
        } else if (isAdmin && filters.sucursalId !== 'all') {
            const suc = sucursales.find((s) => s.id === filters.sucursalId);
            if (suc) parts.push(suc.nombre);
        }

        return parts.join(' · ');
    }, [filters.dia, filters.mes, filters.sucursalId, isAdmin, sucursales]);

    const estadoTabs: Array<{ id: OtroIngresoEstadoFiltro; label: string; count: number }> = [
        { id: 'all', label: 'Todos', count: estadoCounts.all },
        { id: 'activo', label: 'Activos', count: estadoCounts.activo },
        { id: 'anulado', label: 'Anulados', count: estadoCounts.anulado },
    ];

    const columns: ColumnDef<typeof features, OtroIngresoRow>[] = useMemo(
        () => [
            {
                accessorKey: 'fechaIso',
                header: 'Fecha',
                cell: ({ row }) => {
                    const item = row.original;
                    return (
                        <div className="py-1 whitespace-nowrap">
                            <div className="text-sm font-medium text-foreground tabular-nums">
                                {item.fechaFormateada}
                            </div>
                            <div className="text-[13px] text-muted-foreground tabular-nums">
                                {item.horaFormateada}
                            </div>
                        </div>
                    );
                },
            },
            {
                accessorKey: 'descripcion',
                header: 'Descripción',
                cell: ({ row }) => {
                    const item = row.original;
                    const extras: string[] = [];
                    if (item.comprobanteNumero) {
                        extras.push(`Comprobante ${item.comprobanteNumero}`);
                    }
                    if (item.isfromAdelanto) {
                        extras.push('Adelanto');
                    }

                    return (
                        <div className="py-1 max-w-md whitespace-normal">
                            <div className="text-sm font-medium text-foreground line-clamp-2 leading-snug">
                                {item.descripcion}
                            </div>
                            {extras.length > 0 && (
                                <div className="text-[13px] text-muted-foreground mt-0.5 tabular-nums">
                                    {extras.join(' · ')}
                                </div>
                            )}
                        </div>
                    );
                },
            },
            {
                accessorKey: 'tipoPagoNombre',
                header: 'Método de pago',
                cell: ({ row }) => (
                    <div className="py-1 text-sm text-foreground whitespace-nowrap">
                        {row.original.tipoPagoNombre}
                    </div>
                ),
            },
            {
                id: 'sucursalCaja',
                header: 'Sucursal y caja',
                cell: ({ row }) => {
                    const item = row.original;
                    return (
                        <div className="py-1 whitespace-nowrap">
                            <div className="text-sm text-foreground">{item.sucursalNombre}</div>
                            <div className="text-[13px] text-muted-foreground tabular-nums">
                                Caja {item.cajaCodigoCorto}
                            </div>
                        </div>
                    );
                },
            },
            {
                accessorKey: 'registradoPorNombre',
                header: 'Registrado por',
                cell: ({ row }) => (
                    <div className="py-1 text-sm text-muted-foreground whitespace-nowrap max-w-40 truncate">
                        {row.original.registradoPorNombre}
                    </div>
                ),
            },
            {
                accessorKey: 'estado',
                header: 'Estado',
                cell: ({ row }) => (
                    <div className="py-1">{renderEstadoBadge(row.original.estado)}</div>
                ),
            },
            {
                accessorKey: 'monto',
                header: () => <div className="text-right">Monto</div>,
                cell: ({ row }) => {
                    const item = row.original;
                    return (
                        <div className="text-right py-1 whitespace-nowrap">
                            <span
                                className={`text-sm font-semibold tabular-nums ${
                                    item.estado === 'anulado'
                                        ? 'text-muted-foreground line-through'
                                        : 'text-foreground'
                                }`}
                            >
                                {formatSoles(item.monto)}
                            </span>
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
                            aria-label={`Ver detalle del ingreso ${row.original.codigoCorto}`}
                            className="h-8 px-2.5 text-[13px] font-medium text-muted-foreground hover:text-foreground gap-1.5 cursor-pointer"
                        >
                            <Eye className="size-3.5" />
                            <span>Ver</span>
                        </Button>
                    </div>
                ),
            },
        ],
        []
    );

    const table = useTable(
        {
            features,
            data: ingresos,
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
    const activePercent =
        metrics.totalRegistros > 0
            ? Math.round((metrics.registrosActivos / metrics.totalRegistros) * 100)
            : 0;

    return (
        <div className="flex flex-col gap-6 w-full">
            {/* Encabezado limpio, sin etiquetas decorativas previas */}
            <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                            Otros ingresos
                        </h1>
                        {isPending && (
                            <Loader2
                                className="size-4 text-primary animate-spin shrink-0"
                                aria-label="Cargando página de otros ingresos"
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
                            <span>Limpiar filtros</span>
                        </Button>
                    )}

                    <Button
                        type="button"
                        variant="default"
                        size="sm"
                        onClick={() => setIsCreateModalOpen(true)}
                        className="h-9 px-3.5 text-sm font-medium gap-1.5 cursor-pointer"
                    >
                        <Plus className="size-4" />
                        <span>Registrar otro ingreso</span>
                    </Button>
                </div>
            </header>

            {/* Banda resumen asimétrica con separación tonal (sin tarjetas repetidas ni sombras) */}
            <section
                aria-label="Resumen de otros ingresos"
                className="rounded-xl bg-muted/45 p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
                <div className="lg:col-span-5 space-y-1">
                    <div className="text-[13px] font-medium text-muted-foreground">
                        Total activo acumulado
                    </div>
                    <div className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                        {formatSoles(metrics.montoTotalActivo)}
                    </div>
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                        {metrics.totalRegistros}{' '}
                        {metrics.totalRegistros === 1
                            ? 'registro encontrado'
                            : 'registros encontrados'}
                        {metrics.registrosAnulados > 0
                            ? ` · ${metrics.registrosAnulados} ${
                                  metrics.registrosAnulados === 1 ? 'anulado' : 'anulados'
                              }`
                            : ''}
                    </p>
                </div>

                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-5 sm:gap-6">
                    <div className="space-y-0.5">
                        <div className="text-[13px] text-muted-foreground">Registros activos</div>
                        <div className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {metrics.registrosActivos}
                        </div>
                        <div className="text-[13px] text-muted-foreground tabular-nums">
                            {metrics.totalRegistros > 0
                                ? `${activePercent}% del listado`
                                : 'Sin movimientos'}
                        </div>
                    </div>

                    <div className="space-y-0.5">
                        <div className="text-[13px] text-muted-foreground">Ingreso promedio</div>
                        <div className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {formatSoles(metrics.promedioActivo)}
                        </div>
                        <div className="text-[13px] text-muted-foreground">
                            Por registro activo
                        </div>
                    </div>

                    <div className="space-y-0.5 col-span-2 sm:col-span-1">
                        <div className="text-[13px] text-muted-foreground">Anulados</div>
                        <div
                            className={
                                metrics.registrosAnulados > 0
                                    ? 'text-xl sm:text-2xl font-semibold text-destructive tabular-nums'
                                    : 'text-xl sm:text-2xl font-semibold text-foreground tabular-nums'
                            }
                        >
                            {metrics.registrosAnulados}
                        </div>
                        <div className="text-[13px] text-muted-foreground tabular-nums">
                            {metrics.montoAnulado > 0
                                ? `${formatSoles(metrics.montoAnulado)} excluido`
                                : 'Sin anulaciones'}
                        </div>
                    </div>
                </div>
            </section>

            {/* Controles de filtrado */}
            <section aria-label="Filtros de otros ingresos" className="space-y-3.5">
                {/* Fila 1: Pestañas de estado + atajos de periodo */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div
                        role="tablist"
                        aria-label="Estado de otros ingresos"
                        className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted/55 p-1"
                    >
                        {estadoTabs.map((tab) => {
                            const active = filters.estado === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() =>
                                        navigateWithParams({
                                            estado: tab.id === 'all' ? null : tab.id,
                                            page: '1',
                                        })
                                    }
                                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer ${
                                        active
                                            ? 'bg-background text-foreground font-medium'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    <span>{tab.label}</span>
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
                            placeholder="Buscar por descripción, usuario, método de pago o comprobante..."
                            aria-label="Buscar otros ingresos"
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

                {/* Fila 3: Método de pago, Sucursal y Orden */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <select
                            aria-label="Filtrar por método de pago"
                            value={filters.tipoPagoId}
                            onChange={(e) =>
                                navigateWithParams({
                                    tipoPagoId:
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
                        aria-label="Ordenar otros ingresos"
                        value={filters.sortBy}
                        onChange={(e) =>
                            navigateWithParams({
                                sortBy: e.target.value as OtroIngresoOrdenFiltro,
                                page: '1',
                            })
                        }
                        className="h-9 rounded-md border border-border/80 bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                    >
                        <option value="recientes">Más recientes primero</option>
                        <option value="antiguos">Más antiguos primero</option>
                        <option value="mayor_monto">Mayor monto</option>
                        <option value="menor_monto">Menor monto</option>
                    </select>
                </div>

                {/* Chips removibles de filtros activos */}
                {activeChips.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {activeChips.map((chip) => (
                            <button
                                key={chip.key}
                                type="button"
                                onClick={() => handleRemoveChip(chip.key)}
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
                {ingresos.length > 0 ? (
                    ingresos.map((item) => (
                        <div
                            key={item.id}
                            onClick={() => openDetalle(item)}
                            className="rounded-xl bg-muted/40 p-4 space-y-3 cursor-pointer hover:bg-muted/60 transition-[background-color] duration-150"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 space-y-1">
                                    <p className="text-sm font-medium text-foreground line-clamp-2 leading-snug">
                                        {item.descripcion}
                                    </p>
                                    <div className="text-[13px] text-muted-foreground tabular-nums">
                                        {item.fechaFormateada}, {item.horaFormateada}
                                    </div>
                                </div>
                                <div className="shrink-0">{renderEstadoBadge(item.estado)}</div>
                            </div>

                            <div className="grid grid-cols-2 gap-3 text-[13px]">
                                <div className="min-w-0">
                                    <div className="text-muted-foreground">Registrado por</div>
                                    <div className="font-medium text-foreground truncate">
                                        {item.registradoPorNombre}
                                    </div>
                                </div>
                                <div className="text-right">
                                    <div className="text-muted-foreground">Monto</div>
                                    <div
                                        className={`font-semibold tabular-nums ${
                                            item.estado === 'anulado'
                                                ? 'text-muted-foreground line-through'
                                                : 'text-foreground'
                                        }`}
                                    >
                                        {formatSoles(item.monto)}
                                    </div>
                                </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-[13px] text-muted-foreground truncate">
                                    {item.tipoPagoNombre} · {item.sucursalNombre}
                                </span>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        openDetalle(item);
                                    }}
                                    className="h-8 px-3 text-[13px] font-medium gap-1.5 cursor-pointer"
                                >
                                    <Eye className="size-3.5" />
                                    <span>Ver detalle</span>
                                </Button>
                            </div>
                        </div>
                    ))
                ) : (
                    <div className="rounded-xl bg-muted/40 p-8 text-center space-y-2.5">
                        <Wallet className="size-8 mx-auto text-muted-foreground/60" />
                        <p className="text-[15px] font-medium text-foreground">
                            No hay otros ingresos para mostrar
                        </p>
                        <p className="text-sm text-muted-foreground">
                            {isFiltered
                                ? 'Ningún registro coincide con los filtros seleccionados.'
                                : 'Cuando se registren ingresos clasificados como otros aparecerán aquí.'}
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
                                variant="default"
                                size="sm"
                                onClick={() => setIsCreateModalOpen(true)}
                                className="h-9 px-3.5 text-sm font-medium gap-1.5 cursor-pointer"
                            >
                                <Plus className="size-4" />
                                <span>Registrar otro ingreso</span>
                            </Button>
                        )}
                    </div>
                )}
            </div>

            {/* Vista escritorio (>= lg): tabla limpia con líneas funcionales */}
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
                                        <Wallet className="size-8 mx-auto text-muted-foreground/60" />
                                        <p className="text-[15px] font-medium text-foreground">
                                            No hay otros ingresos para mostrar
                                        </p>
                                        <p className="text-sm text-muted-foreground">
                                            {isFiltered
                                                ? 'Ningún ingreso coincide con el periodo, método de pago o búsqueda seleccionados.'
                                                : 'Aún no existen ingresos registrados bajo la categoría de otros ingresos.'}
                                        </p>
                                        {isFiltered ? (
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
                                        ) : (
                                            <div className="pt-1">
                                                <Button
                                                    type="button"
                                                    variant="default"
                                                    size="sm"
                                                    onClick={() => setIsCreateModalOpen(true)}
                                                    className="h-9 px-3.5 text-sm font-medium gap-1.5 cursor-pointer"
                                                >
                                                    <Plus className="size-4" />
                                                    <span>Registrar otro ingreso</span>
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

            {/* Paginación en servidor estricta de 15 en 15 */}
            {totalCount > 0 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                    <p className="text-[13px] text-muted-foreground tabular-nums">
                        Mostrando {rangeStart}–{rangeEnd} de {totalCount}{' '}
                        {totalCount === 1 ? 'registro' : 'registros'} · Página {currentPage} de{' '}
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
                                                onClick={() => navigateWithParams({ page: '1' })}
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

            {/* Panel lateral de detalle completo */}
            <Sheet open={isDetailOpen} onOpenChange={setIsDetailOpen}>
                <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto">
                    {selectedIngreso && (
                        <>
                            <SheetHeader className="p-6 pb-2 space-y-2">
                                <div className="flex items-center gap-2.5 pr-8">
                                    {renderEstadoBadge(selectedIngreso.estado)}
                                    <span className="text-[13px] text-muted-foreground tabular-nums">
                                        {selectedIngreso.codigoCorto}
                                    </span>
                                </div>
                                <SheetTitle className="text-2xl font-semibold tracking-tight tabular-nums">
                                    {formatSoles(selectedIngreso.monto)}
                                </SheetTitle>
                                <SheetDescription className="tabular-nums">
                                    Registrado el {selectedIngreso.fechaFormateada} a las{' '}
                                    {selectedIngreso.horaFormateada}
                                </SheetDescription>
                            </SheetHeader>

                            <div className="px-6 pb-6 space-y-5">
                                <div className="rounded-lg bg-muted/45 p-4 space-y-1">
                                    <div className="text-[13px] text-muted-foreground">
                                        Descripción
                                    </div>
                                    <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">
                                        {selectedIngreso.descripcion}
                                    </p>
                                </div>

                                <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
                                    <div className="space-y-0.5">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Método de pago
                                        </dt>
                                        <dd className="font-medium text-foreground">
                                            {selectedIngreso.tipoPagoNombre}
                                        </dd>
                                    </div>

                                    <div className="space-y-0.5">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Registrado por
                                        </dt>
                                        <dd className="font-medium text-foreground">
                                            {selectedIngreso.registradoPorNombre}
                                        </dd>
                                    </div>

                                    <div className="space-y-0.5">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Sucursal
                                        </dt>
                                        <dd className="font-medium text-foreground">
                                            {selectedIngreso.sucursalNombre}
                                        </dd>
                                    </div>

                                    <div className="space-y-0.5">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Caja asociada
                                        </dt>
                                        <dd className="font-medium text-foreground tabular-nums">
                                            {selectedIngreso.cajaCodigoCorto}
                                            {selectedIngreso.cajaEstado
                                                ? ` · ${
                                                      selectedIngreso.cajaEstado === 'abierto'
                                                          ? 'Abierta'
                                                          : 'Cerrada'
                                                  }`
                                                : ''}
                                        </dd>
                                    </div>

                                    {selectedIngreso.comprobanteNumero && (
                                        <div className="space-y-0.5 col-span-2">
                                            <dt className="text-[13px] text-muted-foreground">
                                                Comprobante vinculado
                                            </dt>
                                            <dd className="font-medium text-foreground tabular-nums">
                                                {selectedIngreso.comprobanteNumero}
                                                {selectedIngreso.comprobanteCliente
                                                    ? ` · ${selectedIngreso.comprobanteCliente}`
                                                    : ''}
                                            </dd>
                                        </div>
                                    )}

                                    {selectedIngreso.isfromAdelanto && (
                                        <div className="space-y-0.5 col-span-2">
                                            <dt className="text-[13px] text-muted-foreground">
                                                Origen
                                            </dt>
                                            <dd className="font-medium text-foreground">
                                                Corresponde a un adelanto
                                            </dd>
                                        </div>
                                    )}
                                </dl>

                                <div className="rounded-lg bg-muted/40 p-3.5 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="text-[13px] text-muted-foreground">
                                            Identificador del registro
                                        </div>
                                        <div className="text-[13px] text-foreground truncate tabular-nums">
                                            {selectedIngreso.id}
                                        </div>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => handleCopyId(selectedIngreso.id)}
                                        className="h-8 px-2.5 text-[13px] gap-1.5 shrink-0 cursor-pointer"
                                    >
                                        {copiedId === selectedIngreso.id ? (
                                            <>
                                                <Check className="size-3.5" />
                                                <span>Copiado</span>
                                            </>
                                        ) : (
                                            <>
                                                <Copy className="size-3.5" />
                                                <span>Copiar</span>
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </SheetContent>
            </Sheet>
            {/* Modal para registrar otro ingreso */}
            <ModalNuevoOtroIngreso
                open={isCreateModalOpen}
                onOpenChange={setIsCreateModalOpen}
                metodosPago={metodosPago}
                activeSucursalId={filters.sucursalId}
                onCreated={handleIngresoCreated}
            />
        </div>
    );
}
