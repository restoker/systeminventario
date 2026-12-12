'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useAction } from 'next-safe-action/hooks';
import { AlertCircle, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';

import type { EgresoCajaAbiertaOption } from '@/interfaces/egresos';
import { createEgresoAction } from '@/server/actions/egresos/create-egreso-action';
import {
    nuevoEgresoSchema,
    type NuevoEgresoInput,
    type NuevoEgresoValues,
} from '@/types/egreso-schema';
import { Button } from '@/components/ui/button';

interface ModalNuevoEgresoProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    cajasAbiertas: EgresoCajaAbiertaOption[];
    activeSucursalId?: string;
    onCreated: () => void;
}

const MOTIVO_OPTIONS = [
    { value: 'compras', label: 'Compras' },
    { value: 'servicios', label: 'Servicios' },
    { value: 'remuneracion', label: 'Remuneración' },
    { value: 'administrativo', label: 'Administrativo' },
    { value: 'comision', label: 'Comisión' },
    { value: 'otros', label: 'Otros' },
] as const;

const TIPO_DOC_OPTIONS = [
    { value: 'sin comprobante', label: 'Sin comprobante' },
    { value: 'boleta', label: 'Boleta' },
    { value: 'factura', label: 'Factura' },
    { value: 'ticket', label: 'Ticket' },
    { value: 'cheque', label: 'Cheque' },
] as const;

function getLimaTodayIso(): string {
    return new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'America/Lima',
    }).format(new Date());
}

export default function ModalNuevoEgreso({
    open,
    onOpenChange,
    cajasAbiertas,
    activeSucursalId,
    onCreated,
}: ModalNuevoEgresoProps) {
    const todayIso = useMemo(() => getLimaTodayIso(), []);
    const [serverError, setServerError] = useState<{
        msg: string;
        code?: string;
    } | null>(null);

    const defaultCajaId = useMemo(() => {
        if (activeSucursalId && activeSucursalId !== 'all') {
            const match = cajasAbiertas.find((c) => c.sucursalId === activeSucursalId);
            if (match) return match.id;
        }
        return cajasAbiertas.length === 1 ? cajasAbiertas[0].id : cajasAbiertas[0]?.id || '';
    }, [cajasAbiertas, activeSucursalId]);

    const {
        register,
        handleSubmit,
        reset,
        control,
        formState: { errors },
    } = useForm<NuevoEgresoInput, unknown, NuevoEgresoValues>({
        resolver: zodResolver(nuevoEgresoSchema),
        defaultValues: {
            motivo: 'servicios',
            tipoDocumento: 'sin comprobante',
            serie: '',
            numero: '',
            fecha: todayIso,
            descripcion: '',
            monto: undefined as unknown as number,
            cajaId: defaultCajaId,
        },
    });

    const selectedTipoDoc = useWatch({
        control,
        name: 'tipoDocumento',
    });

    const resetFormState = () => {
        setServerError(null);
        reset({
            motivo: 'servicios',
            tipoDocumento: 'sin comprobante',
            serie: '',
            numero: '',
            fecha: todayIso,
            descripcion: '',
            monto: undefined as unknown as number,
            cajaId: defaultCajaId,
        });
    };

    const { execute, status } = useAction(createEgresoAction, {
        onSuccess: ({ data }) => {
            if (data?.ok) {
                toast.success(data.msg || 'Egreso registrado correctamente.');
                resetFormState();
                onOpenChange(false);
                onCreated();
            } else {
                const msg = data?.msg || 'No se pudo registrar el egreso.';
                setServerError({ msg, code: data?.code });
                toast.error(msg);
            }
        },
        onError: () => {
            const msg = 'Ocurrió un error al comunicarse con el servidor.';
            setServerError({ msg });
            toast.error(msg);
        },
    });

    const isSubmitting = status === 'executing';
    const hasOpenCaja = cajasAbiertas.length > 0;
    const showComprobanteFields = selectedTipoDoc !== 'sin comprobante';

    const handleDialogOpenChange = (nextOpen: boolean) => {
        if (!nextOpen && isSubmitting) return;
        if (!nextOpen) {
            resetFormState();
        }
        onOpenChange(nextOpen);
    };

    const onSubmit = (values: NuevoEgresoValues) => {
        setServerError(null);
        execute(values);
    };

    return (
        <DialogPrimitive.Root open={open} onOpenChange={handleDialogOpenChange}>
            <DialogPrimitive.Portal>
                <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
                <DialogPrimitive.Popup className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl bg-popover text-popover-foreground ring-1 ring-foreground/10 outline-none transition duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 max-h-[90dvh] overflow-y-auto">
                    <div className="p-6 space-y-5">
                        {/* Encabezado */}
                        <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1 min-w-0">
                                <DialogPrimitive.Title className="text-xl font-semibold tracking-tight text-foreground">
                                    Registrar egreso
                                </DialogPrimitive.Title>
                                <DialogPrimitive.Description className="text-sm text-muted-foreground leading-relaxed">
                                    Registra una salida de dinero asociada a una caja abierta.
                                </DialogPrimitive.Description>
                            </div>

                            <DialogPrimitive.Close
                                render={
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        disabled={isSubmitting}
                                        aria-label="Cerrar modal"
                                        className="shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
                                    />
                                }
                            >
                                <X className="size-4" />
                            </DialogPrimitive.Close>
                        </div>

                        {!hasOpenCaja && (
                            <div
                                role="alert"
                                className="rounded-xl bg-amber-500/12 p-4 space-y-2.5 text-sm"
                            >
                                <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
                                    <AlertCircle className="size-4 shrink-0 mt-0.5" />
                                    <span>
                                        No hay ninguna caja abierta en este momento. Debes abrir una
                                        caja antes de registrar egresos.
                                    </span>
                                </div>
                                <Link
                                    href="/dashboard/caja"
                                    className="inline-flex h-8 items-center rounded-md bg-background px-3 text-[13px] font-medium text-foreground hover:bg-muted transition-colors"
                                >
                                    Ir a abrir caja
                                </Link>
                            </div>
                        )}

                        {serverError && (
                            <div
                                role="alert"
                                className="rounded-xl bg-destructive/10 p-3.5 space-y-2 text-sm text-destructive"
                            >
                                <div className="flex items-start gap-2.5">
                                    <AlertCircle className="size-4 shrink-0 mt-0.5" />
                                    <span>{serverError.msg}</span>
                                </div>
                                {serverError.code === 'NO_OPEN_CAJA' && (
                                    <Link
                                        href="/dashboard/caja"
                                        className="inline-flex h-8 items-center rounded-md bg-background px-3 text-[13px] font-medium text-foreground hover:bg-muted transition-colors"
                                    >
                                        Ir a abrir caja
                                    </Link>
                                )}
                            </div>
                        )}

                        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                            <fieldset
                                disabled={isSubmitting || !hasOpenCaja}
                                className="space-y-4 border-0 p-0 m-0"
                            >
                                {/* Caja abierta / Sucursal */}
                                {hasOpenCaja && (
                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="egreso-caja"
                                            className="block text-[13px] font-medium text-foreground"
                                        >
                                            Caja / Sucursal
                                        </label>
                                        <select
                                            id="egreso-caja"
                                            {...register('cajaId')}
                                            className="h-10 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {cajasAbiertas.map((c) => (
                                                <option key={c.id} value={c.id}>
                                                    {c.sucursalNombre} ({c.sucursalCodigo})
                                                </option>
                                            ))}
                                        </select>
                                        {errors.cajaId && (
                                            <p className="text-[13px] text-destructive">
                                                {errors.cajaId.message}
                                            </p>
                                        )}
                                    </div>
                                )}

                                {/* Motivo + Monto */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="egreso-motivo"
                                            className="block text-[13px] font-medium text-foreground"
                                        >
                                            Motivo
                                        </label>
                                        <select
                                            id="egreso-motivo"
                                            {...register('motivo')}
                                            className="h-10 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {MOTIVO_OPTIONS.map((opt) => (
                                                <option key={opt.value} value={opt.value}>
                                                    {opt.label}
                                                </option>
                                            ))}
                                        </select>
                                        {errors.motivo && (
                                            <p className="text-[13px] text-destructive">
                                                {errors.motivo.message}
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="egreso-monto"
                                            className="block text-[13px] font-medium text-foreground"
                                        >
                                            Monto (S/)
                                        </label>
                                        <input
                                            id="egreso-monto"
                                            type="number"
                                            step="0.01"
                                            min="0.01"
                                            placeholder="0.00"
                                            {...register('monto', { valueAsNumber: true })}
                                            className="h-10 w-full rounded-md border border-border/80 bg-background px-3 text-sm font-medium text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50 disabled:cursor-not-allowed"
                                        />
                                        {errors.monto && (
                                            <p className="text-[13px] text-destructive">
                                                {errors.monto.message}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* Fecha + Tipo de comprobante */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="egreso-fecha"
                                            className="block text-[13px] font-medium text-foreground"
                                        >
                                            Fecha
                                        </label>
                                        <input
                                            id="egreso-fecha"
                                            type="date"
                                            {...register('fecha')}
                                            className="h-10 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                        />
                                        {errors.fecha && (
                                            <p className="text-[13px] text-destructive">
                                                {errors.fecha.message}
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="egreso-tipo-doc"
                                            className="block text-[13px] font-medium text-foreground"
                                        >
                                            Comprobante
                                        </label>
                                        <select
                                            id="egreso-tipo-doc"
                                            {...register('tipoDocumento')}
                                            className="h-10 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            {TIPO_DOC_OPTIONS.map((opt) => (
                                                <option key={opt.value} value={opt.value}>
                                                    {opt.label}
                                                </option>
                                            ))}
                                        </select>
                                        {errors.tipoDocumento && (
                                            <p className="text-[13px] text-destructive">
                                                {errors.tipoDocumento.message}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                {/* Serie y número (solo cuando hay comprobante) */}
                                {showComprobanteFields && (
                                    <div className="grid grid-cols-2 gap-3.5 rounded-xl bg-muted/35 p-3.5">
                                        <div className="space-y-1.5">
                                            <label
                                                htmlFor="egreso-serie"
                                                className="block text-[13px] font-medium text-foreground"
                                            >
                                                Serie (opcional)
                                            </label>
                                            <input
                                                id="egreso-serie"
                                                type="text"
                                                placeholder="Ej. F001"
                                                {...register('serie')}
                                                className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
                                            />
                                            {errors.serie && (
                                                <p className="text-[13px] text-destructive">
                                                    {errors.serie.message}
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1.5">
                                            <label
                                                htmlFor="egreso-numero"
                                                className="block text-[13px] font-medium text-foreground"
                                            >
                                                Número (opcional)
                                            </label>
                                            <input
                                                id="egreso-numero"
                                                type="text"
                                                placeholder="Ej. 000482"
                                                {...register('numero')}
                                                className="h-9 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
                                            />
                                            {errors.numero && (
                                                <p className="text-[13px] text-destructive">
                                                    {errors.numero.message}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Descripción */}
                                <div className="space-y-1.5">
                                    <label
                                        htmlFor="egreso-descripcion"
                                        className="block text-[13px] font-medium text-foreground"
                                    >
                                        Descripción
                                    </label>
                                    <textarea
                                        id="egreso-descripcion"
                                        rows={3}
                                        placeholder="Detalla el concepto del gasto (ej. Pago de servicio eléctrico de tienda)"
                                        {...register('descripcion')}
                                        className="w-full rounded-md border border-border/80 bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40 resize-none disabled:opacity-50 disabled:cursor-not-allowed"
                                    />
                                    {errors.descripcion && (
                                        <p className="text-[13px] text-destructive">
                                            {errors.descripcion.message}
                                        </p>
                                    )}
                                </div>
                            </fieldset>

                            {/* Acciones */}
                            <div className="flex items-center justify-end gap-2 pt-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    onClick={() => handleDialogOpenChange(false)}
                                    disabled={isSubmitting}
                                    className="h-9 px-3.5 text-sm cursor-pointer"
                                >
                                    Cancelar
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={isSubmitting || !hasOpenCaja}
                                    className="h-9 px-4 text-sm font-medium gap-1.5 cursor-pointer"
                                >
                                    {isSubmitting ? (
                                        <>
                                            <Loader2 className="size-4 animate-spin" />
                                            <span>Guardando...</span>
                                        </>
                                    ) : (
                                        <span>Registrar egreso</span>
                                    )}
                                </Button>
                            </div>
                        </form>
                    </div>
                </DialogPrimitive.Popup>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
