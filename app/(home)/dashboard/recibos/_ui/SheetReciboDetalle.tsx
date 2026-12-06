'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    CalendarClock,
    Check,
    Copy,
    CreditCard,
    Download,
    FileText,
    MapPin,
    MessageCircle,
    Phone,
    Printer,
    Receipt,
    Store,
    User,
    UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';

import type { ReciboDetalleData, ReciboRow } from '@/interfaces/recibos';
import { getReciboDetalleAction } from '@/server/actions/recibos/recibos-actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import TicketVenta, {
    downloadTicketImage,
    printTicket,
    sendTicketWhatsApp,
    type TicketGeneratedData,
} from '@/app/(home)/dashboard/pos/_ui/TicketVenta';

interface SheetReciboDetalleProps {
    recibo: ReciboRow | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}

const solesFormatter = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function formatSoles(value: number): string {
    return `S/ ${solesFormatter.format(value)}`;
}

function buildTicketData(detalle: ReciboDetalleData): TicketGeneratedData {
    const subtotalNeto = Math.max(0, detalle.subTotal - detalle.descuento);
    const recargoPct =
        detalle.recargo > 0 && subtotalNeto > 0
            ? Number((detalle.recargo / subtotalNeto).toFixed(4))
            : undefined;
    const descuentoPct =
        detalle.descuento > 0 && detalle.subTotal > 0
            ? Number(((detalle.descuento / detalle.subTotal) * 100).toFixed(2))
            : undefined;

    return {
        numeroTicket: detalle.numeroRecibo,
        fechaEmision: detalle.fechaTicket,
        horaEmision: detalle.horaTicket,
        tipoComprobanteNombre: detalle.tipoReciboNombre,
        tipoComprobanteSunat: detalle.tipoReciboSunat,
        serie: detalle.serie ?? '-',
        correlativo: detalle.correlativo ?? '-',
        tipoDocumentoNombre: detalle.tipoDocumentoNombre || 'DNI',
        numeroDocumento: detalle.numeroDocumento || '00000000',
        clienteNombre: detalle.clienteNombre,
        clienteDireccion: detalle.clienteDireccion ?? undefined,
        clienteTelefono: detalle.clienteTelefono ?? undefined,
        items: detalle.items.map((item) => ({
            stockId: item.id,
            productoId: item.productoId,
            name: item.nombre,
            codigo: item.codigo,
            precio: item.precio,
            cantidad: item.cantidad,
            maxStock: item.cantidad,
            unidad: item.unidad,
        })),
        subtotalBruto: detalle.descuento > 0 ? detalle.subTotal : undefined,
        descuento: detalle.descuento > 0 ? detalle.descuento : undefined,
        descuentoPorcentaje: descuentoPct,
        opGravada: detalle.opGravada,
        igv: detalle.igv,
        total: detalle.total,
        montoRecibido: detalle.montoRecibido,
        vuelto: detalle.vuelto,
        sucursal: detalle.sucursalDetalle,
        rucPrincipal: detalle.rucEmisor
            ? {
                id: detalle.rucEmisor.id,
                numeroRuc: detalle.rucEmisor.numeroRuc,
                nombre: detalle.rucEmisor.nombre,
                razonSocial: detalle.rucEmisor.razonSocial,
                direccionFiscal: detalle.rucEmisor.direccionFiscal,
            }
            : null,
        vendedorNombre: detalle.vendedorNombre,
        tipoPagoNombre: detalle.metodoPagoNombre,
        tipoPagoId: detalle.metodoPagoId,
        recargoTarjeta: recargoPct,
        montoRecargo: detalle.recargo > 0 ? detalle.recargo : undefined,
    };
}

export default function SheetReciboDetalle({
    recibo,
    open,
    onOpenChange,
}: SheetReciboDetalleProps) {
    const [activeView, setActiveView] = useState<'detalle' | 'ticket'>('detalle');
    const [fetchState, setFetchState] = useState<{
        ventaId: string | null;
        detalle: ReciboDetalleData | null;
        error: string | null;
    }>({ ventaId: null, detalle: null, error: null });
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [showWhatsAppInput, setShowWhatsAppInput] = useState(false);
    const [whatsAppPhone, setWhatsAppPhone] = useState('');

    const ventaId = recibo?.ventaId ?? null;

    useEffect(() => {
        if (!open || !ventaId) return;

        let cancelled = false;

        getReciboDetalleAction(ventaId)
            .then((res) => {
                if (cancelled) return;
                if (res.ok && res.data) {
                    setFetchState({ ventaId, detalle: res.data, error: null });
                    setWhatsAppPhone(res.data.clienteTelefono || '');
                } else {
                    setFetchState({
                        ventaId,
                        detalle: null,
                        error: res.error || 'No se pudo cargar el detalle del recibo.',
                    });
                }
            })
            .catch(() => {
                if (cancelled) return;
                setFetchState({
                    ventaId,
                    detalle: null,
                    error: 'Error de conexión al consultar el recibo.',
                });
            });

        return () => {
            cancelled = true;
        };
    }, [open, ventaId]);

    const isCurrentLoaded = Boolean(ventaId && fetchState.ventaId === ventaId);
    const isLoading = open && Boolean(ventaId) && !isCurrentLoaded;
    const detalle = isCurrentLoaded ? fetchState.detalle : null;
    const errorMsg = isCurrentLoaded ? fetchState.error : null;

    const ticketData = useMemo(
        () => (detalle ? buildTicketData(detalle) : null),
        [detalle]
    );

    const handleCopy = (value: string, key: string, label: string) => {
        navigator.clipboard.writeText(value);
        setCopiedKey(key);
        toast.success(`${label} copiado`);
        setTimeout(() => setCopiedKey(null), 1800);
    };

    const handleSendWhatsApp = () => {
        if (!ticketData) return;
        const phoneToUse = whatsAppPhone.trim() || detalle?.clienteTelefono || '';
        if (!phoneToUse) {
            setShowWhatsAppInput(true);
            return;
        }
        const ok = sendTicketWhatsApp(ticketData, phoneToUse);
        if (ok) {
            setShowWhatsAppInput(false);
        }
    };

    const currentData = detalle ?? recibo;

    const statusBadge = (() => {
        if (!currentData) return null;
        if (currentData.comprobanteEstado === false) {
            return (
                <span className="inline-flex items-center rounded-md bg-destructive/12 px-2.5 py-1 text-[13px] font-medium text-destructive">
                    Anulado
                </span>
            );
        }
        if (currentData.saldoPendiente > 0.009 || !currentData.pagado) {
            return (
                <span className="inline-flex items-center rounded-md bg-amber-500/15 px-2.5 py-1 text-[13px] font-medium text-amber-800 dark:text-amber-300 tabular-nums">
                    {currentData.saldoPendiente > 0.009
                        ? `Saldo: ${formatSoles(currentData.saldoPendiente)}`
                        : 'Pendiente'}
                </span>
            );
        }
        return (
            <span className="inline-flex items-center rounded-md bg-emerald-500/12 px-2.5 py-1 text-[13px] font-medium text-emerald-800 dark:text-emerald-300">
                Emitido
            </span>
        );
    })();

    return (
        <Sheet
            open={open}
            onOpenChange={(nextOpen) => {
                if (!nextOpen) {
                    setActiveView('detalle');
                    setShowWhatsAppInput(false);
                }
                onOpenChange(nextOpen);
            }}
        >
            <SheetContent
                side="right"
                className="w-full sm:max-w-xl p-0 flex flex-col gap-0 overflow-hidden"
            >
                {currentData && (
                    <>
                        <SheetHeader className="px-6 pt-6 pb-5 bg-muted/40 gap-2.5 text-left">
                            <div className="flex items-center gap-2 pr-8 flex-wrap">
                                <span className="inline-flex items-center gap-1.5 rounded-md bg-background px-2.5 py-1 text-[13px] font-medium text-foreground">
                                    <Receipt className="size-3.5 text-muted-foreground" />
                                    {currentData.tipoReciboNombre}
                                </span>
                                {statusBadge}
                            </div>

                            <div className="flex items-center gap-2 pr-6">
                                <SheetTitle className="text-xl font-semibold tracking-tight text-foreground leading-snug tabular-nums">
                                    {currentData.numeroRecibo}
                                </SheetTitle>
                                <button
                                    type="button"
                                    onClick={() =>
                                        handleCopy(
                                            currentData.numeroRecibo,
                                            'numero',
                                            'Número de recibo'
                                        )
                                    }
                                    className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-background/80 transition-[background-color,color] duration-150 cursor-pointer"
                                    aria-label="Copiar número de recibo"
                                >
                                    {copiedKey === 'numero' ? (
                                        <Check className="size-3.5 text-emerald-600" />
                                    ) : (
                                        <Copy className="size-3.5" />
                                    )}
                                </button>
                            </div>

                            <SheetDescription className="text-[13px] text-muted-foreground leading-relaxed tabular-nums">
                                {currentData.fechaFormateada} a las {currentData.horaFormateada} ·{' '}
                                {currentData.sucursalNombre} · Atendido por{' '}
                                {currentData.vendedorNombre}
                            </SheetDescription>

                            {/* Selector de vista y acciones rápidas del comprobante */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                                <div
                                    role="tablist"
                                    aria-label="Modo de vista del recibo"
                                    className="inline-flex items-center gap-1 rounded-lg bg-background/80 p-1"
                                >
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeView === 'detalle'}
                                        onClick={() => setActiveView('detalle')}
                                        className={`rounded-md px-3 py-1 text-[13px] transition-[background-color,color] duration-150 cursor-pointer ${activeView === 'detalle'
                                                ? 'bg-foreground text-background font-medium'
                                                : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                    >
                                        Detalle
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        aria-selected={activeView === 'ticket'}
                                        disabled={!ticketData}
                                        onClick={() => setActiveView('ticket')}
                                        className={`rounded-md px-3 py-1 text-[13px] transition-[background-color,color] duration-150 cursor-pointer disabled:opacity-50 ${activeView === 'ticket'
                                                ? 'bg-foreground text-background font-medium'
                                                : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                    >
                                        Comprobante 80mm
                                    </button>
                                </div>

                                <div className="flex items-center gap-1.5">
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        disabled={!ticketData}
                                        onClick={() => ticketData && printTicket(ticketData)}
                                        className="h-8 px-2.5 text-[13px] gap-1.5 cursor-pointer"
                                    >
                                        <Printer className="size-3.5" />
                                        <span>Imprimir</span>
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        disabled={!ticketData}
                                        onClick={() => ticketData && downloadTicketImage(ticketData)}
                                        className="h-8 px-2.5 text-[13px] gap-1.5 cursor-pointer"
                                    >
                                        <Download className="size-3.5" />
                                        <span>PNG</span>
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={!ticketData}
                                        onClick={() => setShowWhatsAppInput((prev) => !prev)}
                                        className="h-8 px-2.5 text-[13px] gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
                                    >
                                        <MessageCircle className="size-3.5" />
                                        <span>WhatsApp</span>
                                    </Button>
                                </div>
                            </div>

                            {showWhatsAppInput && ticketData && (
                                <div className="flex items-center gap-2 pt-2">
                                    <Input
                                        type="tel"
                                        value={whatsAppPhone}
                                        onChange={(e) => setWhatsAppPhone(e.target.value)}
                                        placeholder="Teléfono WhatsApp (ej. 987654321)"
                                        aria-label="Número de WhatsApp del cliente"
                                        className="h-9 text-sm bg-background border-border/80"
                                    />
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={handleSendWhatsApp}
                                        className="h-9 px-3.5 text-sm shrink-0 cursor-pointer"
                                    >
                                        Enviar
                                    </Button>
                                </div>
                            )}
                        </SheetHeader>

                        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                            {isLoading ? (
                                <div className="space-y-4">
                                    <div className="grid grid-cols-2 gap-3">
                                        <Skeleton className="h-20 rounded-xl" />
                                        <Skeleton className="h-20 rounded-xl" />
                                    </div>
                                    <Skeleton className="h-32 rounded-xl" />
                                    <Skeleton className="h-44 rounded-xl" />
                                </div>
                            ) : errorMsg ? (
                                <div className="rounded-xl bg-destructive/10 p-5 text-sm text-destructive">
                                    {errorMsg}
                                </div>
                            ) : activeView === 'ticket' && ticketData ? (
                                <div className="max-w-sm mx-auto">
                                    <TicketVenta ticketData={ticketData} showActions={false} />
                                </div>
                            ) : detalle ? (
                                <>
                                    {/* Resumen monetario principal */}
                                    <div className="rounded-xl bg-muted/45 p-4 sm:p-5 flex items-baseline justify-between gap-4 flex-wrap">
                                        <div>
                                            <div className="text-[13px] text-muted-foreground">
                                                Importe total del recibo
                                            </div>
                                            <div className="text-2xl font-semibold tracking-tight text-foreground tabular-nums mt-0.5">
                                                {formatSoles(detalle.total)}
                                            </div>
                                        </div>

                                        <div className="text-right space-y-0.5">
                                            <div className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                                                <CreditCard className="size-3.5 text-muted-foreground" />
                                                {detalle.metodoPagoNombre}
                                            </div>
                                            <div className="text-[13px] text-muted-foreground tabular-nums">
                                                {detalle.itemsCount}{' '}
                                                {detalle.itemsCount === 1 ? 'producto' : 'productos'}{' '}
                                                · {detalle.unidadesCount} uds.
                                            </div>
                                        </div>
                                    </div>

                                    {/* Datos del cliente y emisión */}
                                    <section className="space-y-3">
                                        <h3 className="text-sm font-semibold text-foreground">
                                            Cliente y emisión
                                        </h3>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                                            <div className="rounded-lg bg-muted/30 p-3.5 space-y-1">
                                                <div className="text-[13px] text-muted-foreground">
                                                    Cliente
                                                </div>
                                                <div className="flex items-start gap-2 font-medium text-foreground">
                                                    <User className="size-4 text-muted-foreground shrink-0 mt-0.5" />
                                                    <span className="leading-snug">
                                                        {detalle.clienteNombre}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="rounded-lg bg-muted/30 p-3.5 space-y-1">
                                                <div className="text-[13px] text-muted-foreground">
                                                    Documento ({detalle.tipoDocumentoNombre || 'Sin tipo'})
                                                </div>
                                                {detalle.numeroDocumento ? (
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-medium text-foreground tabular-nums">
                                                            {detalle.numeroDocumento}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                handleCopy(
                                                                    detalle.numeroDocumento!,
                                                                    'doc',
                                                                    'Documento'
                                                                )
                                                            }
                                                            className="rounded p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-[background-color,color] duration-150 cursor-pointer"
                                                            aria-label="Copiar documento"
                                                        >
                                                            {copiedKey === 'doc' ? (
                                                                <Check className="size-3.5 text-emerald-600" />
                                                            ) : (
                                                                <Copy className="size-3.5" />
                                                            )}
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="text-muted-foreground">
                                                        Sin documento
                                                    </span>
                                                )}
                                            </div>

                                            <div className="rounded-lg bg-muted/30 p-3.5 space-y-1">
                                                <div className="text-[13px] text-muted-foreground">
                                                    Sucursal emisora
                                                </div>
                                                <div className="flex items-center gap-1.5 font-medium text-foreground">
                                                    <Store className="size-3.5 text-muted-foreground shrink-0" />
                                                    <span>
                                                        {detalle.sucursalNombre} ({detalle.sucursalCodigo})
                                                    </span>
                                                </div>
                                                {detalle.rucEmisor && (
                                                    <div className="text-[13px] text-muted-foreground tabular-nums">
                                                        RUC {detalle.rucEmisor.numeroRuc}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="rounded-lg bg-muted/30 p-3.5 space-y-1">
                                                <div className="text-[13px] text-muted-foreground">
                                                    Contacto del cliente
                                                </div>
                                                {detalle.clienteTelefono ? (
                                                    <div className="flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                                                        <Phone className="size-3.5 text-muted-foreground shrink-0" />
                                                        <span>{detalle.clienteTelefono}</span>
                                                    </div>
                                                ) : (
                                                    <span className="text-muted-foreground">
                                                        Sin teléfono
                                                    </span>
                                                )}
                                                {detalle.clienteDireccion && (
                                                    <div className="flex items-start gap-1.5 text-[13px] text-muted-foreground pt-0.5">
                                                        <MapPin className="size-3.5 shrink-0 mt-0.5" />
                                                        <span className="leading-snug">
                                                            {detalle.clienteDireccion}
                                                        </span>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="rounded-lg bg-muted/30 p-3.5 space-y-1">
                                                <div className="text-[13px] text-muted-foreground">
                                                    Venta realizada por
                                                </div>
                                                <div className="flex items-center gap-1.5 font-medium text-foreground">
                                                    <UserCheck className="size-3.5 text-muted-foreground shrink-0" />
                                                    <span className="leading-snug">
                                                        {detalle.vendedorNombre}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="rounded-lg bg-muted/30 p-3.5 space-y-1">
                                                <div className="text-[13px] text-muted-foreground">
                                                    Fecha y hora de la venta
                                                </div>
                                                <div className="flex items-center gap-1.5 font-medium text-foreground tabular-nums">
                                                    <CalendarClock className="size-3.5 text-muted-foreground shrink-0" />
                                                    <span>
                                                        {detalle.fechaFormateada} · {detalle.horaTicket}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </section>

                                    {/* Detalle de productos */}
                                    <section className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <h3 className="text-sm font-semibold text-foreground">
                                                Productos ({detalle.items.length})
                                            </h3>
                                            <span className="text-[13px] text-muted-foreground tabular-nums">
                                                {detalle.unidadesCount}{' '}
                                                {detalle.unidadesCount === 1 ? 'unidad' : 'unidades'}
                                            </span>
                                        </div>

                                        {detalle.items.length > 0 ? (
                                            <div className="space-y-2">
                                                {detalle.items.map((item) => (
                                                    <div
                                                        key={item.id}
                                                        className="rounded-lg bg-muted/35 px-4 py-3 flex items-start justify-between gap-3 text-sm"
                                                    >
                                                        <div className="min-w-0 space-y-0.5">
                                                            <div className="font-medium text-foreground leading-snug">
                                                                {item.nombre}
                                                            </div>
                                                            <div className="text-[13px] text-muted-foreground tabular-nums">
                                                                {item.cantidad} {item.unidad} ×{' '}
                                                                {formatSoles(item.precio)}
                                                                {item.codigo
                                                                    ? ` · Cód. ${item.codigo}`
                                                                    : ''}
                                                            </div>
                                                            {item.descuento > 0 && (
                                                                <div className="text-[13px] text-emerald-700 dark:text-emerald-400 tabular-nums">
                                                                    Descuento: -{formatSoles(item.descuento)}
                                                                </div>
                                                            )}
                                                        </div>
                                                        <div className="font-semibold text-foreground tabular-nums shrink-0">
                                                            {formatSoles(item.precioTotal)}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        ) : (
                                            <div className="rounded-xl bg-muted/35 p-4 text-sm text-muted-foreground flex items-center gap-2">
                                                <FileText className="size-4 shrink-0" />
                                                <span>Esta venta no tiene líneas de producto detalladas.</span>
                                            </div>
                                        )}
                                    </section>

                                    {/* Desglose tributario y totales */}
                                    <section className="space-y-2 rounded-xl bg-muted/35 p-4 text-sm">
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>Subtotal bruto</span>
                                            <span className="tabular-nums text-foreground">
                                                {formatSoles(detalle.subTotal)}
                                            </span>
                                        </div>
                                        {detalle.descuento > 0 && (
                                            <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                                                <span>Descuento aplicado</span>
                                                <span className="tabular-nums font-medium">
                                                    -{formatSoles(detalle.descuento)}
                                                </span>
                                            </div>
                                        )}
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>Operación gravada</span>
                                            <span className="tabular-nums text-foreground">
                                                {formatSoles(detalle.opGravada)}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between text-muted-foreground">
                                            <span>IGV (18%)</span>
                                            <span className="tabular-nums text-foreground">
                                                {formatSoles(detalle.igv)}
                                            </span>
                                        </div>
                                        {detalle.recargo > 0 && (
                                            <div className="flex items-center justify-between text-amber-800 dark:text-amber-300">
                                                <span>Recargo por tarjeta</span>
                                                <span className="tabular-nums font-medium">
                                                    +{formatSoles(detalle.recargo)}
                                                </span>
                                            </div>
                                        )}
                                        <div className="mt-3 rounded-lg bg-background px-3.5 py-2.5 flex items-center justify-between text-base font-semibold text-foreground">
                                            <span>Total</span>
                                            <span className="tabular-nums">
                                                {formatSoles(detalle.total)}
                                            </span>
                                        </div>
                                        {detalle.saldoPendiente > 0.009 && (
                                            <div className="flex items-center justify-between text-[13px] font-medium text-amber-800 dark:text-amber-300 pt-1">
                                                <span>Saldo pendiente por cobrar</span>
                                                <span className="tabular-nums">
                                                    {formatSoles(detalle.saldoPendiente)}
                                                </span>
                                            </div>
                                        )}
                                    </section>
                                </>
                            ) : null}
                        </div>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}
