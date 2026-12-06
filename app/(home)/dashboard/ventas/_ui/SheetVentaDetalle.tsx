'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
    AlertCircle,
    ArrowUpRight,
    Check,
    Copy,
    Package,
    RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';

import type { VentaDetalleData, VentaRow } from '@/interfaces/ventas';
import { getVentaDetalleAction } from '@/server/actions/venta/ventas-actions';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';

interface SheetVentaDetalleProps {
    venta: VentaRow | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    isAdmin: boolean;
}

const solesFormatter = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function formatSoles(value: number): string {
    return `S/ ${solesFormatter.format(value)}`;
}

function renderStatusLabel(row: VentaRow) {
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
                Saldo {formatSoles(row.saldoPendiente)}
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

export default function SheetVentaDetalle({
    venta,
    open,
    onOpenChange,
    isAdmin,
}: SheetVentaDetalleProps) {
    const [retryKey, setRetryKey] = useState(0);
    const [copiedKey, setCopiedKey] = useState<'ref' | 'doc' | null>(null);

    const ventaId = venta?.id ?? null;
    const activeRequestKey = open && ventaId ? `${ventaId}:${retryKey}` : null;

    const [fetchState, setFetchState] = useState<{
        key: string | null;
        data: VentaDetalleData | null;
        error: string | null;
    }>({
        key: null,
        data: null,
        error: null,
    });

    useEffect(() => {
        if (!activeRequestKey || !ventaId) {
            return;
        }

        let cancelled = false;

        getVentaDetalleAction(ventaId)
            .then((result) => {
                if (cancelled) return;
                if (!result.ok || !result.data) {
                    setFetchState({
                        key: activeRequestKey,
                        data: null,
                        error: result.error || 'No se pudo cargar el detalle de la venta.',
                    });
                    return;
                }
                setFetchState({
                    key: activeRequestKey,
                    data: result.data,
                    error: null,
                });
            })
            .catch(() => {
                if (cancelled) return;
                setFetchState({
                    key: activeRequestKey,
                    data: null,
                    error: 'Ocurrió un error al consultar el detalle.',
                });
            });

        return () => {
            cancelled = true;
        };
    }, [activeRequestKey, ventaId]);

    const loading = Boolean(activeRequestKey) && fetchState.key !== activeRequestKey;
    const detalle = fetchState.key === activeRequestKey ? fetchState.data : null;
    const error = fetchState.key === activeRequestKey ? fetchState.error : null;

    const referenceCode = venta?.numeroComprobante || venta?.codigoCorto || '';

    const handleCopy = (value: string, key: 'ref' | 'doc', label: string) => {
        if (!value) return;
        navigator.clipboard.writeText(value);
        setCopiedKey(key);
        toast.success(`${label} copiado: ${value}`);
        setTimeout(() => setCopiedKey(null), 1800);
    };

    const activeData = detalle ?? venta;

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="w-full sm:max-w-xl p-0 flex flex-col overflow-hidden"
            >
                {activeData && (
                    <>
                        <SheetHeader className="px-6 pt-6 pb-4 bg-muted/35 space-y-2">
                            <div className="flex items-start justify-between gap-3 pr-8">
                                <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <SheetTitle className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                                            {referenceCode}
                                        </SheetTitle>
                                        <button
                                            type="button"
                                            onClick={() => handleCopy(referenceCode, 'ref', 'Referencia')}
                                            className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                                            aria-label={`Copiar referencia ${referenceCode}`}
                                        >
                                            {copiedKey === 'ref' ? (
                                                <Check className="size-3.5 text-emerald-600" />
                                            ) : (
                                                <Copy className="size-3.5" />
                                            )}
                                        </button>
                                        {renderStatusLabel(activeData)}
                                    </div>
                                    <SheetDescription className="text-[13px] text-muted-foreground tabular-nums">
                                        {activeData.tipoComprobanteNombre} · {activeData.fechaFormateada},{' '}
                                        {activeData.horaFormateada}
                                    </SheetDescription>
                                </div>
                            </div>
                        </SheetHeader>

                        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                            {/* Datos clave de la operación */}
                            <section aria-label="Datos de la operación" className="space-y-3">
                                <h3 className="text-sm font-semibold text-foreground">
                                    Datos de la operación
                                </h3>
                                <dl className="rounded-xl bg-muted/35 p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                                    <div className="space-y-0.5 min-w-0">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Cliente
                                        </dt>
                                        <dd className="text-sm font-medium text-foreground wrap-break-word">
                                            {activeData.clienteNombre}
                                        </dd>
                                        {(activeData.clienteTelefono || detalle?.clienteDireccion) && (
                                            <dd className="text-[13px] text-muted-foreground tabular-nums truncate">
                                                {[
                                                    activeData.clienteTelefono
                                                        ? `Tel. ${activeData.clienteTelefono}`
                                                        : null,
                                                    detalle?.clienteDireccion ?? null,
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </dd>
                                        )}
                                    </div>

                                    <div className="space-y-0.5 min-w-0">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Tipo de documento
                                        </dt>
                                        <dd className="text-sm font-medium text-foreground truncate">
                                            {activeData.tipoDocumentoNombre || 'Sin documento'}
                                        </dd>
                                        <dd className="flex items-center gap-1.5 text-[13px] text-muted-foreground tabular-nums">
                                            <span className="truncate">
                                                {activeData.numeroDocumento || 'No registrado'}
                                            </span>
                                            {activeData.numeroDocumento && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        handleCopy(
                                                            activeData.numeroDocumento!,
                                                            'doc',
                                                            'Documento'
                                                        )
                                                    }
                                                    className="rounded p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer shrink-0"
                                                    aria-label={`Copiar documento ${activeData.numeroDocumento}`}
                                                >
                                                    {copiedKey === 'doc' ? (
                                                        <Check className="size-3.5 text-emerald-600" />
                                                    ) : (
                                                        <Copy className="size-3.5" />
                                                    )}
                                                </button>
                                            )}
                                        </dd>
                                    </div>

                                    <div className="space-y-0.5 min-w-0">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Lugar de venta
                                        </dt>
                                        <dd
                                            className="text-sm font-medium text-foreground truncate"
                                            title={activeData.sucursalNombre}
                                        >
                                            {activeData.sucursalNombre}
                                        </dd>
                                        {activeData.sucursalCodigo && (
                                            <dd className="text-[13px] text-muted-foreground tabular-nums truncate">
                                                Sede {activeData.sucursalCodigo}
                                            </dd>
                                        )}
                                    </div>

                                    <div className="space-y-0.5 min-w-0">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Usuario
                                        </dt>
                                        <dd
                                            className="text-sm font-medium text-foreground truncate"
                                            title={activeData.vendedorNombre}
                                        >
                                            {activeData.vendedorNombre}
                                        </dd>
                                        <dd className="text-[13px] text-muted-foreground tabular-nums truncate">
                                            {activeData.fechaFormateada} · {activeData.horaFormateada}
                                        </dd>
                                    </div>

                                    <div className="space-y-0.5 min-w-0">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Comprobante
                                        </dt>
                                        <dd className="text-sm font-medium text-foreground truncate">
                                            {activeData.tipoComprobanteNombre}
                                        </dd>
                                        <dd className="text-[13px] text-muted-foreground tabular-nums truncate">
                                            {activeData.numeroComprobante
                                                ? `${activeData.numeroComprobante} · ${activeData.codigoCorto}`
                                                : activeData.codigoCorto}
                                        </dd>
                                    </div>

                                    <div className="space-y-0.5 min-w-0">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Método de pago
                                        </dt>
                                        <dd className="text-sm font-medium text-foreground truncate">
                                            {activeData.metodoPagoNombre}
                                        </dd>
                                        <dd className="text-[13px] text-muted-foreground tabular-nums truncate">
                                            {activeData.comprobanteEstado === false
                                                ? 'Operación anulada'
                                                : activeData.saldoPendiente > 0.009
                                                  ? `Saldo pendiente ${formatSoles(activeData.saldoPendiente)}`
                                                  : activeData.pagado
                                                    ? 'Cobrado completo'
                                                    : 'Pago pendiente'}
                                        </dd>
                                    </div>
                                </dl>
                            </section>

                            {/* Productos vendidos */}
                            <section aria-label="Productos de la venta" className="space-y-3">
                                <div className="flex items-baseline justify-between gap-2">
                                    <h3 className="text-sm font-semibold text-foreground">
                                        Productos vendidos
                                    </h3>
                                    <span className="text-[13px] text-muted-foreground tabular-nums">
                                        {activeData.unidadesCount}{' '}
                                        {activeData.unidadesCount === 1 ? 'unidad' : 'unidades'}
                                    </span>
                                </div>

                                {loading ? (
                                    <div className="space-y-2.5">
                                        <Skeleton className="h-14 w-full rounded-lg" />
                                        <Skeleton className="h-14 w-full rounded-lg" />
                                        <Skeleton className="h-14 w-full rounded-lg" />
                                    </div>
                                ) : error ? (
                                    <div className="rounded-lg bg-destructive/8 p-4 space-y-2.5">
                                        <div className="flex items-start gap-2.5 text-sm text-destructive">
                                            <AlertCircle className="size-4 shrink-0 mt-0.5" />
                                            <span>{error}</span>
                                        </div>
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={() => setRetryKey((k) => k + 1)}
                                            className="h-8 text-[13px] gap-1.5 cursor-pointer"
                                        >
                                            <RefreshCw className="size-3.5" />
                                            <span>Reintentar</span>
                                        </Button>
                                    </div>
                                ) : detalle && detalle.items.length > 0 ? (
                                    <div className="space-y-2">
                                        {detalle.items.map((item) => (
                                            <div
                                                key={item.id}
                                                className="flex items-start justify-between gap-4 rounded-lg bg-muted/35 px-4 py-3"
                                            >
                                                <div className="min-w-0 space-y-0.5">
                                                    <div className="text-sm font-medium text-foreground leading-snug">
                                                        {item.nombre}
                                                    </div>
                                                    <div className="text-[13px] text-muted-foreground tabular-nums">
                                                        {item.cantidad} {item.unidad} × {formatSoles(item.precio)}
                                                        {item.codigo ? ` · ${item.codigo}` : ''}
                                                    </div>
                                                    {item.descuento > 0 && (
                                                        <div className="text-[13px] text-muted-foreground tabular-nums">
                                                            Descuento: -{formatSoles(item.descuento)}
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="text-sm font-semibold text-foreground tabular-nums whitespace-nowrap shrink-0">
                                                    {formatSoles(item.precioTotal)}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="rounded-xl bg-muted/35 p-6 text-center space-y-1.5">
                                        <Package className="size-6 mx-auto text-muted-foreground/60" />
                                        <p className="text-sm text-muted-foreground">
                                            No hay productos detallados en esta venta.
                                        </p>
                                    </div>
                                )}
                            </section>

                            {/* Desglose financiero */}
                            <section
                                aria-label="Totales de la venta"
                                className="rounded-xl bg-muted/45 p-4 space-y-2"
                            >
                                <div className="flex items-center justify-between text-sm">
                                    <span className="text-muted-foreground">Subtotal</span>
                                    <span className="text-foreground tabular-nums">
                                        {formatSoles(activeData.subTotal)}
                                    </span>
                                </div>

                                {activeData.descuento > 0 && (
                                    <div className="flex items-center justify-between text-sm">
                                        <span className="text-muted-foreground">Descuento</span>
                                        <span className="text-foreground tabular-nums">
                                            -{formatSoles(activeData.descuento)}
                                        </span>
                                    </div>
                                )}

                                {activeData.recargo > 0 && (
                                    <div className="flex items-center justify-between text-sm">
                                        <span className="text-muted-foreground">Recargo</span>
                                        <span className="text-foreground tabular-nums">
                                            +{formatSoles(activeData.recargo)}
                                        </span>
                                    </div>
                                )}

                                <div className="pt-3 mt-1 rounded-lg bg-background/70 px-3 py-2.5 flex items-baseline justify-between">
                                    <span className="text-sm font-semibold text-foreground">
                                        Total
                                    </span>
                                    <span
                                        className={`text-xl font-semibold tabular-nums ${
                                            activeData.comprobanteEstado === false
                                                ? 'text-muted-foreground line-through'
                                                : 'text-foreground'
                                        }`}
                                    >
                                        {formatSoles(activeData.total)}
                                    </span>
                                </div>

                                {activeData.saldoPendiente > 0.009 && (
                                    <div className="pt-1 flex items-center justify-between text-[13px]">
                                        <span className="text-muted-foreground">
                                            Cobrado {formatSoles(Math.max(0, activeData.total - activeData.saldoPendiente))}
                                        </span>
                                        <span className="font-medium text-amber-800 dark:text-amber-300 tabular-nums">
                                            Saldo pendiente {formatSoles(activeData.saldoPendiente)}
                                        </span>
                                    </div>
                                )}
                            </section>
                        </div>

                        {isAdmin && (
                            <div className="px-6 py-4 bg-muted/35 flex items-center justify-end gap-2">
                                <Link
                                    href={`/dashboard/recibos?search=${encodeURIComponent(referenceCode)}`}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-secondary px-3.5 text-sm font-medium text-secondary-foreground hover:bg-secondary/80 transition-colors"
                                >
                                    <span>Abrir en recibos</span>
                                    <ArrowUpRight className="size-4" />
                                </Link>
                            </div>
                        )}
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}
