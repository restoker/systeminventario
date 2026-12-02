'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useAction } from 'next-safe-action/hooks';
import { AlertCircle, Calendar, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';

import type { OtroIngresoMetodoPagoOption } from '@/interfaces/otros-ingresos';
import { createOtroIngresoAction } from '@/server/actions/ingresos/create-otro-ingreso-action';
import {
    nuevoOtroIngresoSchema,
    type NuevoOtroIngresoValues,
} from '@/types/otro-ingreso-schema';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

interface ModalNuevoOtroIngresoProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    metodosPago: OtroIngresoMetodoPagoOption[];
    activeSucursalId?: string;
    onCreated: () => void;
}

function getLimaTodayInfo(): { isoDate: string; displayDate: string } {
    const now = new Date();
    const isoDate = new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'America/Lima',
    }).format(now);

    const displayDate = new Intl.DateTimeFormat('es-PE', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
        timeZone: 'America/Lima',
    }).format(now);

    return {
        isoDate,
        displayDate,
    };
}

export default function ModalNuevoOtroIngreso({
    open,
    onOpenChange,
    metodosPago,
    activeSucursalId,
    onCreated,
}: ModalNuevoOtroIngresoProps) {
    const today = useMemo(() => getLimaTodayInfo(), []);
    const [serverError, setServerError] = useState<{
        msg: string;
        code?: string;
    } | null>(null);

    const defaultTipoPagoId = metodosPago.length === 1 ? metodosPago[0].id : '';

    const {
        register,
        handleSubmit,
        reset,
        formState: { errors },
    } = useForm<NuevoOtroIngresoValues>({
        resolver: zodResolver(nuevoOtroIngresoSchema),
        defaultValues: {
            fechaRegistro: today.isoDate,
            descripcion: '',
            monto: undefined as unknown as number,
            tipoPagoId: defaultTipoPagoId,
            sucursalId:
                activeSucursalId && activeSucursalId !== 'all' ? activeSucursalId : undefined,
        },
    });

    const resetFormState = () => {
        setServerError(null);
        reset({
            fechaRegistro: today.isoDate,
            descripcion: '',
            monto: undefined as unknown as number,
            tipoPagoId: defaultTipoPagoId,
            sucursalId:
                activeSucursalId && activeSucursalId !== 'all' ? activeSucursalId : undefined,
        });
    };

    const { execute, status } = useAction(createOtroIngresoAction, {
        onSuccess: ({ data }) => {
            if (data?.ok) {
                toast.success(data.msg || 'Otro ingreso registrado correctamente.');
                resetFormState();
                onOpenChange(false);
                onCreated();
            } else {
                const msg = data?.msg || 'No se pudo registrar el ingreso.';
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

    const handleDialogOpenChange = (nextOpen: boolean) => {
        if (!nextOpen && isSubmitting) return;
        if (!nextOpen) {
            resetFormState();
        }
        onOpenChange(nextOpen);
    };

    const onSubmit = (values: NuevoOtroIngresoValues) => {
        setServerError(null);
        execute({
            ...values,
            fechaRegistro: today.isoDate,
            sucursalId:
                activeSucursalId && activeSucursalId !== 'all' ? activeSucursalId : undefined,
        });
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
                                    Registrar otro ingreso
                                </DialogPrimitive.Title>
                                <DialogPrimitive.Description className="text-sm text-muted-foreground leading-relaxed">
                                    Registra un ingreso de otra procedencia en la caja activa actual.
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

                        {/* Mensaje de error del servidor */}
                        {serverError && (
                            <div
                                role="alert"
                                className="rounded-lg bg-destructive/10 p-3.5 text-sm text-destructive flex items-start gap-2.5"
                            >
                                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                                <div className="space-y-1.5 min-w-0">
                                    <p className="leading-snug">{serverError.msg}</p>
                                    {serverError.code === 'NO_OPEN_CAJA' && (
                                        <Link
                                            href="/dashboard/caja"
                                            className="inline-block text-[13px] font-medium underline underline-offset-4 hover:opacity-80"
                                        >
                                            Ir al módulo de caja
                                        </Link>
                                    )}
                                </div>
                            </div>
                        )}

                        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
                            {/* 1. Fecha del registro (actual por defecto y deshabilitada) */}
                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="otro-ingreso-fecha"
                                    className="text-sm font-medium text-foreground"
                                >
                                    Fecha del registro
                                </Label>
                                <div className="relative">
                                    <Calendar className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                                    <input
                                        id="otro-ingreso-fecha"
                                        type="date"
                                        value={today.isoDate}
                                        disabled
                                        readOnly
                                        aria-describedby="otro-ingreso-fecha-hint"
                                        className="h-10 w-full rounded-md border border-border/80 bg-muted/60 pl-9 pr-3 text-sm text-muted-foreground tabular-nums cursor-not-allowed outline-none"
                                    />
                                </div>
                                <p
                                    id="otro-ingreso-fecha-hint"
                                    className="text-[13px] text-muted-foreground"
                                >
                                    Asignada automáticamente al día de hoy ({today.displayDate}).
                                </p>
                            </div>

                            {/* 2. Descripción */}
                            <div className="space-y-1.5">
                                <Label
                                    htmlFor="otro-ingreso-descripcion"
                                    className="text-sm font-medium text-foreground"
                                >
                                    Descripción
                                </Label>
                                <textarea
                                    id="otro-ingreso-descripcion"
                                    rows={3}
                                    disabled={isSubmitting}
                                    placeholder="Ej. Alquiler de espacio, reembolso de proveedor, ingreso por servicio adicional..."
                                    aria-invalid={Boolean(errors.descripcion)}
                                    {...register('descripcion')}
                                    className="w-full min-w-0 rounded-md border border-border/80 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 resize-y"
                                />
                                {errors.descripcion && (
                                    <p className="text-[13px] text-destructive">
                                        {errors.descripcion.message}
                                    </p>
                                )}
                            </div>

                            {/* 3. Monto y 4. Tipo de pago */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="otro-ingreso-monto"
                                        className="text-sm font-medium text-foreground"
                                    >
                                        Monto
                                    </Label>
                                    <div className="relative">
                                        <span
                                            aria-hidden="true"
                                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground select-none"
                                        >
                                            S/
                                        </span>
                                        <input
                                            id="otro-ingreso-monto"
                                            type="number"
                                            step="0.01"
                                            min="0.01"
                                            inputMode="decimal"
                                            disabled={isSubmitting}
                                            placeholder="0.00"
                                            aria-invalid={Boolean(errors.monto)}
                                            {...register('monto', { valueAsNumber: true })}
                                            className="h-10 w-full rounded-md border border-border/80 bg-background pl-9 pr-3 text-sm text-foreground tabular-nums placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20"
                                        />
                                    </div>
                                    {errors.monto && (
                                        <p className="text-[13px] text-destructive">
                                            {errors.monto.message}
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-1.5">
                                    <Label
                                        htmlFor="otro-ingreso-tipo-pago"
                                        className="text-sm font-medium text-foreground"
                                    >
                                        Tipo de pago
                                    </Label>
                                    <select
                                        id="otro-ingreso-tipo-pago"
                                        disabled={isSubmitting || metodosPago.length === 0}
                                        aria-invalid={Boolean(errors.tipoPagoId)}
                                        {...register('tipoPagoId')}
                                        className="h-10 w-full rounded-md border border-border/80 bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 cursor-pointer"
                                    >
                                        <option value="">Selecciona un tipo de pago</option>
                                        {metodosPago.map((mp) => (
                                            <option key={mp.id} value={mp.id}>
                                                {mp.nombre}
                                            </option>
                                        ))}
                                    </select>
                                    {errors.tipoPagoId ? (
                                        <p className="text-[13px] text-destructive">
                                            {errors.tipoPagoId.message}
                                        </p>
                                    ) : metodosPago.length === 0 ? (
                                        <p className="text-[13px] text-muted-foreground">
                                            No hay tipos de pago activos disponibles.
                                        </p>
                                    ) : null}
                                </div>
                            </div>

                            {/* Acciones */}
                            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    disabled={isSubmitting}
                                    onClick={() => handleDialogOpenChange(false)}
                                    className="h-10 px-4 text-sm cursor-pointer"
                                >
                                    Cancelar
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={isSubmitting || metodosPago.length === 0}
                                    className="h-10 px-5 text-sm font-medium gap-2 cursor-pointer"
                                >
                                    {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                                    <span>
                                        {isSubmitting ? 'Registrando...' : 'Registrar ingreso'}
                                    </span>
                                </Button>
                            </div>
                        </form>
                    </div>
                </DialogPrimitive.Popup>
            </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
    );
}
