'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Controller, useForm, useWatch, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
    XIcon,
    CoinsIcon,
    BanknoteIcon,
    CreditCardIcon,
    DownloadIcon,
    PrinterIcon,
    CheckCircle2Icon,
    SearchIcon,
    Loader2Icon,
    UserIcon,
    FileTextIcon,
    RotateCcwIcon,
    SparklesIcon,
    CheckIcon,
    ShoppingBagIcon,
    SmartphoneIcon,
    TagIcon,
    PercentIcon,
    ChevronDownIcon,
    ChevronUpIcon,
    PhoneIcon,
    MessageCircleIcon,
    MapPinIcon
} from 'lucide-react';
import { toast } from 'sonner';
import { useAction } from 'next-safe-action/hooks';

import { Sucursal, TipoDocumentoDto, TipoPagoDto } from '@/interfaces';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { getInfoDocumento, getRucBusiness } from '@/server/actions/get-info-dni-ruc';
import { newVentaAction } from '@/server/actions/venta/new-venta-action';
import {
    checkoutFormSchema,
    type CheckoutFormInput,
    type CheckoutFormValues,
} from '@/types/new-venta-schema';
import TicketVenta, {
    TicketGeneratedData,
    CartCheckoutItem,
    RucPrincipalTicketInfo,
    downloadTicketImage,
    printTicket,
    normalizeWhatsAppPhone,
    sendTicketWhatsApp
} from './TicketVenta';

export type { TicketGeneratedData, CartCheckoutItem };

export interface TipoComprobantePosItem {
    id: string;
    nombre: string;
    serie: string;
    numero?: string;
    nombreSunat?: string | null;
    correlative?: number;
}

type DiscountMode = 'percent' | 'amount' | 'finalPrice';

interface ModalCobrarVentaProps {
    isOpen: boolean;
    onClose: () => void;
    cart: CartCheckoutItem[];
    subtotal?: number;
    igvTotal: number;
    total: number;
    sucursal: Sucursal;
    cajaId?: string;
    rucPrincipal?: RucPrincipalTicketInfo | null;
    vendedorNombre: string;
    tipoDocumentos?: TipoDocumentoDto[];
    tiposComprobante?: TipoComprobantePosItem[];
    tiposPago?: TipoPagoDto[];
    recargoTarjeta?: number;
    onConfirmSale: (saleData: TicketGeneratedData) => void;
}

// Billetes oficiales de curso legal en Perú (BCRP)
const BILLETES_PERU = [
    {
        valor: 10,
        label: 'S/ 10',
        nombrePersonaje: 'Chabuca Granda',
        colorClass: 'border-emerald-600/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-950 dark:text-emerald-200 dark:border-emerald-500/35',
        badgeClass: 'bg-emerald-600/15 text-emerald-800 dark:text-emerald-300',
    },
    {
        valor: 20,
        label: 'S/ 20',
        nombrePersonaje: 'J. M. Arguedas',
        colorClass: 'border-amber-600/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-950 dark:text-amber-200 dark:border-amber-500/35',
        badgeClass: 'bg-amber-600/15 text-amber-800 dark:text-amber-300',
    },
    {
        valor: 50,
        label: 'S/ 50',
        nombrePersonaje: 'M. Rostworowski',
        colorClass: 'border-rose-600/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-950 dark:text-rose-200 dark:border-rose-500/35',
        badgeClass: 'bg-rose-600/15 text-rose-800 dark:text-rose-300',
    },
    {
        valor: 100,
        label: 'S/ 100',
        nombrePersonaje: 'Pedro Paulet',
        colorClass: 'border-blue-600/35 bg-blue-500/10 hover:bg-blue-500/20 text-blue-950 dark:text-blue-200 dark:border-blue-500/35',
        badgeClass: 'bg-blue-600/15 text-blue-800 dark:text-blue-300',
    },
    {
        valor: 200,
        label: 'S/ 200',
        nombrePersonaje: 'Tilsa Tsuchiya',
        colorClass: 'border-purple-600/35 bg-purple-500/10 hover:bg-purple-500/20 text-purple-950 dark:text-purple-200 dark:border-purple-500/35',
        badgeClass: 'bg-purple-600/15 text-purple-800 dark:text-purple-300',
    },
];

// Monedas metálicas oficiales vigentes en Perú
const MONEDAS_PERU = [
    {
        valor: 1,
        label: 'S/ 1',
        tipo: 'Plateada',
        colorClass: 'border-zinc-300 dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700',
    },
    {
        valor: 2,
        label: 'S/ 2',
        tipo: 'Bimetálica',
        colorClass: 'border-amber-400/50 bg-gradient-to-br from-amber-50 to-zinc-100 dark:from-amber-950/40 dark:to-zinc-800 text-amber-950 dark:text-amber-200 hover:border-amber-400/80',
    },
    {
        valor: 5,
        label: 'S/ 5',
        tipo: 'Bimetálica',
        colorClass: 'border-amber-500/60 bg-gradient-to-br from-amber-100/80 to-zinc-100 dark:from-amber-900/50 dark:to-zinc-800 text-amber-950 dark:text-amber-100 hover:border-amber-500/90',
    },
];

const DEFAULT_TIPOS_DOCUMENTO: { id: string; nombre: string }[] = [
    { id: 'doc-dni', nombre: 'DNI' },
    { id: 'doc-ruc', nombre: 'RUC' },
    { id: 'doc-ce', nombre: 'Carnet de Extranjería' },
    { id: 'doc-pasaporte', nombre: 'Pasaporte' },
    { id: 'doc-sin-doc', nombre: 'Sin Documento' },
];

const DEFAULT_TIPOS_COMPROBANTE: TipoComprobantePosItem[] = [
    {
        id: 'comp-ticket',
        nombre: 'Ticket de Venta',
        serie: 'T001',
        nombreSunat: 'TICKET DE VENTA',
        correlative: 1,
    },
    {
        id: 'comp-boleta',
        nombre: 'Boleta de Venta',
        serie: 'B001',
        nombreSunat: 'BOLETA DE VENTA ELECTRÓNICA',
        correlative: 1,
    },
    {
        id: 'comp-factura',
        nombre: 'Factura',
        serie: 'F001',
        nombreSunat: 'FACTURA ELECTRÓNICA',
        correlative: 1,
    },
];

const DEFAULT_TIPOS_PAGO: { id: string; nombre: string }[] = [
    { id: 'pago-efectivo', nombre: 'Efectivo' },
    { id: 'pago-tarjeta', nombre: 'Tarjeta' },
    { id: 'pago-plin', nombre: 'PLIN' },
    { id: 'pago-yape', nombre: 'YAPE' },
    { id: 'pago-deposito', nombre: 'Deposito' },
    { id: 'pago-falta-pagar', nombre: 'Falta pagar' },
];

export default function ModalCobrarVenta({
    isOpen,
    onClose,
    cart,
    total,
    sucursal,
    cajaId,
    rucPrincipal = null,
    vendedorNombre,
    tipoDocumentos = [],
    tiposComprobante = [],
    tiposPago = [],
    recargoTarjeta = 0.05,
    onConfirmSale,
}: ModalCobrarVentaProps) {
    // Catálogo de tipos de documento (DB + respaldo)
    const documentosCatalog = useMemo(() => {
        if (tipoDocumentos && tipoDocumentos.length > 0) {
            const hasSinDoc = tipoDocumentos.some((d) =>
                d.nombre.toLowerCase().includes('sin doc')
            );
            return hasSinDoc
                ? tipoDocumentos.map((d) => ({ id: d.id, nombre: d.nombre }))
                : [
                    ...tipoDocumentos.map((d) => ({ id: d.id, nombre: d.nombre })),
                    { id: 'doc-sin-doc', nombre: 'Sin Documento' },
                ];
        }
        return DEFAULT_TIPOS_DOCUMENTO;
    }, [tipoDocumentos]);

    // Catálogo de tipos de comprobante para venta en POS (Ticket, Boleta, Factura)
    const comprobantesCatalog = useMemo(() => {
        const filtered = (tiposComprobante || []).filter(
            (c) => !c.nombre.toLowerCase().includes('liquidac')
        );
        if (filtered.length > 0) {
            return filtered;
        }
        return DEFAULT_TIPOS_COMPROBANTE;
    }, [tiposComprobante]);

    // Catálogo de tipos de pago (DB o seed por defecto)
    const pagosCatalog = useMemo(() => {
        if (tiposPago && tiposPago.length > 0) {
            return tiposPago.map((p) => ({ id: p.id, nombre: p.nombre }));
        }
        return DEFAULT_TIPOS_PAGO;
    }, [tiposPago]);

    // Defaults iniciales
    const defaultTipoDocId = useMemo(() => {
        const dni = documentosCatalog.find((d) => d.nombre.toUpperCase() === 'DNI');
        return dni?.id || documentosCatalog[0]?.id || '';
    }, [documentosCatalog]);

    const defaultTipoComprobanteId = useMemo(() => {
        const ticketOrBoleta =
            comprobantesCatalog.find((c) => c.nombre.toLowerCase().includes('ticket')) ||
            comprobantesCatalog.find((c) => c.nombre.toLowerCase().includes('boleta'));
        return ticketOrBoleta?.id || comprobantesCatalog[0]?.id || '';
    }, [comprobantesCatalog]);

    const defaultTipoPagoId = useMemo(() => {
        const efectivo = pagosCatalog.find((p) => p.nombre.toLowerCase() === 'efectivo');
        return efectivo?.id || pagosCatalog[0]?.id || '';
    }, [pagosCatalog]);

    const defaultFormValues = useMemo<CheckoutFormValues>(
        () => ({
            tipoComprobanteId: defaultTipoComprobanteId,
            tipoPagoId: defaultTipoPagoId,
            tipoDocumentoId: defaultTipoDocId,
            numeroDocumento: '',
            clienteNombre: '',
            clienteDireccion: '',
            clienteTelefono: '',
            discountInput: '',
            montoRecibidoInput: '',
        }),
        [defaultTipoComprobanteId, defaultTipoPagoId, defaultTipoDocId]
    );

    // Formulario gestionado con React Hook Form + Zod
    const {
        control,
        register,
        handleSubmit,
        setValue,
        setError,
        clearErrors,
        reset,
        formState: { errors },
    } = useForm<CheckoutFormInput, unknown, CheckoutFormValues>({
        resolver: zodResolver(checkoutFormSchema),
        defaultValues: defaultFormValues,
    });

    const watchedValues = useWatch({ control });
    const selectedTipoDocId = watchedValues.tipoDocumentoId ?? defaultTipoDocId;
    const numeroDocumento = watchedValues.numeroDocumento ?? '';
    const clienteNombre = watchedValues.clienteNombre ?? '';
    const clienteDireccion = watchedValues.clienteDireccion ?? '';
    const clienteTelefono = watchedValues.clienteTelefono ?? '';
    const selectedTipoComprobanteId = watchedValues.tipoComprobanteId ?? defaultTipoComprobanteId;
    const selectedTipoPagoId = watchedValues.tipoPagoId ?? defaultTipoPagoId;
    const montoRecibidoInput = watchedValues.montoRecibidoInput ?? '';
    const discountInput = watchedValues.discountInput ?? '';

    // Estados de UI auxiliares (efectos visuales, búsqueda de documento y panel colapsable)
    const [isExactAmountSelected, setIsExactAmountSelected] = useState<boolean>(false);
    const [isPulsing, setIsPulsing] = useState<boolean>(false);
    const [isSearchingDoc, setIsSearchingDoc] = useState<boolean>(false);
    const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Estados de UI del descuento inteligente (colapsable)
    const [isDiscountOpen, setIsDiscountOpen] = useState<boolean>(false);
    const [discountMode, setDiscountMode] = useState<DiscountMode>('percent');

    // Efecto visual suave de pulso luminoso al ingresar o cambiar el monto (sin vibración)
    const triggerAmountPulse = () => {
        if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
        setIsPulsing(true);
        pulseTimerRef.current = setTimeout(() => setIsPulsing(false), 220);
    };

    useEffect(() => {
        return () => {
            if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
        };
    }, []);

    // Estado del ticket generado tras cobrar (y si la venta se registró sin comprobante por "Falta pagar")
    const [generatedTicket, setGeneratedTicket] = useState<TicketGeneratedData | null>(null);
    const [generatedSinComprobante, setGeneratedSinComprobante] = useState<boolean>(false);
    const [generatedSaldoPendiente, setGeneratedSaldoPendiente] = useState<number>(0);
    const [whatsappPhoneInput, setWhatsappPhoneInput] = useState<string>('');
    const submittedCartRef = useRef<CartCheckoutItem[]>([]);

    const { execute: executeNewVenta, status: ventaStatus } = useAction(newVentaAction, {
        onSuccess: ({ data }) => {
            if (data?.ok && data.data) {
                const res = data.data;
                const fecha = new Date(res.fechaIso);
                const fechaEmision = fecha.toLocaleDateString('es-PE', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                });
                const horaEmision = fecha.toLocaleTimeString('es-PE', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                });

                const ticketFinal: TicketGeneratedData = {
                    numeroTicket: res.numeroComprobante ?? 'SIN COMPROBANTE',
                    fechaEmision,
                    horaEmision,
                    tipoComprobanteNombre: res.tipoComprobanteNombre,
                    tipoComprobanteSunat: res.tipoComprobanteSunat,
                    serie: res.serie ?? '-',
                    correlativo: res.correlativo ?? '-',
                    tipoDocumentoNombre: res.tipoDocumentoNombre,
                    numeroDocumento: res.numeroDocumento,
                    clienteNombre: res.clienteNombre,
                    clienteDireccion: res.clienteDireccion,
                    clienteTelefono: res.clienteTelefono,
                    items: submittedCartRef.current,
                    subtotalBruto: res.descuento > 0 ? res.subTotal : undefined,
                    descuento: res.descuento > 0 ? res.descuento : undefined,
                    descuentoPorcentaje:
                        res.descuento > 0 && res.subTotal > 0
                            ? Number(((res.descuento / res.subTotal) * 100).toFixed(2))
                            : undefined,
                    opGravada: res.opGravada,
                    igv: res.igv,
                    total: res.total,
                    montoRecibido: res.montoRecibido,
                    vuelto: res.vuelto,
                    sucursal,
                    rucPrincipal,
                    vendedorNombre,
                    tipoPagoNombre: res.tipoPagoNombre,
                    tipoPagoId: res.tipoPagoId,
                    recargoTarjeta: res.recargo > 0 ? res.porcentajeRecargo : undefined,
                    montoRecargo: res.recargo > 0 ? res.recargo : undefined,
                };

                setGeneratedSinComprobante(Boolean(res.sinComprobante));
                setGeneratedSaldoPendiente(res.saldoPendiente);
                setWhatsappPhoneInput(res.clienteTelefono ?? '');
                setGeneratedTicket(ticketFinal);
                onConfirmSale(ticketFinal);
                toast.success(data.msg);
            } else {
                toast.error(data?.msg || 'No se pudo registrar la venta.');
            }
        },
        onError: ({ error }) => {
            const validationErrors = error.validationErrors as Record<string, unknown> | undefined;
            let firstValidationMsg: string | null = null;
            if (validationErrors) {
                for (const val of Object.values(validationErrors)) {
                    if (Array.isArray(val) && typeof val[0] === 'string') {
                        firstValidationMsg = val[0];
                        break;
                    }
                    if (
                        val &&
                        typeof val === 'object' &&
                        '_errors' in val &&
                        Array.isArray((val as { _errors?: unknown[] })._errors) &&
                        typeof (val as { _errors: unknown[] })._errors[0] === 'string'
                    ) {
                        firstValidationMsg = (val as { _errors: string[] })._errors[0];
                        break;
                    }
                }
            }
            toast.error(
                firstValidationMsg || error.serverError || 'Error inesperado al registrar la venta.'
            );
        },
    });

    const isSubmitting = ventaStatus === 'executing';

    const handleCloseModal = () => {
        if (isSubmitting) return;
        reset(defaultFormValues);
        setIsExactAmountSelected(false);
        setIsDiscountOpen(false);
        setDiscountMode('percent');
        setGeneratedTicket(null);
        setGeneratedSinComprobante(false);
        setGeneratedSaldoPendiente(0);
        setWhatsappPhoneInput('');
        setIsSearchingDoc(false);
        onClose();
    };

    // Cerrar con tecla Escape
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !isSubmitting) {
                handleCloseModal();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, isSubmitting]);

    const selectedTipoDoc = useMemo(
        () => documentosCatalog.find((d) => d.id === selectedTipoDocId) || documentosCatalog[0],
        [documentosCatalog, selectedTipoDocId]
    );

    const selectedComprobante = useMemo(
        () => comprobantesCatalog.find((c) => c.id === selectedTipoComprobanteId) || comprobantesCatalog[0],
        [comprobantesCatalog, selectedTipoComprobanteId]
    );

    const selectedTipoPago = useMemo(
        () => pagosCatalog.find((p) => p.id === selectedTipoPagoId) || pagosCatalog[0],
        [pagosCatalog, selectedTipoPagoId]
    );

    const pagoNombreLower = (selectedTipoPago?.nombre || '').toLowerCase();
    const isFaltaPagar = useMemo(() => {
        return pagoNombreLower.includes('falta pagar') || pagoNombreLower.includes('credito') || pagoNombreLower.includes('crédito');
    }, [pagoNombreLower]);

    const isTarjeta = useMemo(() => {
        return pagoNombreLower.includes('tarjeta');
    }, [pagoNombreLower]);

    const isYapePlin = useMemo(() => {
        return pagoNombreLower.includes('yape') || pagoNombreLower.includes('plin');
    }, [pagoNombreLower]);

    const isDeposito = useMemo(() => {
        return pagoNombreLower.includes('deposito') || pagoNombreLower.includes('transferencia');
    }, [pagoNombreLower]);

    const isEfectivo = useMemo(() => {
        return !isTarjeta && !isYapePlin && !isDeposito && !isFaltaPagar;
    }, [isTarjeta, isYapePlin, isDeposito, isFaltaPagar]);

    // 1. Cálculo inteligente de descuento (Porcentaje, Monto Fijo o Precio Final) aplicado al total de productos
    const montoDescuento = useMemo(() => {
        if (total <= 0 || !discountInput.trim()) return 0;
        const parsed = parseFloat(discountInput);
        if (!Number.isFinite(parsed) || parsed < 0) return 0;

        let computed = 0;
        if (discountMode === 'percent') {
            computed = (total * Math.min(parsed, 100)) / 100;
        } else if (discountMode === 'amount') {
            computed = Math.min(parsed, total);
        } else {
            // Modo 'finalPrice': el cajero escribe el precio cerrado deseado (ej. 50)
            if (parsed >= total) return 0;
            computed = total - Math.max(0, parsed);
        }
        return Number(Math.min(Math.max(0, computed), total).toFixed(2));
    }, [total, discountInput, discountMode]);

    const descuentoPorcentaje = useMemo(() => {
        if (total <= 0 || montoDescuento <= 0) return 0;
        return Number(((montoDescuento / total) * 100).toFixed(2));
    }, [total, montoDescuento]);

    const subtotalNeto = useMemo(() => {
        return Number(Math.max(0, total - montoDescuento).toFixed(2));
    }, [total, montoDescuento]);

    // 2. Recargo por tarjeta calculado sobre el importe neto (después del descuento)
    const porcentajeRecargo = recargoTarjeta;
    const montoRecargo = useMemo(() => {
        if (!isTarjeta || subtotalNeto <= 0) return 0;
        return Number((subtotalNeto * porcentajeRecargo).toFixed(2));
    }, [isTarjeta, subtotalNeto, porcentajeRecargo]);

    const totalFinal = useMemo(() => {
        return Number((subtotalNeto + montoRecargo).toFixed(2));
    }, [subtotalNeto, montoRecargo]);

    // Atajos dinámicos de redondeo inteligente según el total actual
    const smartRoundingSuggestions = useMemo(() => {
        if (total <= 0) return [];
        const suggestions: { targetPrice: number; ahorro: number; label: string }[] = [];
        const seen = new Set<number>();
        const maxSuggestionDiscount = Number((total * 0.15).toFixed(2));

        const tryPush = (targetPrice: number, label: string) => {
            if (targetPrice <= 0 || targetPrice >= total || seen.has(targetPrice)) return;
            const ahorro = Number((total - targetPrice).toFixed(2));
            if (ahorro <= 0 || ahorro > maxSuggestionDiscount + 0.001) return;
            seen.add(targetPrice);
            suggestions.push({ targetPrice, ahorro, label });
        };

        // 1. Quitar céntimos (ej. 53.70 -> 53.00)
        const floorInt = Math.floor(total);
        if (total - floorInt >= 0.01) {
            tryPush(floorInt, `Sin céntimos (S/ ${floorInt.toFixed(0)})`);
        }

        // 2. Redondeo a múltiplo de 5 inferior (ej. 53.70 -> 50, 58 -> 55)
        const floor5 = Math.floor((total - 0.01) / 5) * 5;
        if (floor5 > 0 && floor5 !== floorInt) {
            tryPush(floor5, `Dejar en S/ ${floor5}`);
        }

        // 3. Redondeo a múltiplo de 10 inferior (ej. 128 -> 120)
        const floor10 = Math.floor((total - 0.01) / 10) * 10;
        if (floor10 > 0 && floor10 !== floor5 && floor10 !== floorInt) {
            tryPush(floor10, `Dejar en S/ ${floor10}`);
        }

        return suggestions.slice(0, 3);
    }, [total]);

    // Si el cajero había fijado "Monto Exacto", el monto mostrado se mantiene sincronizado automáticamente con totalFinal
    const effectiveMontoRecibidoInput = isExactAmountSelected && totalFinal > 0
        ? totalFinal.toFixed(2)
        : montoRecibidoInput;

    // Billetes sugeridos de pago rápido (Quick Cash): ej. si total es 38, sugiere 50 y 100
    const suggestedCashBills = useMemo(() => {
        if (!isEfectivo || totalFinal <= 0) return [];
        const denominations = [10, 20, 50, 100, 200];
        const higher = denominations.filter((d) => d > totalFinal);
        return higher.slice(0, 2);
    }, [isEfectivo, totalFinal]);

    const docNameUpper = (selectedTipoDoc?.nombre || '').toUpperCase();
    const isDni = docNameUpper === 'DNI';
    const isRuc = docNameUpper === 'RUC';
    const isSinDoc = docNameUpper.includes('SIN DOC');

    // El input NO tiene valor por defecto: el usuario debe ingresar lo que recibe
    const hasEnteredAmount = effectiveMontoRecibidoInput.trim() !== '';

    const montoRecibido = useMemo(() => {
        if (!hasEnteredAmount) return 0;
        const parsed = parseFloat(effectiveMontoRecibidoInput);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    }, [hasEnteredAmount, effectiveMontoRecibidoInput]);

    const isFullyPaid = useMemo(() => {
        return hasEnteredAmount && montoRecibido >= totalFinal;
    }, [hasEnteredAmount, montoRecibido, totalFinal]);

    const vuelto = useMemo(() => {
        if (!hasEnteredAmount) return 0;
        return Math.max(0, Number((montoRecibido - totalFinal).toFixed(2)));
    }, [hasEnteredAmount, montoRecibido, totalFinal]);

    const faltante = useMemo(() => {
        if (!hasEnteredAmount) return totalFinal;
        return Math.max(0, Number((totalFinal - montoRecibido).toFixed(2)));
    }, [hasEnteredAmount, montoRecibido, totalFinal]);

    // Desglose SUNAT (IGV 18% incluido en el importe neto con descuento)
    const opGravada = useMemo(() => {
        if (subtotalNeto <= 0) return 0;
        return Number((subtotalNeto / 1.18).toFixed(2));
    }, [subtotalNeto]);

    const igvCalculado = useMemo(() => {
        if (subtotalNeto <= 0) return 0;
        return Number((subtotalNeto - opGravada).toFixed(2));
    }, [subtotalNeto, opGravada]);

    // Cambio de modo de descuento convirtiendo automáticamente el valor actual
    const handleSwitchDiscountMode = (nextMode: DiscountMode) => {
        if (nextMode === discountMode) return;
        if (montoDescuento > 0) {
            if (nextMode === 'percent') {
                setValue('discountInput', descuentoPorcentaje.toString(), { shouldDirty: true });
            } else if (nextMode === 'amount') {
                setValue('discountInput', montoDescuento.toFixed(2), { shouldDirty: true });
            } else {
                setValue('discountInput', subtotalNeto.toFixed(2), { shouldDirty: true });
            }
        } else {
            setValue('discountInput', '', { shouldDirty: true });
        }
        setDiscountMode(nextMode);
    };

    const handleApplyPercentPreset = (pct: number) => {
        setDiscountMode('percent');
        setValue('discountInput', String(pct), { shouldDirty: true });
    };

    const handleApplyRoundingPreset = (targetPrice: number) => {
        setDiscountMode('finalPrice');
        setValue('discountInput', targetPrice.toFixed(2), { shouldDirty: true });
    };

    const handleClearDiscount = () => {
        setValue('discountInput', '', { shouldDirty: true });
    };

    // Correlativo estimado para vista previa (8 dígitos; el servidor asigna el definitivo atómicamente)
    const previewCorrelativo = useMemo(() => {
        const base = (selectedComprobante?.correlative ?? 0) + 1;
        return String(base).padStart(8, '0');
    }, [selectedComprobante]);

    const previewSerie = useMemo(() => {
        if (selectedComprobante?.serie) return selectedComprobante.serie;
        const nameLower = (selectedComprobante?.nombre || '').toLowerCase();
        if (nameLower.includes('factura')) return 'F001';
        if (nameLower.includes('boleta')) return 'B001';
        return 'T001';
    }, [selectedComprobante]);

    // Al cambiar tipo de comprobante a Factura, sugerir RUC automáticamente
    const handleComprobanteChange = (newCompId: string) => {
        setValue('tipoComprobanteId', newCompId, { shouldDirty: true, shouldValidate: true });
        clearErrors('numeroDocumento');
        const comp = comprobantesCatalog.find((c) => c.id === newCompId);
        if (comp && comp.nombre.toLowerCase().includes('factura')) {
            const rucDoc = documentosCatalog.find((d) => d.nombre.toUpperCase() === 'RUC');
            if (rucDoc) {
                setValue('tipoDocumentoId', rucDoc.id, { shouldDirty: true });
            }
        }
    };

    // Al cambiar tipo de pago: NO se agrega ningún valor por defecto al monto recibido
    const handleTipoPagoChange = (newPagoId: string) => {
        setValue('tipoPagoId', newPagoId, { shouldDirty: true, shouldValidate: true });
        clearErrors(['montoRecibidoInput', 'numeroDocumento']);
    };

    // Fijar pago directo con un billete (ej. el cliente entregó un billete de 50 o 100)
    const handlePayWithBill = (billValue: number) => {
        setIsExactAmountSelected(false);
        setValue('montoRecibidoInput', billValue.toFixed(2), { shouldDirty: true, shouldValidate: true });
        clearErrors('montoRecibidoInput');
        triggerAmountPulse();
    };

    // Sumar denominación (billete o moneda)
    const handleAddDenominacion = (valor: number) => {
        setIsExactAmountSelected(false);
        const actual = parseFloat(effectiveMontoRecibidoInput) || 0;
        const nuevoMonto = actual === 0 ? valor : Number((actual + valor).toFixed(2));
        setValue('montoRecibidoInput', nuevoMonto.toFixed(2), { shouldDirty: true, shouldValidate: true });
        clearErrors('montoRecibidoInput');
        triggerAmountPulse();
    };

    const handleSetExactAmount = () => {
        setIsExactAmountSelected(true);
        setValue('montoRecibidoInput', totalFinal.toFixed(2), { shouldDirty: true, shouldValidate: true });
        clearErrors('montoRecibidoInput');
        triggerAmountPulse();
    };

    const handleClearAmount = () => {
        setIsExactAmountSelected(false);
        setValue('montoRecibidoInput', '', { shouldDirty: true });
        clearErrors('montoRecibidoInput');
    };

    // Consulta opcional DNI / RUC
    const handleSearchCustomerDoc = async () => {
        const cleanDoc = numeroDocumento.trim();
        if (!cleanDoc) {
            toast.warning('Ingresa un número de documento para buscar');
            return;
        }
        if (isDni && cleanDoc.length !== 8) {
            setError('numeroDocumento', { message: 'El DNI debe tener 8 dígitos' });
            toast.error('El DNI debe tener 8 dígitos');
            return;
        }
        if (isRuc && cleanDoc.length !== 11) {
            setError('numeroDocumento', { message: 'El RUC debe tener 11 dígitos' });
            toast.error('El RUC debe tener 11 dígitos');
            return;
        }

        clearErrors('numeroDocumento');
        setIsSearchingDoc(true);
        try {
            if (isRuc) {
                const res = await getRucBusiness(cleanDoc);
                if (res?.ok && res.data) {
                    setValue('clienteNombre', res.data.name || '', { shouldDirty: true });
                    setValue('clienteDireccion', res.data.address?.trim() || '', { shouldDirty: true });
                    toast.success('Datos de RUC obtenidos correctamente');
                } else {
                    toast.error(res?.msg || 'No se encontraron datos para el RUC ingresado');
                }
            } else if (isDni) {
                const res = await getInfoDocumento(selectedTipoDocId, cleanDoc);
                if (res?.ok && res.data && 'nombres' in res.data) {
                    const nombreCompleto = `${res.data.nombres} ${res.data.apellidos}`.trim();
                    setValue('clienteNombre', nombreCompleto, { shouldDirty: true });
                    toast.success('Datos de DNI obtenidos correctamente');
                } else {
                    toast.error(res?.msg || 'No se pudo consultar el DNI; puedes ingresar el nombre manualmente');
                }
            }
        } catch {
            toast.error('No se pudo conectar al servicio de consulta');
        } finally {
            setIsSearchingDoc(false);
        }
    };

    // Construir objeto de datos del ticket actual (para vista previa y para el ticket emitido)
    const currentTicketData: TicketGeneratedData = useMemo(() => {
        if (generatedTicket) return generatedTicket;

        const now = new Date();
        const fechaEmision = now.toLocaleDateString('es-PE', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
        const horaEmision = now.toLocaleTimeString('es-PE', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        });

        const compSunat =
            selectedComprobante?.nombreSunat ||
            (selectedComprobante?.nombre.toLowerCase().includes('factura')
                ? 'FACTURA ELECTRÓNICA'
                : selectedComprobante?.nombre.toLowerCase().includes('boleta')
                    ? 'BOLETA DE VENTA ELECTRÓNICA'
                    : 'TICKET DE VENTA');

        return {
            numeroTicket: `${previewSerie}-${previewCorrelativo}`,
            fechaEmision,
            horaEmision,
            tipoComprobanteNombre: selectedComprobante?.nombre || 'Ticket de Venta',
            tipoComprobanteSunat: compSunat,
            serie: previewSerie,
            correlativo: previewCorrelativo,
            tipoDocumentoNombre: selectedTipoDoc?.nombre || 'DNI',
            numeroDocumento: isSinDoc ? '00000000' : numeroDocumento.trim() || '00000000',
            clienteNombre: clienteNombre.trim() || 'CLIENTE VARIOS',
            clienteDireccion: clienteDireccion.trim() || undefined,
            clienteTelefono: clienteTelefono.trim() || undefined,
            items: cart,
            subtotalBruto: montoDescuento > 0 ? total : undefined,
            descuento: montoDescuento > 0 ? montoDescuento : undefined,
            descuentoPorcentaje: montoDescuento > 0 ? descuentoPorcentaje : undefined,
            opGravada,
            igv: igvCalculado,
            total: totalFinal,
            montoRecibido,
            vuelto,
            sucursal,
            rucPrincipal,
            vendedorNombre,
            tipoPagoNombre: selectedTipoPago?.nombre || 'Efectivo',
            tipoPagoId: selectedTipoPago?.id,
            recargoTarjeta: isTarjeta ? porcentajeRecargo : undefined,
            montoRecargo: isTarjeta ? montoRecargo : undefined,
        };
    }, [
        generatedTicket,
        selectedComprobante,
        selectedTipoPago,
        previewSerie,
        previewCorrelativo,
        selectedTipoDoc,
        isSinDoc,
        numeroDocumento,
        clienteNombre,
        clienteDireccion,
        clienteTelefono,
        cart,
        total,
        montoDescuento,
        descuentoPorcentaje,
        opGravada,
        igvCalculado,
        totalFinal,
        isTarjeta,
        porcentajeRecargo,
        montoRecargo,
        montoRecibido,
        vuelto,
        sucursal,
        rucPrincipal,
        vendedorNombre,
    ]);

    // Confirmar el cobro ejecutando el Server Action vía React Hook Form handleSubmit
    const onSubmitVenta = (formValues: CheckoutFormValues) => {
        if (isSubmitting) return;

        if (cart.length === 0) {
            toast.error('El carrito está vacío');
            return;
        }

        if (!isFaltaPagar && !selectedComprobante?.id) {
            toast.error('Selecciona un tipo de comprobante válido');
            return;
        }

        if (!selectedTipoPago?.id) {
            setError('tipoPagoId', { message: 'Selecciona un método de pago válido' });
            toast.error('Selecciona un método de pago válido');
            return;
        }

        const cleanDoc = (formValues.numeroDocumento || '').trim();
        const isFactura = !isFaltaPagar && (selectedComprobante?.nombre || '').toLowerCase().includes('factura');

        if (isFactura && (!cleanDoc || (isRuc && cleanDoc.length !== 11))) {
            const msg = 'Para emitir Factura debes ingresar un número de RUC válido (11 dígitos)';
            setError('numeroDocumento', { message: msg });
            toast.error(msg);
            return;
        }

        if (!isSinDoc && isDni && cleanDoc.length > 0 && cleanDoc.length !== 8) {
            const msg = 'El número de DNI debe contener 8 dígitos';
            setError('numeroDocumento', { message: msg });
            toast.error(msg);
            return;
        }

        if (!isFaltaPagar && (!hasEnteredAmount || montoRecibido < totalFinal)) {
            const msg = !hasEnteredAmount
                ? 'Ingresa el monto recibido para registrar el cobro'
                : `El monto recibido (S/ ${montoRecibido.toFixed(2)}) es menor al total a cobrar (S/ ${totalFinal.toFixed(2)})`;
            setError('montoRecibidoInput', { message: msg });
            toast.error(msg);
            return;
        }

        clearErrors();
        submittedCartRef.current = [...cart];

        executeNewVenta({
            sucursalId: sucursal.id,
            cajaId,
            tipoComprobanteId: isFaltaPagar ? null : selectedComprobante?.id ?? null,
            tipoPagoId: selectedTipoPago.id,
            tipoDocumentoId: isSinDoc ? null : selectedTipoDoc?.id ?? null,
            numeroDocumento: isSinDoc ? '00000000' : cleanDoc || '00000000',
            clienteNombre: (formValues.clienteNombre || '').trim() || 'CLIENTE VARIOS',
            clienteDireccion: (formValues.clienteDireccion || '').trim() || undefined,
            clienteTelefono: (formValues.clienteTelefono || '').trim() || undefined,
            descuento: montoDescuento,
            montoRecibido,
            items: cart.map((item) => ({
                productoId: item.productoId,
                cantidad: item.cantidad,
            })),
        });
    };

    const onInvalidVenta = (formErrors: FieldErrors<CheckoutFormInput>) => {
        const firstMsg = Object.values(formErrors).find((err) => typeof err?.message === 'string')?.message;
        if (firstMsg) {
            toast.error(firstMsg);
        }
    };

    if (!isOpen) return null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-modal-title"
            onClick={(e) => {
                if (e.target === e.currentTarget) handleCloseModal();
            }}
        >
            <div className="relative w-full max-w-5xl max-h-[94vh] overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl flex flex-col animate-in zoom-in-95 duration-150">
                {/* Cabecera del Modal */}
                <div className="flex items-center justify-between px-5 py-3.5 border-b bg-muted/20 shrink-0">
                    <div className="flex items-center gap-2.5">
                        <div className="rounded-lg p-2 bg-primary/10 text-primary">
                            <CoinsIcon className="size-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h2 id="checkout-modal-title" className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                                    {generatedTicket
                                        ? generatedSinComprobante
                                            ? 'Venta Registrada (Pendiente de Pago)'
                                            : 'Comprobante Emitido'
                                        : isFaltaPagar
                                            ? 'Registrar Venta Pendiente de Pago'
                                            : 'Cobrar Venta y Emitir Comprobante'}
                                </h2>
                                <Badge variant="outline" className="font-mono text-[11px]">
                                    {(generatedTicket && generatedSinComprobante) || (!generatedTicket && isFaltaPagar)
                                        ? 'SIN COMPROBANTE'
                                        : currentTicketData.numeroTicket}
                                </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground">
                                Sucursal: <strong className="text-foreground">{sucursal.nombre}</strong> • {currentTicketData.items.reduce((a, b) => a + b.cantidad, 0)} {currentTicketData.items.reduce((a, b) => a + b.cantidad, 0) === 1 ? 'artículo' : 'artículos'}
                            </p>
                        </div>
                    </div>

                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        disabled={isSubmitting}
                        onClick={handleCloseModal}
                        className="size-8 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
                        aria-label="Cerrar ventana de cobro"
                    >
                        <XIcon className="size-4" />
                    </Button>
                </div>

                {/* Cuerpo Principal Scrollable */}
                <div className="overflow-y-auto p-4 sm:p-6 flex-1">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        {/* Columna Izquierda (7 cols): Formulario de Cobro, Documento, Comprobante y Botonera de Soles */}
                        <div className="lg:col-span-7 space-y-5">
                            {generatedTicket ? (
                                /* Vista de Confirmación Exitosa tras cobrar */
                                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 sm:p-6 space-y-5">
                                    <div className="flex items-start gap-3.5">
                                        <div className="rounded-full bg-emerald-500/15 p-3 text-emerald-600 dark:text-emerald-400 shrink-0">
                                            <CheckCircle2Icon className="size-7" />
                                        </div>
                                        <div className="space-y-1">
                                            <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[11px]">
                                                {generatedSinComprobante
                                                    ? 'Venta Pendiente Registrada'
                                                    : 'Venta Cobrada con Éxito'}
                                            </Badge>
                                            <h3 className="text-xl font-bold text-foreground">
                                                {generatedSinComprobante
                                                    ? 'Venta Registrada sin Comprobante'
                                                    : generatedTicket.tipoComprobanteSunat}
                                            </h3>
                                            <p className="text-xs text-muted-foreground">
                                                {generatedSinComprobante ? (
                                                    <>
                                                        Registrada el {generatedTicket.fechaEmision} a las {generatedTicket.horaEmision} • El comprobante se emitirá al completar el pago.
                                                    </>
                                                ) : (
                                                    <>
                                                        Serie y correlativo: <strong className="font-mono text-foreground">{generatedTicket.numeroTicket}</strong> • Emitido el {generatedTicket.fechaEmision} a las {generatedTicket.horaEmision}
                                                    </>
                                                )}
                                            </p>
                                        </div>
                                    </div>

                                    {/* Resumen de Monto Cobrado y Vuelto / Saldo Pendiente */}
                                    <div className="grid grid-cols-3 gap-3 rounded-xl border bg-card p-4">
                                        <div>
                                            <span className="text-[11px] font-medium text-muted-foreground block">
                                                {generatedSinComprobante ? 'Total Venta' : 'Total Cobrado'}
                                            </span>
                                            <span className="text-lg font-extrabold font-mono text-foreground">
                                                S/ {generatedTicket.total.toFixed(2)}
                                            </span>
                                        </div>
                                        <div className="border-x px-3">
                                            <span className="text-[11px] font-medium text-muted-foreground block">
                                                {generatedSinComprobante ? 'Adelanto Recibido' : 'Monto Recibido'}
                                            </span>
                                            <span className="text-lg font-bold font-mono text-foreground">
                                                S/ {generatedTicket.montoRecibido.toFixed(2)}
                                            </span>
                                        </div>
                                        <div className="pl-1">
                                            {generatedSinComprobante ? (
                                                <>
                                                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 block">
                                                        Saldo Pendiente
                                                    </span>
                                                    <span className="text-xl font-extrabold font-mono text-amber-600 dark:text-amber-400">
                                                        S/ {generatedSaldoPendiente.toFixed(2)}
                                                    </span>
                                                </>
                                            ) : (
                                                <>
                                                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 block">
                                                        Vuelto a Entregar
                                                    </span>
                                                    <span className="text-xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                                                        S/ {generatedTicket.vuelto.toFixed(2)}
                                                    </span>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    {/* Datos del cliente en el comprobante */}
                                    <div className="rounded-xl border bg-card/80 p-3.5 text-xs space-y-1.5">
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">Cliente:</span>
                                            <strong className="text-foreground font-semibold">{generatedTicket.clienteNombre}</strong>
                                        </div>
                                        {generatedTicket.clienteTelefono && (
                                            <div className="flex justify-between">
                                                <span className="text-muted-foreground">Teléfono / WhatsApp:</span>
                                                <span className="font-mono text-foreground">{generatedTicket.clienteTelefono}</span>
                                            </div>
                                        )}
                                        {generatedTicket.clienteDireccion && (
                                            <div className="flex justify-between gap-2">
                                                <span className="text-muted-foreground shrink-0">Dirección:</span>
                                                <span className="text-foreground text-right truncate">{generatedTicket.clienteDireccion}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">{generatedTicket.tipoDocumentoNombre}:</span>
                                            <span className="font-mono text-foreground">{generatedTicket.numeroDocumento}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">Comprobante:</span>
                                            <span className="font-semibold text-foreground">
                                                {generatedSinComprobante
                                                    ? 'Sin comprobante (Pendiente de pago)'
                                                    : `${generatedTicket.tipoComprobanteNombre} (${generatedTicket.numeroTicket})`}
                                            </span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-muted-foreground">Método de Pago:</span>
                                            <strong className="text-foreground font-semibold uppercase">{generatedTicket.tipoPagoNombre || 'Efectivo'}</strong>
                                        </div>
                                        {generatedTicket.descuento !== undefined && generatedTicket.descuento > 0 && (
                                            <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                                                <span>Descuento Aplicado:</span>
                                                <strong className="font-mono font-bold">
                                                    - S/ {generatedTicket.descuento.toFixed(2)}
                                                    {generatedTicket.descuentoPorcentaje ? ` (${generatedTicket.descuentoPorcentaje.toFixed(1)}%)` : ''}
                                                </strong>
                                            </div>
                                        )}
                                    </div>

                                    {/* Acciones principales del comprobante (solo cuando se emitió comprobante) */}
                                    {!generatedSinComprobante && (
                                        <div className="space-y-3 pt-1">
                                            {/* Envío del Ticket / Boleta / Factura por WhatsApp */}
                                            <div className="rounded-xl border border-emerald-500/30 bg-card p-3.5 space-y-2.5">
                                                <div className="flex items-center justify-between gap-2">
                                                    <Label
                                                        htmlFor="input-whatsapp-post-venta"
                                                        className="text-xs font-semibold flex items-center gap-1.5 text-foreground"
                                                    >
                                                        <MessageCircleIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
                                                        <span>Enviar {generatedTicket.tipoComprobanteNombre} por WhatsApp</span>
                                                    </Label>
                                                    <span className="text-[10px] text-muted-foreground font-mono">
                                                        Perú (+51)
                                                    </span>
                                                </div>
                                                <div className="flex flex-col sm:flex-row gap-2">
                                                    <div className="relative flex-1">
                                                        <PhoneIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
                                                        <Input
                                                            id="input-whatsapp-post-venta"
                                                            type="tel"
                                                            value={whatsappPhoneInput}
                                                            onChange={(e) => setWhatsappPhoneInput(e.target.value)}
                                                            placeholder="Ej: 987654321"
                                                            maxLength={20}
                                                            className="h-10 pl-8 font-mono text-xs"
                                                        />
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        disabled={!normalizeWhatsAppPhone(whatsappPhoneInput)}
                                                        onClick={() => sendTicketWhatsApp(generatedTicket, whatsappPhoneInput)}
                                                        className="h-10 gap-2 font-bold cursor-pointer bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                                                    >
                                                        <MessageCircleIcon className="size-4" />
                                                        <span>Enviar por WhatsApp</span>
                                                    </Button>
                                                </div>
                                                <p className="text-[11px] text-muted-foreground">
                                                    {normalizeWhatsAppPhone(whatsappPhoneInput)
                                                        ? `Listo para enviar el comprobante ${generatedTicket.numeroTicket} al WhatsApp +${normalizeWhatsAppPhone(whatsappPhoneInput)}.`
                                                        : 'Ingresa el número celular del cliente (9 dígitos) para habilitar el envío por WhatsApp.'}
                                                </p>
                                            </div>

                                            <div className="flex flex-col sm:flex-row gap-2.5">
                                                <Button
                                                    type="button"
                                                    size="lg"
                                                    onClick={() => downloadTicketImage(generatedTicket)}
                                                    className="flex-1 font-bold gap-2 cursor-pointer"
                                                >
                                                    <DownloadIcon className="size-4" />
                                                    <span>Descargar Comprobante (Ticket)</span>
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="lg"
                                                    onClick={() => printTicket(generatedTicket)}
                                                    className="gap-2 cursor-pointer"
                                                >
                                                    <PrinterIcon className="size-4" />
                                                    <span>Imprimir Ticket</span>
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <form
                                    id="pos-checkout-form"
                                    onSubmit={(e) => {
                                        void handleSubmit(onSubmitVenta, onInvalidVenta)(e);
                                    }}
                                    className="space-y-4"
                                >
                                    {/* 1. Selección de Tipo de Comprobante y Datos del Cliente */}
                                    <div className="rounded-xl border bg-card p-4 space-y-3.5 shadow-2xs">
                                        <div className="flex items-center justify-between border-b pb-2.5">
                                            <div className="flex items-center gap-2">
                                                <FileTextIcon className="size-4 text-primary" />
                                                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                                                    1. Comprobante, Método de Pago y Cliente
                                                </h3>
                                            </div>
                                            <span className="text-[11px] font-mono text-muted-foreground">
                                                {isFaltaPagar ? (
                                                    <strong className="text-amber-700 dark:text-amber-400">Sin comprobante</strong>
                                                ) : (
                                                    <>
                                                        Serie: <strong className="text-foreground">{previewSerie}</strong>
                                                    </>
                                                )}
                                            </span>
                                        </div>

                                        {/* Fila 1: Tipo de Comprobante y Tipo de Pago */}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            {/* Select: Tipo de Comprobante */}
                                            <div className="space-y-1.5">
                                                <Label htmlFor="select-tipo-comprobante" className="text-xs font-semibold">
                                                    Tipo de Comprobante
                                                </Label>
                                                <Controller
                                                    control={control}
                                                    name="tipoComprobanteId"
                                                    render={({ field }) => (
                                                        <select
                                                            id="select-tipo-comprobante"
                                                            disabled={isFaltaPagar}
                                                            name={field.name}
                                                            ref={field.ref}
                                                            onBlur={field.onBlur}
                                                            value={isFaltaPagar ? '' : (field.value ?? '')}
                                                            onChange={(e) => handleComprobanteChange(e.target.value)}
                                                            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                                                        >
                                                            {isFaltaPagar ? (
                                                                <option value="">No se emite comprobante (Falta pagar)</option>
                                                            ) : (
                                                                comprobantesCatalog.map((comp) => (
                                                                    <option key={comp.id} value={comp.id}>
                                                                        {comp.nombre} ({comp.serie})
                                                                    </option>
                                                                ))
                                                            )}
                                                        </select>
                                                    )}
                                                />
                                            </div>

                                            {/* Select: Tipo de Pago */}
                                            <div className="space-y-1.5">
                                                <div className="flex items-center justify-between">
                                                    <Label htmlFor="select-tipo-pago" className="text-xs font-semibold flex items-center gap-1.5">
                                                        <CreditCardIcon className="size-3.5 text-primary" />
                                                        <span>Método de Pago</span>
                                                    </Label>
                                                    {isFaltaPagar && (
                                                        <span className="text-[10px] text-amber-700 dark:text-amber-400 font-bold uppercase bg-amber-500/15 px-1.5 py-0.5 rounded">
                                                            Crédito / Pendiente
                                                        </span>
                                                    )}
                                                    {isTarjeta && (
                                                        <span className="text-[10px] text-amber-700 dark:text-amber-400 font-bold uppercase bg-amber-500/15 px-1.5 py-0.5 rounded">
                                                            +{(porcentajeRecargo * 100).toFixed(1)}% Recargo
                                                        </span>
                                                    )}
                                                </div>
                                                <Controller
                                                    control={control}
                                                    name="tipoPagoId"
                                                    render={({ field }) => (
                                                        <select
                                                            id="select-tipo-pago"
                                                            name={field.name}
                                                            ref={field.ref}
                                                            onBlur={field.onBlur}
                                                            value={field.value ?? ''}
                                                            onChange={(e) => handleTipoPagoChange(e.target.value)}
                                                            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                                                        >
                                                            {pagosCatalog.map((pago) => (
                                                                <option key={pago.id} value={pago.id}>
                                                                    {pago.nombre}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    )}
                                                />
                                                {errors.tipoPagoId?.message && (
                                                    <p className="text-[11px] text-destructive font-medium">
                                                        {errors.tipoPagoId.message}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        {/* Alerta informativa de recargo por pago con tarjeta */}
                                        {isTarjeta && (
                                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs rounded-xl p-3 bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200">
                                                <div className="flex items-center gap-2">
                                                    <CreditCardIcon className="size-4 text-amber-600 dark:text-amber-400 shrink-0" />
                                                    <span>
                                                        Recargo del <strong>{(porcentajeRecargo * 100).toFixed(1)}%</strong> por procesamiento con Tarjeta:
                                                    </span>
                                                </div>
                                                <div className="flex items-center gap-2 font-mono text-xs">
                                                    <span className="text-muted-foreground line-through text-[11px]">S/ {subtotalNeto.toFixed(2)}</span>
                                                    <span className="font-bold text-amber-800 dark:text-amber-300">+S/ {montoRecargo.toFixed(2)}</span>
                                                    <span className="font-extrabold text-foreground">S/ {totalFinal.toFixed(2)}</span>
                                                </div>
                                            </div>
                                        )}

                                        {/* Fila 2: Tipo de Documento y N° de Documento con botón consultar */}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            {/* Select: Tipo de Documento del Cliente */}
                                            <div className="space-y-1.5">
                                                <Label htmlFor="select-tipo-documento" className="text-xs font-semibold">
                                                    Tipo de Documento del Cliente
                                                </Label>
                                                <Controller
                                                    control={control}
                                                    name="tipoDocumentoId"
                                                    render={({ field }) => (
                                                        <select
                                                            id="select-tipo-documento"
                                                            name={field.name}
                                                            ref={field.ref}
                                                            onBlur={field.onBlur}
                                                            value={field.value ?? ''}
                                                            onChange={(e) => {
                                                                field.onChange(e.target.value);
                                                                setValue('numeroDocumento', '', { shouldDirty: true });
                                                                clearErrors('numeroDocumento');
                                                            }}
                                                            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                                                        >
                                                            {documentosCatalog.map((doc) => (
                                                                <option key={doc.id} value={doc.id}>
                                                                    {doc.nombre}
                                                                </option>
                                                            ))}
                                                        </select>
                                                    )}
                                                />
                                            </div>

                                            {/* Input: Número de Documento del Cliente + Botón Consultar */}
                                            <div className="space-y-1.5">
                                                <Label htmlFor="input-numero-documento" className="text-xs font-semibold">
                                                    N° de Documento ({selectedTipoDoc?.nombre || 'Cliente'})
                                                </Label>
                                                <div className="flex gap-1.5">
                                                    <Controller
                                                        control={control}
                                                        name="numeroDocumento"
                                                        render={({ field }) => (
                                                            <Input
                                                                id="input-numero-documento"
                                                                type="text"
                                                                disabled={isSinDoc}
                                                                maxLength={isRuc ? 11 : isDni ? 8 : 20}
                                                                name={field.name}
                                                                ref={field.ref}
                                                                onBlur={field.onBlur}
                                                                value={field.value ?? ''}
                                                                onChange={(e) => {
                                                                    const val = isDni || isRuc
                                                                        ? e.target.value.replace(/\D/g, '')
                                                                        : e.target.value;
                                                                    field.onChange(val);
                                                                    clearErrors('numeroDocumento');
                                                                }}
                                                                placeholder={
                                                                    isSinDoc
                                                                        ? 'Sin documento (00000000)'
                                                                        : isRuc
                                                                            ? 'Ej: 20601234567 (11 dígitos)'
                                                                            : isDni
                                                                                ? 'Ej: 71234567 (8 dígitos)'
                                                                                : 'Ingrese número de documento'
                                                                }
                                                                className="h-10 font-mono text-xs"
                                                            />
                                                        )}
                                                    />
                                                    {(isDni || isRuc) && (
                                                        <Button
                                                            type="button"
                                                            variant="secondary"
                                                            onClick={handleSearchCustomerDoc}
                                                            disabled={isSearchingDoc || !numeroDocumento.trim()}
                                                            className="h-10 px-3 shrink-0 cursor-pointer text-xs gap-1"
                                                            title="Consultar datos por DNI/RUC"
                                                        >
                                                            {isSearchingDoc ? (
                                                                <Loader2Icon className="size-3.5 animate-spin" />
                                                            ) : (
                                                                <SearchIcon className="size-3.5" />
                                                            )}
                                                            <span>Buscar</span>
                                                        </Button>
                                                    )}
                                                </div>
                                                {errors.numeroDocumento?.message && (
                                                    <p className="text-[11px] text-destructive font-medium">
                                                        {errors.numeroDocumento.message}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        {/* Fila 3: Nombre / Razón Social y Teléfono / WhatsApp del Cliente */}
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="input-nombre-cliente" className="text-xs font-semibold">
                                                    Nombre o Razón Social (Opcional)
                                                </Label>
                                                <div className="relative">
                                                    <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
                                                    <Input
                                                        id="input-nombre-cliente"
                                                        type="text"
                                                        {...register('clienteNombre')}
                                                        placeholder="Cliente Varios / Público General"
                                                        className="h-10 pl-8 text-xs"
                                                    />
                                                </div>
                                                {errors.clienteNombre?.message && (
                                                    <p className="text-[11px] text-destructive font-medium">
                                                        {errors.clienteNombre.message}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="space-y-1.5">
                                                <Label htmlFor="input-telefono-cliente" className="text-xs font-semibold flex items-center gap-1.5">
                                                    <MessageCircleIcon className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                                                    <span>Teléfono / WhatsApp (Opcional)</span>
                                                </Label>
                                                <div className="relative">
                                                    <PhoneIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
                                                    <Input
                                                        id="input-telefono-cliente"
                                                        type="tel"
                                                        maxLength={20}
                                                        {...register('clienteTelefono')}
                                                        placeholder="Ej: 987654321 (para enviar ticket)"
                                                        className="h-10 pl-8 font-mono text-xs"
                                                    />
                                                </div>
                                                {errors.clienteTelefono?.message && (
                                                    <p className="text-[11px] text-destructive font-medium">
                                                        {errors.clienteTelefono.message}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        {/* Fila 4: Dirección del Cliente (Opcional) */}
                                        <div className="space-y-1.5">
                                            <Label htmlFor="input-direccion-cliente" className="text-xs font-semibold flex items-center gap-1.5">
                                                <MapPinIcon className="size-3.5 text-primary" />
                                                <span>Dirección del Cliente (Opcional)</span>
                                            </Label>
                                            <div className="relative">
                                                <MapPinIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
                                                <Input
                                                    id="input-direccion-cliente"
                                                    type="text"
                                                    maxLength={300}
                                                    {...register('clienteDireccion')}
                                                    placeholder="Ej: Av. Principal 123, Distrito"
                                                    className="h-10 pl-8 text-xs"
                                                />
                                            </div>
                                            {errors.clienteDireccion?.message && (
                                                <p className="text-[11px] text-destructive font-medium">
                                                    {errors.clienteDireccion.message}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    {/* 2. Sección de Cobro, Liquidación y Botonera Rápida (Soles - Perú) */}
                                    <div className="rounded-xl border bg-card p-4 space-y-4 shadow-2xs">
                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                                            <div className="flex items-center gap-2">
                                                <CoinsIcon className="size-4 text-primary" />
                                                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                                                    2. Liquidación y Cobro en Caja
                                                </h3>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                {/* Botón colapsable de Descuento */}
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="xs"
                                                    onClick={() => setIsDiscountOpen((prev) => !prev)}
                                                    className={`h-7 text-[11px] gap-1 cursor-pointer font-semibold transition-colors ${
                                                        montoDescuento > 0
                                                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                                                            : isDiscountOpen
                                                                ? 'border-primary/40 bg-primary/10 text-primary'
                                                                : ''
                                                    }`}
                                                >
                                                    <TagIcon className="size-3" />
                                                    <span>
                                                        {montoDescuento > 0
                                                            ? `−S/ ${montoDescuento.toFixed(2)} (${descuentoPorcentaje.toFixed(1)}%)`
                                                            : 'Descuento'}
                                                    </span>
                                                    {isDiscountOpen ? (
                                                        <ChevronUpIcon className="size-3 opacity-70" />
                                                    ) : (
                                                        <ChevronDownIcon className="size-3 opacity-70" />
                                                    )}
                                                </Button>

                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="xs"
                                                    onClick={handleSetExactAmount}
                                                    className="h-7 text-[11px] gap-1 cursor-pointer font-medium"
                                                >
                                                    <SparklesIcon className="size-3 text-primary" />
                                                    <span>Monto Exacto (S/ {totalFinal.toFixed(2)})</span>
                                                </Button>
                                                {hasEnteredAmount && (
                                                    <Button
                                                        type="button"
                                                        size="xs"
                                                        onClick={handleClearAmount}
                                                        className="h-7 text-xs font-bold gap-1.5 cursor-pointer bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 dark:bg-red-950/60 dark:hover:bg-red-900/80 dark:text-red-300 dark:border-red-800 shadow-2xs transition-all active:scale-95"
                                                    >
                                                        <RotateCcwIcon className="size-3.5 stroke-[2.2]" />
                                                        <span>Limpiar</span>
                                                    </Button>
                                                )}
                                            </div>
                                        </div>

                                        {/* Panel Colapsable de Descuento Inteligente (3 Modos + Redondeo Dinámico) */}
                                        {isDiscountOpen && (
                                            <div
                                                className={`rounded-xl border p-3.5 space-y-3 transition-colors animate-in fade-in slide-in-from-top-1 duration-150 ${
                                                    montoDescuento > 0
                                                        ? 'border-emerald-500/35 bg-emerald-500/5'
                                                        : 'border-border bg-muted/25'
                                                }`}
                                            >
                                                {/* Cabecera del panel y selector de 3 modos */}
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <TagIcon className="size-3.5 text-primary shrink-0" />
                                                        <span className="text-xs font-bold text-foreground">
                                                            Aplicar Descuento
                                                        </span>
                                                    </div>

                                                    {/* Selector segmentado de modo: % | S/ | Precio final */}
                                                    <div className="inline-flex rounded-lg border bg-background p-0.5 self-start sm:self-auto">
                                                        {(
                                                            [
                                                                { id: 'percent', label: '% Porcentaje' },
                                                                { id: 'amount', label: 'S/ Monto' },
                                                                { id: 'finalPrice', label: 'Precio final' },
                                                            ] as const
                                                        ).map((tab) => (
                                                            <button
                                                                key={tab.id}
                                                                type="button"
                                                                onClick={() => handleSwitchDiscountMode(tab.id)}
                                                                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                                                                    discountMode === tab.id
                                                                        ? 'bg-primary text-primary-foreground shadow-2xs'
                                                                        : 'text-muted-foreground hover:text-foreground'
                                                                }`}
                                                            >
                                                                {tab.label}
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>

                                                {/* Atajos inteligentes de 1 clic: Redondeo dinámico + % rápidos */}
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    {smartRoundingSuggestions.map((sug) => {
                                                        const isSelected =
                                                            discountMode === 'finalPrice' &&
                                                            Math.abs(subtotalNeto - sug.targetPrice) < 0.005;
                                                        return (
                                                            <button
                                                                key={sug.targetPrice}
                                                                type="button"
                                                                onClick={() => handleApplyRoundingPreset(sug.targetPrice)}
                                                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-all cursor-pointer active:scale-95 ${
                                                                    isSelected
                                                                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                                                                        : 'border-border bg-background hover:border-primary/50 text-foreground'
                                                                }`}
                                                            >
                                                                <SparklesIcon className="size-3 text-primary shrink-0" />
                                                                <span>{sug.label}</span>
                                                                <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                                                                    −S/ {sug.ahorro.toFixed(2)}
                                                                </span>
                                                            </button>
                                                        );
                                                    })}

                                                    {[5, 10, 15].map((pct) => {
                                                        const isSelected =
                                                            discountMode === 'percent' &&
                                                            Number(discountInput) === pct;
                                                        return (
                                                            <button
                                                                key={pct}
                                                                type="button"
                                                                onClick={() => handleApplyPercentPreset(pct)}
                                                                title={`Aplicar ${pct}% de descuento`}
                                                                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-mono font-bold transition-all cursor-pointer active:scale-95 ${
                                                                    isSelected
                                                                        ? 'border-primary bg-primary/15 text-primary'
                                                                        : 'border-border bg-background hover:border-primary/50 text-foreground'
                                                                }`}
                                                            >
                                                                <PercentIcon className="size-2.5 text-primary" />
                                                                <span>{pct}%</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>

                                                {/* Input numérico + Resumen en vivo + Quitar */}
                                                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                                                    <div className="relative flex-1 max-w-52">
                                                        {discountMode !== 'percent' && (
                                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold font-mono text-muted-foreground pointer-events-none">
                                                                S/
                                                            </span>
                                                        )}
                                                        <Controller
                                                            control={control}
                                                            name="discountInput"
                                                            render={({ field }) => (
                                                                <Input
                                                                    id="input-descuento-pos"
                                                                    type="number"
                                                                    step={discountMode === 'percent' ? '0.5' : '0.10'}
                                                                    min="0"
                                                                    max={discountMode === 'percent' ? 100 : total}
                                                                    name={field.name}
                                                                    ref={field.ref}
                                                                    onBlur={field.onBlur}
                                                                    value={field.value ?? ''}
                                                                    onChange={(e) => field.onChange(e.target.value)}
                                                                    placeholder={
                                                                        discountMode === 'percent'
                                                                            ? 'Ej: 10'
                                                                            : discountMode === 'amount'
                                                                                ? 'Ej: 5.00'
                                                                                : `Dejar en (ej: ${Math.max(0, Math.floor(total)).toFixed(2)})`
                                                                    }
                                                                    className={`h-9 font-mono text-xs font-bold bg-background ${
                                                                        discountMode === 'percent' ? 'pr-8' : 'pl-8'
                                                                    }`}
                                                                />
                                                            )}
                                                        />
                                                        {discountMode === 'percent' && (
                                                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold font-mono text-muted-foreground pointer-events-none">
                                                                %
                                                            </span>
                                                        )}
                                                    </div>

                                                    {/* Equivalencia en tiempo real */}
                                                    <div className="flex-1 flex flex-wrap items-center justify-between gap-2 text-xs">
                                                        {montoDescuento > 0 ? (
                                                            <div className="flex flex-wrap items-center gap-2 font-mono">
                                                                <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                                                                    Ahorro: −S/ {montoDescuento.toFixed(2)} ({descuentoPorcentaje.toFixed(1)}%)
                                                                </span>
                                                                <span className="text-muted-foreground">→</span>
                                                                <span className="font-extrabold text-foreground">
                                                                    Neto: S/ {subtotalNeto.toFixed(2)}
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-[11px] text-muted-foreground">
                                                                {discountMode === 'finalPrice'
                                                                    ? `Ingresa un monto menor a S/ ${total.toFixed(2)} para fijar el precio final.`
                                                                    : 'Selecciona un atajo o escribe el descuento a aplicar.'}
                                                            </span>
                                                        )}

                                                        {discountInput.trim() !== '' && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="xs"
                                                                onClick={handleClearDiscount}
                                                                className="h-7 text-[11px] text-muted-foreground hover:text-destructive gap-1 cursor-pointer"
                                                            >
                                                                <XIcon className="size-3" />
                                                                <span>Quitar</span>
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* Panel de Métricas: Total a Cobrar, Monto Recibido y Vuelto */}
                                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
                                            {/* Total a Cobrar */}
                                            <div className="sm:col-span-4 rounded-xl border bg-muted/30 p-3.5 flex flex-col justify-between">
                                                <div className="flex items-center justify-between gap-1">
                                                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                                                        Total a Cobrar
                                                    </span>
                                                    <div className="flex items-center gap-1">
                                                        {montoDescuento > 0 && (
                                                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded font-mono">
                                                                −{descuentoPorcentaje.toFixed(0)}%
                                                            </span>
                                                        )}
                                                        {isTarjeta && (
                                                            <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded">
                                                                +{(porcentajeRecargo * 100).toFixed(0)}%
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="my-1.5">
                                                    {montoDescuento > 0 && (
                                                        <span className="text-xs font-mono text-muted-foreground line-through block leading-none mb-0.5">
                                                            S/ {total.toFixed(2)}
                                                        </span>
                                                    )}
                                                    <span className="text-2xl sm:text-3xl font-black font-mono tracking-tight text-foreground">
                                                        S/ {totalFinal.toFixed(2)}
                                                    </span>
                                                </div>
                                                <div className="text-[10px] text-muted-foreground font-mono">
                                                    {montoDescuento > 0 && isTarjeta ? (
                                                        <span>Desc: −S/ {montoDescuento.toFixed(2)} | Rec: +S/ {montoRecargo.toFixed(2)}</span>
                                                    ) : montoDescuento > 0 ? (
                                                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                                            Ahorro: −S/ {montoDescuento.toFixed(2)}
                                                        </span>
                                                    ) : isTarjeta ? (
                                                        <span>Base: S/ {subtotalNeto.toFixed(2)} | Rec.: +S/ {montoRecargo.toFixed(2)}</span>
                                                    ) : (
                                                        <span>{cart.reduce((a, b) => a + b.cantidad, 0)} {cart.reduce((a, b) => a + b.cantidad, 0) === 1 ? 'producto' : 'productos'}</span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Input Monto Recibido con efecto visual de pulso luminoso suave (sin vibración) */}
                                            <div
                                                className={`sm:col-span-4 rounded-xl border-2 p-3.5 flex flex-col justify-between transition-all duration-300 ease-out shadow-2xs ${isFullyPaid
                                                    ? 'border-emerald-500/70 bg-emerald-500/5 ring-4 ring-emerald-500/20'
                                                    : isPulsing
                                                        ? 'border-primary ring-4 ring-primary/25 bg-primary/5 scale-[1.01]'
                                                        : 'border-primary/40 bg-background ring-0'
                                                    }`}
                                            >
                                                <div className="flex items-center justify-between">
                                                    <Label htmlFor="input-monto-recibido" className="text-[11px] font-bold uppercase tracking-wider text-primary">
                                                        Monto Recibido
                                                    </Label>
                                                    {isFullyPaid ? (
                                                        <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 px-1.5 py-0.5 rounded transition-all animate-in fade-in duration-200">
                                                            <CheckIcon className="size-3" /> Cubierto
                                                        </span>
                                                    ) : (
                                                        <span className="text-[10px] font-mono text-muted-foreground">
                                                            {selectedTipoPago?.nombre || 'Efectivo'}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="relative my-1">
                                                    <span className={`absolute left-3 top-1/2 -translate-y-1/2 text-base font-extrabold font-mono transition-colors duration-200 ${isFullyPaid ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}`}>
                                                        S/
                                                    </span>
                                                    <Controller
                                                        control={control}
                                                        name="montoRecibidoInput"
                                                        render={({ field }) => (
                                                            <Input
                                                                id="input-monto-recibido"
                                                                type="number"
                                                                step="0.10"
                                                                min="0"
                                                                name={field.name}
                                                                ref={field.ref}
                                                                onBlur={field.onBlur}
                                                                value={effectiveMontoRecibidoInput}
                                                                onChange={(e) => {
                                                                    setIsExactAmountSelected(false);
                                                                    field.onChange(e.target.value);
                                                                    clearErrors('montoRecibidoInput');
                                                                    if (e.target.value.trim()) triggerAmountPulse();
                                                                }}
                                                                placeholder="0.00"
                                                                className="pl-9 h-11 text-xl sm:text-2xl font-black font-mono border-0 bg-transparent focus-visible:ring-0 rounded-lg transition-transform duration-150"
                                                            />
                                                        )}
                                                    />
                                                </div>
                                                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                                                    {errors.montoRecibidoInput?.message ? (
                                                        <span className="text-destructive font-medium">
                                                            {errors.montoRecibidoInput.message}
                                                        </span>
                                                    ) : (
                                                        <span>{isEfectivo ? 'Ingresa monto o pulsa billetes' : 'Importe recibido'}</span>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Vuelto / Saldo Pendiente */}
                                            <div
                                                className={`sm:col-span-4 rounded-xl border p-3.5 flex flex-col justify-between transition-colors ${!hasEnteredAmount
                                                    ? 'bg-muted/30 border-border text-foreground'
                                                    : faltante > 0
                                                        ? isFaltaPagar
                                                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                                                            : 'bg-destructive/10 border-destructive/30 text-destructive'
                                                        : vuelto > 0
                                                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200'
                                                            : 'bg-muted/30 border-border text-foreground'
                                                    }`}
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span className="text-[11px] font-bold uppercase tracking-wider">
                                                        {!hasEnteredAmount
                                                            ? 'Vuelto al Cliente'
                                                            : faltante > 0
                                                                ? isFaltaPagar
                                                                    ? 'Saldo Pendiente'
                                                                    : 'Monto Faltante'
                                                                : 'Vuelto al Cliente'}
                                                    </span>
                                                    {hasEnteredAmount && vuelto > 0 && (
                                                        <span className="text-[10px] font-bold uppercase bg-emerald-500/20 px-1.5 py-0.5 rounded text-emerald-800 dark:text-emerald-300">
                                                            Entregar
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="my-1.5">
                                                    <span
                                                        className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${!hasEnteredAmount
                                                            ? 'text-muted-foreground opacity-50'
                                                            : faltante > 0
                                                                ? isFaltaPagar
                                                                    ? 'text-amber-700 dark:text-amber-400'
                                                                    : 'text-destructive'
                                                                : vuelto > 0
                                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                                    : 'text-muted-foreground'
                                                            }`}
                                                    >
                                                        S/ {(hasEnteredAmount ? (faltante > 0 ? faltante : vuelto) : 0).toFixed(2)}
                                                    </span>
                                                </div>
                                                <div className="text-[10px] font-medium opacity-80">
                                                    {!hasEnteredAmount
                                                        ? 'Esperando ingreso de monto del cliente'
                                                        : faltante > 0
                                                            ? isFaltaPagar
                                                                ? 'Registrado a crédito en cuenta cliente'
                                                                : `Faltan S/ ${faltante.toFixed(2)} para completar`
                                                            : vuelto > 0
                                                                ? 'Entregar cambio en efectivo'
                                                                : 'Importe exacto cubierto'}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Botonera de Pago Rápido en Efectivo */}
                                        {isEfectivo ? (
                                            <div className="space-y-3.5 pt-1 border-t">
                                                {/* Atajos Rápidos: Monto Exacto y Billetes Sugeridos (1 solo clic) */}
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                                        <span className="font-semibold text-foreground flex items-center gap-1.5">
                                                            <SparklesIcon className="size-3 text-primary" />
                                                            Atajos Rápidos de Pago
                                                        </span>
                                                        <span className="text-[10px]">Un solo toque para calcular vuelto</span>
                                                    </div>
                                                    <div className="flex flex-wrap gap-2">
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={handleSetExactAmount}
                                                            className="h-8 text-xs font-semibold gap-1.5 cursor-pointer bg-background"
                                                        >
                                                            <CheckIcon className="size-3.5 text-primary" />
                                                            <span>Exacto S/ {totalFinal.toFixed(2)}</span>
                                                        </Button>

                                                        {suggestedCashBills.map((bill) => {
                                                            const vueltoCalculado = bill - totalFinal;
                                                            return (
                                                                <Button
                                                                    key={bill}
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() => handlePayWithBill(bill)}
                                                                    className="h-8 text-xs font-semibold gap-1.5 cursor-pointer bg-background"
                                                                >
                                                                    <BanknoteIcon className="size-3.5 text-muted-foreground" />
                                                                    <span>Paga con S/ {bill}</span>
                                                                    <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                                                                        (Vuelto S/ {vueltoCalculado.toFixed(2)})
                                                                    </span>
                                                                </Button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>

                                                {/* Denominaciones de Perú: Billetes (5) y Monedas (3) */}
                                                <div className="space-y-2">
                                                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                                                        <span className="font-semibold text-foreground flex items-center gap-1.5">
                                                            <BanknoteIcon className="size-3.5 text-primary" />
                                                            Billetes y Monedas del Perú
                                                        </span>
                                                        <span className="text-[10px]">Pulsa para sumar dinero recibido</span>
                                                    </div>

                                                    {/* Cuadrícula de Billetes (S/ 10, S/ 20, S/ 50, S/ 100, S/ 200) */}
                                                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                                        {BILLETES_PERU.map((billete) => (
                                                            <button
                                                                key={billete.valor}
                                                                type="button"
                                                                onClick={() => handleAddDenominacion(billete.valor)}
                                                                className={`relative flex flex-col items-center justify-center rounded-xl border p-2 transition-all cursor-pointer active:scale-95 select-none ${billete.colorClass}`}
                                                            >
                                                                <span className="text-[9px] uppercase font-bold tracking-wider opacity-65">
                                                                    Billete PEN
                                                                </span>
                                                                <span className="text-base sm:text-lg font-black font-mono my-0.5">
                                                                    {billete.label}
                                                                </span>
                                                                <span className="text-[9px] font-mono font-medium opacity-80">
                                                                    +{billete.valor}.00
                                                                </span>
                                                            </button>
                                                        ))}
                                                    </div>

                                                    {/* Monedas de Perú (S/ 1, S/ 2, S/ 5) */}
                                                    <div className="flex items-center justify-start gap-2.5 pt-1">
                                                        <span className="text-xs font-semibold text-muted-foreground mr-1">
                                                            Monedas:
                                                        </span>
                                                        {MONEDAS_PERU.map((moneda) => (
                                                            <button
                                                                key={moneda.valor}
                                                                type="button"
                                                                onClick={() => handleAddDenominacion(moneda.valor)}
                                                                className={`size-10 sm:size-11 rounded-full border-2 flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95 select-none ${moneda.colorClass}`}
                                                                title={`Sumar moneda de ${moneda.label}`}
                                                            >
                                                                <span className="text-xs font-black font-mono leading-none">
                                                                    {moneda.label}
                                                                </span>
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>
                                        ) : isTarjeta ? (
                                            /* Panel informativo cuando el método es Tarjeta */
                                            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 space-y-2 text-xs">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-2 font-semibold text-foreground">
                                                        <CreditCardIcon className="size-4 text-amber-600 dark:text-amber-400" />
                                                        <span>Cobro Electrónico con Tarjeta (POS)</span>
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="xs"
                                                        onClick={handleSetExactAmount}
                                                        className="h-7 text-xs font-semibold cursor-pointer"
                                                    >
                                                        Fijar Total S/ {totalFinal.toFixed(2)}
                                                    </Button>
                                                </div>
                                                <p className="text-muted-foreground text-[11px]">
                                                    Desliza, inserta o acerca la tarjeta del cliente en el terminal POS físico de la tienda. El importe a cobrar incluye el {((porcentajeRecargo) * 100).toFixed(1)}% de recargo.
                                                </p>
                                            </div>
                                        ) : isYapePlin ? (
                                            /* Panel informativo cuando el método es YAPE / PLIN */
                                            <div className="rounded-xl border border-purple-500/25 bg-purple-500/5 p-3.5 space-y-2 text-xs">
                                                <div className="flex items-center justify-between">
                                                    <div className="flex items-center gap-2 font-semibold text-foreground">
                                                        <SmartphoneIcon className="size-4 text-purple-600 dark:text-purple-400" />
                                                        <span>Pago Digital YAPE / PLIN</span>
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="xs"
                                                        onClick={handleSetExactAmount}
                                                        className="h-7 text-xs font-semibold cursor-pointer"
                                                    >
                                                        Fijar Total S/ {totalFinal.toFixed(2)}
                                                    </Button>
                                                </div>
                                                <p className="text-muted-foreground text-[11px]">
                                                    Verifica la notificación o comprobante de pago exitoso en el teléfono receptor de la tienda antes de finalizar la venta.
                                                </p>
                                            </div>
                                        ) : isFaltaPagar ? (
                                            /* Panel informativo para crédito */
                                            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                                                <p className="font-semibold">Venta al Crédito / Pendiente de Pago</p>
                                                <p className="text-[11px] text-muted-foreground mt-0.5">
                                                    Si el cliente deja un monto a cuenta, ingrésalo arriba. El saldo restante (S/ {faltante.toFixed(2)}) se registrará como cuenta por cobrar.
                                                </p>
                                            </div>
                                        ) : null}
                                    </div>
                                </form>
                            )}
                        </div>

                        {/* Columna Derecha (5 cols): Vista Previa del Ticket o Resumen sin Comprobante */}
                        {(generatedTicket && generatedSinComprobante) || (!generatedTicket && isFaltaPagar) ? (
                            <div className="lg:col-span-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-4">
                                <div className="flex items-start gap-3">
                                    <div className="rounded-lg bg-amber-500/15 p-2.5 text-amber-700 dark:text-amber-400 shrink-0">
                                        <FileTextIcon className="size-5" />
                                    </div>
                                    <div className="space-y-1">
                                        <Badge className="bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30 text-[10px] uppercase">
                                            Sin Comprobante
                                        </Badge>
                                        <h3 className="text-sm font-bold text-foreground">
                                            Venta al Crédito / Pendiente de Pago
                                        </h3>
                                        <p className="text-xs text-muted-foreground leading-relaxed">
                                            Al seleccionar <strong>{currentTicketData.tipoPagoNombre || 'Falta pagar'}</strong>, se registra la venta y se descuenta el stock, pero <strong>no se genera ningún comprobante ni se consume correlativo</strong>.
                                        </p>
                                    </div>
                                </div>

                                <div className="rounded-lg border bg-card p-3.5 space-y-2 text-xs">
                                    <div className="font-bold text-[11px] uppercase tracking-wider text-muted-foreground border-b pb-1.5">
                                        Detalle de Productos ({currentTicketData.items.reduce((a, b) => a + b.cantidad, 0)})
                                    </div>
                                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                                        {currentTicketData.items.map((item) => (
                                            <div key={item.stockId} className="flex items-center justify-between gap-2 text-[11px]">
                                                <span className="truncate text-foreground">
                                                    <strong className="font-mono">{item.cantidad}x</strong> {item.name}
                                                </span>
                                                <span className="font-mono font-semibold shrink-0">
                                                    S/ {(item.precio * item.cantidad).toFixed(2)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="border-t pt-2 space-y-1 font-mono">
                                        {currentTicketData.descuento !== undefined && currentTicketData.descuento > 0 && (
                                            <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                                                <span>Descuento:</span>
                                                <span>- S/ {currentTicketData.descuento.toFixed(2)}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between font-bold text-foreground">
                                            <span>Total Venta:</span>
                                            <span>S/ {currentTicketData.total.toFixed(2)}</span>
                                        </div>
                                        <div className="flex justify-between text-muted-foreground">
                                            <span>Adelanto:</span>
                                            <span>S/ {currentTicketData.montoRecibido.toFixed(2)}</span>
                                        </div>
                                        <div className="flex justify-between font-extrabold text-amber-700 dark:text-amber-400 pt-1 border-t">
                                            <span>Saldo Pendiente:</span>
                                            <span>
                                                S/ {(generatedTicket ? generatedSaldoPendiente : faltante).toFixed(2)}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <TicketVenta ticketData={currentTicketData} className="lg:col-span-5" />
                        )}
                    </div>
                </div>

                {/* Pie del Modal */}
                <div className="px-5 py-3.5 border-t bg-muted/20 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                    <div className="text-xs text-muted-foreground flex items-center gap-2">
                        <ShoppingBagIcon className="size-4 text-primary" />
                        <span>
                            {(generatedTicket && generatedSinComprobante) || (!generatedTicket && isFaltaPagar) ? (
                                <>
                                    Comprobante: <strong className="text-amber-700 dark:text-amber-400">No se emitirá (Pendiente de pago)</strong>
                                </>
                            ) : (
                                <>
                                    Comprobante: <strong className="text-foreground">{currentTicketData.tipoComprobanteNombre}</strong> ({currentTicketData.numeroTicket})
                                </>
                            )}
                        </span>
                    </div>

                    <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                        {generatedTicket ? (
                            <>
                                {!generatedSinComprobante && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => downloadTicketImage(generatedTicket)}
                                        className="gap-1.5 cursor-pointer"
                                    >
                                        <DownloadIcon className="size-4" />
                                        <span>Descargar Ticket</span>
                                    </Button>
                                )}
                                <Button
                                    type="button"
                                    onClick={handleCloseModal}
                                    className="gap-1.5 font-bold cursor-pointer"
                                >
                                    <CheckIcon className="size-4" />
                                    <span>Finalizar y Nueva Venta</span>
                                </Button>
                            </>
                        ) : (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={isSubmitting}
                                    onClick={handleCloseModal}
                                    className="cursor-pointer"
                                >
                                    Cancelar
                                </Button>
                                <Button
                                    type="submit"
                                    form="pos-checkout-form"
                                    disabled={isSubmitting || cart.length === 0 || (!isFaltaPagar && (!hasEnteredAmount || montoRecibido < totalFinal))}
                                    className="gap-2 font-bold cursor-pointer min-w-52"
                                >
                                    {isSubmitting ? (
                                        <>
                                            <Loader2Icon className="size-4 animate-spin" />
                                            <span>Registrando venta...</span>
                                        </>
                                    ) : (
                                        <>
                                            <CoinsIcon className="size-4" />
                                            <span>
                                                Confirmar Cobro ({selectedTipoPago?.nombre || 'Efectivo'} - S/ {totalFinal.toFixed(2)})
                                            </span>
                                        </>
                                    )}
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
