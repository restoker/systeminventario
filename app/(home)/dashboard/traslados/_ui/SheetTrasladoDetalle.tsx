'use client';

import { useEffect, useState } from 'react';
import {
    AlertCircle,
    ArrowRight,
    Check,
    Copy,
    Package,
    RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';

import type {
    TrasladoDetalleData,
    TrasladoEstado,
    TrasladoRow,
} from '@/interfaces/traslados';
import { getTrasladoDetalleAction } from '@/server/actions/traslados/traslados-actions';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';

interface SheetTrasladoDetalleProps {
    traslado: TrasladoRow | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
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
                Recibido parcial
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

export default function SheetTrasladoDetalle({
    traslado,
    open,
    onOpenChange,
}: SheetTrasladoDetalleProps) {
    const [retryKey, setRetryKey] = useState(0);
    const [copied, setCopied] = useState(false);

    const trasladoId = traslado?.id ?? null;
    const activeRequestKey = open && trasladoId ? `${trasladoId}:${retryKey}` : null;

    const [fetchState, setFetchState] = useState<{
        key: string | null;
        data: TrasladoDetalleData | null;
        error: string | null;
    }>({
        key: null,
        data: null,
        error: null,
    });

    useEffect(() => {
        if (!activeRequestKey || !trasladoId) {
            return;
        }

        let cancelled = false;

        getTrasladoDetalleAction(trasladoId)
            .then((result) => {
                if (cancelled) return;
                if (!result.ok || !result.data) {
                    setFetchState({
                        key: activeRequestKey,
                        data: null,
                        error:
                            result.error || 'No se pudo cargar el detalle del traslado.',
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
                    error: 'Ocurrió un error al consultar el detalle del traslado.',
                });
            });

        return () => {
            cancelled = true;
        };
    }, [activeRequestKey, trasladoId]);

    const loading = Boolean(activeRequestKey) && fetchState.key !== activeRequestKey;
    const detalle = fetchState.key === activeRequestKey ? fetchState.data : null;
    const error = fetchState.key === activeRequestKey ? fetchState.error : null;

    const activeData = detalle ?? traslado;

    const handleCopyCodigo = () => {
        if (!activeData?.codigo) return;
        navigator.clipboard.writeText(activeData.codigo);
        setCopied(true);
        toast.success(`Código copiado: ${activeData.codigo}`);
        setTimeout(() => setCopied(false), 1800);
    };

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
                                            {activeData.codigo}
                                        </SheetTitle>
                                        <button
                                            type="button"
                                            onClick={handleCopyCodigo}
                                            className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                                            aria-label={`Copiar código ${activeData.codigo}`}
                                        >
                                            {copied ? (
                                                <Check className="size-3.5 text-emerald-600" />
                                            ) : (
                                                <Copy className="size-3.5" />
                                            )}
                                        </button>
                                        {renderEstadoPill(activeData.estado)}
                                    </div>
                                    <SheetDescription className="text-[13px] text-muted-foreground tabular-nums">
                                        {activeData.fechaFormateada}, {activeData.horaFormateada} ·{' '}
                                        {activeData.unidadesEnviadas}{' '}
                                        {activeData.unidadesEnviadas === 1 ? 'unidad' : 'unidades'}
                                    </SheetDescription>
                                </div>
                            </div>
                        </SheetHeader>

                        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                            {/* Ruta destacada */}
                            <section
                                aria-label="Ruta del traslado"
                                className="rounded-xl bg-muted/45 p-4 flex items-center justify-between gap-3"
                            >
                                <div className="min-w-0 space-y-0.5">
                                    <div className="text-[13px] text-muted-foreground">Origen</div>
                                    <div className="text-sm font-semibold text-foreground truncate">
                                        {activeData.sucursalOrigenNombre}
                                    </div>
                                    <div className="text-[13px] text-muted-foreground tabular-nums">
                                        Sede {activeData.sucursalOrigenCodigo}
                                    </div>
                                </div>

                                <ArrowRight className="size-4 text-muted-foreground shrink-0" />

                                <div className="min-w-0 text-right space-y-0.5">
                                    <div className="text-[13px] text-muted-foreground">Destino</div>
                                    <div className="text-sm font-semibold text-foreground truncate">
                                        {activeData.sucursalDestinoNombre}
                                    </div>
                                    <div className="text-[13px] text-muted-foreground tabular-nums">
                                        Sede {activeData.sucursalDestinoCodigo}
                                    </div>
                                </div>
                            </section>

                            {/* Datos de la operación */}
                            <section aria-label="Datos del traslado" className="space-y-3">
                                <h3 className="text-sm font-semibold text-foreground">
                                    Datos de la operación
                                </h3>
                                <dl className="rounded-xl bg-muted/35 p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                                    <div className="space-y-0.5 min-w-0">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Registrado por
                                        </dt>
                                        <dd className="text-sm font-medium text-foreground truncate">
                                            {activeData.creadoPorNombre}
                                        </dd>
                                        {activeData.fechaEnvioFormateada && (
                                            <dd className="text-[13px] text-muted-foreground tabular-nums">
                                                Envío: {activeData.fechaEnvioFormateada}
                                            </dd>
                                        )}
                                    </div>

                                    <div className="space-y-0.5 min-w-0">
                                        <dt className="text-[13px] text-muted-foreground">
                                            Recibido por
                                        </dt>
                                        <dd className="text-sm font-medium text-foreground truncate">
                                            {activeData.recibidoPorNombre || 'Pendiente de recepción'}
                                        </dd>
                                        {activeData.fechaRecepcionFormateada && (
                                            <dd className="text-[13px] text-muted-foreground tabular-nums">
                                                Recepción: {activeData.fechaRecepcionFormateada}
                                            </dd>
                                        )}
                                    </div>

                                    <div className="space-y-0.5 sm:col-span-2 min-w-0">
                                        <dt className="text-[13px] text-muted-foreground">Motivo</dt>
                                        <dd className="text-sm font-medium text-foreground wrap-break-word">
                                            {activeData.motivo}
                                        </dd>
                                    </div>

                                    {activeData.observacion && (
                                        <div className="space-y-0.5 sm:col-span-2 min-w-0">
                                            <dt className="text-[13px] text-muted-foreground">
                                                Observación
                                            </dt>
                                            <dd className="text-sm text-foreground wrap-break-word leading-relaxed">
                                                {activeData.observacion}
                                            </dd>
                                        </div>
                                    )}
                                </dl>
                            </section>

                            {/* Productos trasladados */}
                            <section aria-label="Productos trasladados" className="space-y-3">
                                <div className="flex items-baseline justify-between gap-2">
                                    <h3 className="text-sm font-semibold text-foreground">
                                        Productos trasladados
                                    </h3>
                                    <span className="text-[13px] text-muted-foreground tabular-nums">
                                        {activeData.itemsCount}{' '}
                                        {activeData.itemsCount === 1 ? 'producto' : 'productos'} ·{' '}
                                        {activeData.unidadesEnviadas}{' '}
                                        {activeData.unidadesEnviadas === 1 ? 'ud.' : 'uds.'}
                                    </span>
                                </div>

                                {loading ? (
                                    <div className="space-y-2.5">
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
                                        {detalle.items.map((item) => {
                                            const isPartial =
                                                item.cantidadRecibida !== null &&
                                                item.cantidadRecibida < item.cantidadEnviada;

                                            return (
                                                <div
                                                    key={item.id}
                                                    className="flex items-start justify-between gap-4 rounded-lg bg-muted/35 px-4 py-3"
                                                >
                                                    <div className="min-w-0 space-y-0.5">
                                                        <div className="text-sm font-medium text-foreground leading-snug">
                                                            {item.nombre}
                                                        </div>
                                                        <div className="text-[13px] text-muted-foreground tabular-nums">
                                                            {item.codigo} · {item.unidad}
                                                        </div>
                                                    </div>

                                                    <div className="text-right shrink-0 space-y-0.5">
                                                        <div className="text-sm font-semibold text-foreground tabular-nums whitespace-nowrap">
                                                            {item.cantidadEnviada} {item.unidad}
                                                        </div>
                                                        {item.cantidadRecibida !== null && (
                                                            <div
                                                                className={`text-[13px] tabular-nums whitespace-nowrap ${
                                                                    isPartial
                                                                        ? 'text-amber-800 dark:text-amber-300 font-medium'
                                                                        : 'text-muted-foreground'
                                                                }`}
                                                            >
                                                                Recibido: {item.cantidadRecibida}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="rounded-xl bg-muted/35 p-6 text-center space-y-1.5">
                                        <Package className="size-6 mx-auto text-muted-foreground/60" />
                                        <p className="text-sm text-muted-foreground">
                                            No se encontraron productos asociados a este traslado.
                                        </p>
                                    </div>
                                )}
                            </section>
                        </div>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}
