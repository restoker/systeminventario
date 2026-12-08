'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAction } from 'next-safe-action/hooks';
import { toast } from 'sonner';
import {
    ArrowLeft,
    ArrowUpRight,
    Loader2,
    Lock,
    Receipt,
    RefreshCw,
} from 'lucide-react';

import type {
    CajaAbiertaData,
    CajaAbiertaResumen,
    Sucursal,
} from '@/interfaces';
import { cerrarCajaAction } from '@/server/actions/caja/cerrar-caja-action';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface CajaAbiertaViewProps {
    sucursal: Sucursal;
    sucursales?: Sucursal[];
    caja: CajaAbiertaData;
    resumen: CajaAbiertaResumen;
    canChangeSucursal?: boolean;
    isAdmin?: boolean;
}

type EgresoTabFiltro = 'all' | 'compras' | 'otros';

const solesFormatter = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function formatSoles(value: number): string {
    return `S/ ${solesFormatter.format(value)}`;
}

export default function CajaAbiertaView({
    sucursal,
    sucursales = [],
    caja,
    resumen,
    canChangeSucursal = true,
    isAdmin = false,
}: CajaAbiertaViewProps) {
    const router = useRouter();
    const [egresoTab, setEgresoTab] = useState<EgresoTabFiltro>('all');
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [isCloseDialogOpen, setIsCloseDialogOpen] = useState(false);
    const [montoCierreInput, setMontoCierreInput] = useState<string>(
        resumen.saldoNetoCaja.toFixed(2)
    );
    const [montoCierreError, setMontoCierreError] = useState<string | null>(null);

    const { execute: executeCerrarCaja, status: closeStatus } = useAction(cerrarCajaAction, {
        onSuccess: ({ data }) => {
            if (data?.ok) {
                toast.success(data.msg || 'Caja cerrada exitosamente.');
                setIsCloseDialogOpen(false);
                router.refresh();
            } else if (data?.msg) {
                toast.error(data.msg);
            }
        },
        onError: () => {
            toast.error('Ocurrió un error al intentar cerrar la caja.');
        },
    });

    const isClosing = closeStatus === 'executing';

    const handleOpenCloseDialog = () => {
        setMontoCierreInput(resumen.saldoNetoCaja.toFixed(2));
        setMontoCierreError(null);
        setIsCloseDialogOpen(true);
    };

    const parsedMontoCierre = Number(montoCierreInput);
    const diferenciaCierre =
        Number.isFinite(parsedMontoCierre) && montoCierreInput.trim() !== ''
            ? Number((parsedMontoCierre - resumen.saldoNetoCaja).toFixed(2))
            : null;

    const handleConfirmCerrarCaja = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = montoCierreInput.trim();
        const numeric = Number(trimmed);
        if (trimmed === '' || !Number.isFinite(numeric)) {
            setMontoCierreError('Ingresa un monto de cierre válido.');
            return;
        }
        setMontoCierreError(null);
        executeCerrarCaja({
            cajaId: caja.id,
            montoCierre: numeric,
        });
    };

    const metodosActivosCount = useMemo(
        () => resumen.metodosPagoVentas.filter((m) => m.cantidad > 0).length,
        [resumen.metodosPagoVentas]
    );

    const egresosFiltrados = useMemo(() => {
        if (egresoTab === 'compras') {
            return resumen.egresos.filter((e) => e.esCompra);
        }
        if (egresoTab === 'otros') {
            return resumen.egresos.filter((e) => !e.esCompra);
        }
        return resumen.egresos;
    }, [egresoTab, resumen.egresos]);

    const handleRefresh = () => {
        setIsRefreshing(true);
        router.refresh();
        setTimeout(() => setIsRefreshing(false), 600);
    };

    return (
        <div className="flex flex-col gap-7 w-full">
            {/* Encabezado limpio y directo */}
            <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                    {canChangeSucursal && (
                        <Link
                            href="/dashboard/caja"
                            aria-label="Volver a selección de sucursales"
                            className="mt-1 inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        >
                            <ArrowLeft className="size-4" />
                        </Link>
                    )}

                    <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2.5 flex-wrap">
                            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground">
                                Caja abierta
                            </h1>
                            <span className="inline-flex items-center rounded-md bg-emerald-500/12 px-2.5 py-0.5 text-[13px] font-medium text-emerald-800 dark:text-emerald-300">
                                Activa
                            </span>
                        </div>
                        <p className="text-[15px] text-muted-foreground leading-relaxed tabular-nums">
                            {sucursal.nombre} ({sucursal.codigo}) · Apertura{' '}
                            {caja.fechaAperturaFormateada}, {caja.horaAperturaFormateada} ·{' '}
                            {caja.usuarioNombre}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                    {canChangeSucursal && sucursales.length > 1 && (
                        <select
                            aria-label="Cambiar sucursal"
                            value={sucursal.id}
                            onChange={(e) => {
                                router.push(`/dashboard/caja?sucursalId=${e.target.value}`);
                            }}
                            className="h-9 rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
                        >
                            {sucursales.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.nombre} ({s.codigo})
                                </option>
                            ))}
                        </select>
                    )}

                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleRefresh}
                        disabled={isRefreshing}
                        className="h-9 px-3 text-sm gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                        <RefreshCw
                            className={`size-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                        />
                        <span>Actualizar</span>
                    </Button>

                    <Link
                        href="/dashboard/pos"
                        className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                        <Receipt className="size-4" />
                        <span>Punto de venta</span>
                    </Link>

                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleOpenCloseDialog}
                        disabled={isClosing}
                        className="h-9 px-3.5 text-sm font-medium gap-1.5 bg-destructive/10 text-destructive hover:bg-destructive/18 hover:text-destructive cursor-pointer"
                    >
                        <Lock className="size-3.5" />
                        <span>Cerrar caja</span>
                    </Button>
                </div>
            </header>

            {/* Banda principal asimétrica: Arqueo de caja y 4 totales contables */}
            <section
                aria-label="Resumen contable de la caja"
                className="rounded-xl bg-muted/45 p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
            >
                <div className="lg:col-span-5 space-y-1.5">
                    <div className="text-[13px] font-medium text-muted-foreground">
                        Saldo neto en caja
                    </div>
                    <div className="text-3xl sm:text-4xl font-semibold tracking-tight text-foreground tabular-nums">
                        {formatSoles(resumen.saldoNetoCaja)}
                    </div>
                    <p className="text-[13px] text-muted-foreground leading-relaxed tabular-nums">
                        {resumen.efectivoEstimado !== null
                            ? `Efectivo estimado en gaveta: ${formatSoles(resumen.efectivoEstimado)}`
                            : 'Apertura más ingresos menos egresos registrados'}
                        {sucursal.direccion ? ` · ${sucursal.direccion}` : ''}
                    </p>
                </div>

                <dl className="lg:col-span-7 grid grid-cols-2 gap-x-6 gap-y-5">
                    <div className="space-y-0.5">
                        <dt className="text-[13px] text-muted-foreground">
                            Monto de apertura
                        </dt>
                        <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {formatSoles(resumen.montoApertura)}
                        </dd>
                        <dd className="text-[13px] text-muted-foreground">
                            Fondo inicial del turno
                        </dd>
                    </div>

                    <div className="space-y-0.5">
                        <dt className="text-[13px] text-muted-foreground">
                            Ingresos por ventas
                        </dt>
                        <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {formatSoles(resumen.ingresosVentasTotal)}
                        </dd>
                        <dd className="text-[13px] text-muted-foreground tabular-nums">
                            {resumen.ingresosVentasCount > 0
                                ? `${resumen.ingresosVentasCount} ${
                                      resumen.ingresosVentasCount === 1 ? 'cobro' : 'cobros'
                                  } en ${metodosActivosCount} ${
                                      metodosActivosCount === 1 ? 'método' : 'métodos'
                                  }`
                                : 'Sin ventas registradas'}
                        </dd>
                    </div>

                    <div className="space-y-0.5">
                        <dt className="text-[13px] text-muted-foreground">
                            Otros ingresos
                        </dt>
                        <dd className="text-xl sm:text-2xl font-semibold text-foreground tabular-nums">
                            {formatSoles(resumen.otrosIngresosTotal)}
                        </dd>
                        <dd className="text-[13px] text-muted-foreground tabular-nums">
                            {resumen.otrosIngresosCount > 0
                                ? `${resumen.otrosIngresosCount} ${
                                      resumen.otrosIngresosCount === 1
                                          ? 'registro adicional'
                                          : 'registros adicionales'
                                  }`
                                : 'Sin ingresos adicionales'}
                        </dd>
                    </div>

                    <div className="space-y-0.5">
                        <dt className="text-[13px] text-muted-foreground">
                            Total egresos
                        </dt>
                        <dd
                            className={`text-xl sm:text-2xl font-semibold tabular-nums ${
                                resumen.egresosTotal > 0
                                    ? 'text-destructive'
                                    : 'text-foreground'
                            }`}
                        >
                            {resumen.egresosTotal > 0 ? '-' : ''}
                            {formatSoles(resumen.egresosTotal)}
                        </dd>
                        <dd className="text-[13px] text-muted-foreground tabular-nums">
                            Compras {formatSoles(resumen.egresosComprasTotal)} · Otros{' '}
                            {formatSoles(resumen.otrosEgresosTotal)}
                        </dd>
                    </div>
                </dl>
            </section>

            {/* Sección 1: Ingresos por ventas desglosados por método de pago */}
            <section
                aria-label="Ingresos por ventas por método de pago"
                className="space-y-4"
            >
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                    <div className="space-y-0.5">
                        <h2 className="text-lg font-semibold tracking-tight text-foreground">
                            Ingresos por ventas según método de pago
                        </h2>
                        <p className="text-sm text-muted-foreground">
                            Distribución de lo cobrado en ventas activas durante esta apertura.
                        </p>
                    </div>
                    <div className="text-sm font-semibold text-foreground tabular-nums shrink-0">
                        Total ventas: {formatSoles(resumen.ingresosVentasTotal)}
                    </div>
                </div>

                {resumen.metodosPagoVentas.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {resumen.metodosPagoVentas.map((metodo) => {
                            const hasMovements = metodo.cantidad > 0;
                            const barWidth =
                                resumen.ingresosVentasTotal > 0
                                    ? Math.min(100, Math.max(hasMovements ? 4 : 0, metodo.porcentaje))
                                    : 0;

                            return (
                                <div
                                    key={metodo.tipoPagoId}
                                    className={`rounded-xl p-4 space-y-3 ${
                                        hasMovements ? 'bg-muted/40' : 'bg-muted/22'
                                    }`}
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0 space-y-0.5">
                                            <div className="text-sm font-medium text-foreground truncate">
                                                {metodo.nombre}
                                            </div>
                                            <div className="text-[13px] text-muted-foreground tabular-nums">
                                                {hasMovements
                                                    ? `${metodo.cantidad} ${
                                                          metodo.cantidad === 1
                                                              ? 'operación'
                                                              : 'operaciones'
                                                      }`
                                                    : 'Sin movimientos'}
                                            </div>
                                        </div>

                                        <div className="text-right shrink-0">
                                            <div
                                                className={`text-base font-semibold tabular-nums ${
                                                    hasMovements
                                                        ? 'text-foreground'
                                                        : 'text-muted-foreground'
                                                }`}
                                            >
                                                {formatSoles(metodo.monto)}
                                            </div>
                                            <div className="text-[13px] text-muted-foreground tabular-nums">
                                                {metodo.porcentaje}%
                                            </div>
                                        </div>
                                    </div>

                                    <div
                                        className="h-1.5 w-full rounded-full bg-muted overflow-hidden"
                                        aria-hidden="true"
                                    >
                                        <div
                                            className="h-full rounded-full bg-foreground/80 transition-[width] duration-300"
                                            style={{ width: `${barWidth}%` }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="rounded-xl bg-muted/25 p-6 text-sm text-muted-foreground">
                        No hay métodos de pago activos configurados para mostrar el desglose.
                    </div>
                )}
            </section>

            {/* Sección 2 y 3: Otros ingresos y Egresos (Compras + Otros egresos) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Columna izquierda: Registro de otros ingresos */}
                <section
                    aria-label="Registro de otros ingresos"
                    className="lg:col-span-5 space-y-4"
                >
                    <div className="flex items-baseline justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                            <h2 className="text-lg font-semibold tracking-tight text-foreground">
                                Otros ingresos
                            </h2>
                            <p className="text-sm text-muted-foreground tabular-nums">
                                {resumen.otrosIngresosCount > 0
                                    ? `${resumen.otrosIngresosCount} ${
                                          resumen.otrosIngresosCount === 1
                                              ? 'registro'
                                              : 'registros'
                                      } · ${formatSoles(resumen.otrosIngresosTotal)}`
                                    : 'Ingresos distintos a ventas en esta caja'}
                            </p>
                        </div>

                        {isAdmin && (
                            <Link
                                href="/dashboard/otros-ingresos"
                                className="inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground transition-colors shrink-0"
                            >
                                <span>Ver historial</span>
                                <ArrowUpRight className="size-3.5" />
                            </Link>
                        )}
                    </div>

                    {resumen.otrosIngresos.length > 0 ? (
                        <div className="space-y-2">
                            {resumen.otrosIngresos.map((item) => (
                                <div
                                    key={item.id}
                                    className="rounded-xl bg-muted/35 px-4 py-3 flex items-start justify-between gap-4"
                                >
                                    <div className="min-w-0 space-y-1">
                                        <div className="text-sm font-medium text-foreground leading-snug wrap-break-word">
                                            {item.descripcion}
                                        </div>
                                        <div className="text-[13px] text-muted-foreground tabular-nums">
                                            {item.tipoPagoNombre} · {item.horaFormateada} ·{' '}
                                            {item.registradoPor}
                                        </div>
                                    </div>
                                    <div className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums whitespace-nowrap shrink-0">
                                        +{formatSoles(item.monto)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="rounded-xl bg-muted/25 p-6 space-y-1.5">
                            <p className="text-sm font-medium text-foreground">
                                Sin otros ingresos registrados
                            </p>
                            <p className="text-[13px] text-muted-foreground leading-relaxed">
                                Cuando se registren ingresos adicionales asociados a esta caja
                                aparecerán detallados en este apartado.
                            </p>
                        </div>
                    )}
                </section>

                {/* Columna derecha: Egresos de la caja (Compras y Otros egresos) */}
                <section
                    aria-label="Egresos registrados en caja"
                    className="lg:col-span-7 space-y-4"
                >
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                        <div className="space-y-0.5">
                            <h2 className="text-lg font-semibold tracking-tight text-foreground">
                                Egresos registrados
                            </h2>
                            <p className="text-sm text-muted-foreground tabular-nums">
                                Salidas de dinero por compras y otros conceptos de la caja.
                            </p>
                        </div>
                        <div
                            className={`text-sm font-semibold tabular-nums shrink-0 ${
                                resumen.egresosTotal > 0
                                    ? 'text-destructive'
                                    : 'text-foreground'
                            }`}
                        >
                            Total egresos: {resumen.egresosTotal > 0 ? '-' : ''}
                            {formatSoles(resumen.egresosTotal)}
                        </div>
                    </div>

                    {/* Subtotales: Compras vs Otros egresos */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-xl bg-muted/35 px-4 py-3.5 flex items-baseline justify-between gap-3">
                            <div className="space-y-0.5">
                                <div className="text-[13px] text-muted-foreground">
                                    Por compras
                                </div>
                                <div className="text-[13px] text-muted-foreground tabular-nums">
                                    {resumen.egresosComprasCount}{' '}
                                    {resumen.egresosComprasCount === 1
                                        ? 'egreso'
                                        : 'egresos'}
                                </div>
                            </div>
                            <div className="text-lg font-semibold text-foreground tabular-nums">
                                {formatSoles(resumen.egresosComprasTotal)}
                            </div>
                        </div>

                        <div className="rounded-xl bg-muted/35 px-4 py-3.5 flex items-baseline justify-between gap-3">
                            <div className="space-y-0.5">
                                <div className="text-[13px] text-muted-foreground">
                                    Otros egresos
                                </div>
                                <div className="text-[13px] text-muted-foreground tabular-nums">
                                    {resumen.otrosEgresosCount}{' '}
                                    {resumen.otrosEgresosCount === 1
                                        ? 'egreso'
                                        : 'egresos'}
                                </div>
                            </div>
                            <div className="text-lg font-semibold text-foreground tabular-nums">
                                {formatSoles(resumen.otrosEgresosTotal)}
                            </div>
                        </div>
                    </div>

                    {/* Filtro rápido entre Todos / Compras / Otros egresos */}
                    {resumen.egresos.length > 0 && (
                        <div
                            role="tablist"
                            aria-label="Filtrar egresos de la caja"
                            className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted/55 p-1"
                        >
                            {(
                                [
                                    {
                                        id: 'all',
                                        label: 'Todos',
                                        count: resumen.egresosCount,
                                    },
                                    {
                                        id: 'compras',
                                        label: 'Compras',
                                        count: resumen.egresosComprasCount,
                                    },
                                    {
                                        id: 'otros',
                                        label: 'Otros egresos',
                                        count: resumen.otrosEgresosCount,
                                    },
                                ] as const
                            ).map((tab) => {
                                const active = egresoTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setEgresoTab(tab.id)}
                                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] transition-[background-color,color] duration-150 cursor-pointer ${
                                            active
                                                ? 'bg-background text-foreground font-medium'
                                                : 'text-muted-foreground hover:text-foreground'
                                        }`}
                                    >
                                        <span>{tab.label}</span>
                                        <span className="tabular-nums opacity-75">
                                            {tab.count}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {/* Listado detallado de egresos */}
                    {egresosFiltrados.length > 0 ? (
                        <div className="space-y-2">
                            {egresosFiltrados.map((egreso) => (
                                <div
                                    key={egreso.id}
                                    className="rounded-xl bg-muted/35 px-4 py-3 flex items-start justify-between gap-4"
                                >
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span
                                                className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                                                    egreso.esCompra
                                                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                                        : 'bg-muted text-muted-foreground'
                                                }`}
                                            >
                                                {egreso.motivoLabel}
                                            </span>
                                            {egreso.comprobanteRef && (
                                                <span className="text-[13px] text-muted-foreground tabular-nums">
                                                    {egreso.comprobanteRef}
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-sm font-medium text-foreground leading-snug wrap-break-word">
                                            {egreso.descripcion}
                                        </div>
                                        <div className="text-[13px] text-muted-foreground tabular-nums">
                                            {egreso.fechaFormateada}, {egreso.horaFormateada} ·{' '}
                                            {egreso.registradoPor}
                                        </div>
                                    </div>
                                    <div className="text-sm font-semibold text-destructive tabular-nums whitespace-nowrap shrink-0">
                                        -{formatSoles(egreso.monto)}
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="rounded-xl bg-muted/25 p-6 space-y-1.5">
                            <p className="text-sm font-medium text-foreground">
                                {resumen.egresos.length === 0
                                    ? 'Sin egresos registrados'
                                    : egresoTab === 'compras'
                                      ? 'Sin egresos por compras en esta caja'
                                      : 'Sin otros egresos registrados en esta caja'}
                            </p>
                            <p className="text-[13px] text-muted-foreground leading-relaxed">
                                {resumen.egresos.length === 0
                                    ? 'Los pagos por compras al contado, abonos a proveedores, devoluciones u otros egresos de esta caja aparecerán aquí.'
                                    : 'Cambia de pestaña para revisar el resto de egresos de este turno.'}
                            </p>
                        </div>
                    )}
                </section>
            </div>

            {/* Diálogo de confirmación de cierre de caja */}
            <AlertDialog
                open={isCloseDialogOpen}
                onOpenChange={(nextOpen) => {
                    if (!isClosing) setIsCloseDialogOpen(nextOpen);
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-xl font-semibold tracking-tight text-foreground">
                            Cerrar caja
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {sucursal.nombre} ({sucursal.codigo}). Al cerrar el turno no se podrán
                            registrar ventas ni movimientos hasta abrir una nueva caja.
                        </AlertDialogDescription>
                    </AlertDialogHeader>

                    <form onSubmit={handleConfirmCerrarCaja} className="space-y-4">
                        <dl className="rounded-xl bg-muted/40 p-4 space-y-2 text-sm">
                            <div className="flex items-center justify-between gap-4">
                                <dt className="text-muted-foreground">Monto de apertura</dt>
                                <dd className="text-foreground tabular-nums">
                                    {formatSoles(resumen.montoApertura)}
                                </dd>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                                <dt className="text-muted-foreground">Ingresos por ventas</dt>
                                <dd className="text-foreground tabular-nums">
                                    +{formatSoles(resumen.ingresosVentasTotal)}
                                </dd>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                                <dt className="text-muted-foreground">Otros ingresos</dt>
                                <dd className="text-foreground tabular-nums">
                                    +{formatSoles(resumen.otrosIngresosTotal)}
                                </dd>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                                <dt className="text-muted-foreground">Total egresos</dt>
                                <dd className="text-destructive tabular-nums">
                                    -{formatSoles(resumen.egresosTotal)}
                                </dd>
                            </div>
                            <div className="mt-2 rounded-lg bg-background/80 px-3 py-2 flex items-baseline justify-between gap-4">
                                <dt className="font-semibold text-foreground">Saldo esperado</dt>
                                <dd className="text-base font-semibold text-foreground tabular-nums">
                                    {formatSoles(resumen.saldoNetoCaja)}
                                </dd>
                            </div>
                        </dl>

                        <div className="space-y-1.5">
                            <label
                                htmlFor="monto-cierre-input"
                                className="block text-[13px] font-medium text-foreground"
                            >
                                Monto de cierre (S/)
                            </label>
                            <Input
                                id="monto-cierre-input"
                                type="number"
                                step="0.01"
                                value={montoCierreInput}
                                onChange={(e) => {
                                    setMontoCierreInput(e.target.value);
                                    if (montoCierreError) setMontoCierreError(null);
                                }}
                                disabled={isClosing}
                                className="h-10 text-base font-medium tabular-nums bg-background border-border/80"
                            />
                            {montoCierreError ? (
                                <p className="text-[13px] text-destructive">{montoCierreError}</p>
                            ) : diferenciaCierre !== null && Math.abs(diferenciaCierre) > 0.009 ? (
                                <p
                                    className={`text-[13px] tabular-nums ${
                                        diferenciaCierre > 0
                                            ? 'text-emerald-700 dark:text-emerald-300'
                                            : 'text-amber-700 dark:text-amber-300'
                                    }`}
                                >
                                    {diferenciaCierre > 0
                                        ? `Sobrante respecto al saldo esperado: +${formatSoles(diferenciaCierre)}`
                                        : `Faltante respecto al saldo esperado: -${formatSoles(Math.abs(diferenciaCierre))}`}
                                </p>
                            ) : (
                                <p className="text-[13px] text-muted-foreground">
                                    Coincide con el saldo neto calculado para esta caja.
                                </p>
                            )}
                        </div>

                        <AlertDialogFooter>
                            <AlertDialogCancel disabled={isClosing} className="cursor-pointer">
                                Cancelar
                            </AlertDialogCancel>
                            <Button
                                type="submit"
                                variant="destructive"
                                disabled={isClosing}
                                className="gap-1.5 cursor-pointer"
                            >
                                {isClosing ? (
                                    <>
                                        <Loader2 className="size-4 animate-spin" />
                                        <span>Cerrando...</span>
                                    </>
                                ) : (
                                    <>
                                        <Lock className="size-3.5" />
                                        <span>Confirmar cierre</span>
                                    </>
                                )}
                            </Button>
                        </AlertDialogFooter>
                    </form>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
