'use client';

import React, { useState } from 'react';
import { Loader2, Percent, RotateCcw, User } from 'lucide-react';
import { useAction } from 'next-safe-action/hooks';
import { toast } from 'sonner';

import type { ComisionVendedorOption } from '@/interfaces/comisiones';
import { upsertComisionVendedorAction } from '@/server/actions/comisiones/comisiones-actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';

interface SheetConfigComisionProps {
    vendedor: ComisionVendedorOption | null;
    defaultRate: number;
    montoVendidoPeriodo?: number;
    periodoLabel: string;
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

export default function SheetConfigComision({
    vendedor,
    defaultRate,
    montoVendidoPeriodo = 0,
    periodoLabel,
    open,
    onOpenChange,
}: SheetConfigComisionProps) {
    const initialPercentStr = vendedor ? (vendedor.tasaComision * 100).toFixed(2) : '';
    const [trackedKey, setTrackedKey] = useState<string>('');
    const [percentInput, setPercentInput] = useState<string>(initialPercentStr);

    const currentKey = open && vendedor ? `${vendedor.id}:${vendedor.tasaComision}` : '';
    if (currentKey && currentKey !== trackedKey) {
        setTrackedKey(currentKey);
        setPercentInput((vendedor!.tasaComision * 100).toFixed(2));
    }

    const { execute, status } = useAction(upsertComisionVendedorAction, {
        onSuccess: ({ data }) => {
            if (data?.ok) {
                toast.success(data.msg);
                onOpenChange(false);
            } else {
                toast.error(data?.msg || 'No se pudo guardar la comisión.');
            }
        },
        onError: () => {
            toast.error('Ocurrió un error al actualizar la tasa de comisión.');
        },
    });

    const isSaving = status === 'executing';
    const parsedPercent = parseFloat(percentInput);
    const isValidPercent = Number.isFinite(parsedPercent) && parsedPercent >= 0 && parsedPercent <= 100;
    const previewPayout = isValidPercent ? (montoVendidoPeriodo * parsedPercent) / 100 : 0;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!vendedor) return;
        if (!isValidPercent) {
            toast.error('Ingresa un porcentaje válido entre 0% y 100%.');
            return;
        }
        execute({
            vendedorId: vendedor.id,
            porcentaje: Number(parsedPercent.toFixed(2)),
        });
    };

    const handleResetToDefault = () => {
        if (!vendedor) return;
        execute({
            vendedorId: vendedor.id,
            porcentaje: null,
        });
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="w-full sm:max-w-md p-0 flex flex-col gap-0 overflow-hidden"
            >
                {vendedor && (
                    <>
                        <SheetHeader className="px-6 pt-6 pb-5 bg-muted/40 gap-2 text-left">
                            <div className="inline-flex items-center gap-1.5 w-fit rounded-md bg-background px-2.5 py-1 text-[13px] font-medium text-foreground">
                                <User className="size-3.5 text-muted-foreground" />
                                <span>
                                    {vendedor.origenTasa === 'personalizada'
                                        ? 'Tasa personalizada'
                                        : 'Usa tasa general'}
                                </span>
                            </div>

                            <SheetTitle className="text-xl font-semibold tracking-tight text-foreground leading-snug pr-6">
                                {vendedor.name}
                            </SheetTitle>

                            <SheetDescription className="text-[13px] text-muted-foreground leading-relaxed">
                                Define el porcentaje de comisión sobre las ventas válidas de este vendedor. La tasa general del sistema es {(defaultRate * 100).toFixed(2)}%.
                            </SheetDescription>
                        </SheetHeader>

                        <form
                            onSubmit={handleSubmit}
                            className="flex-1 overflow-y-auto px-6 py-6 flex flex-col justify-between gap-6"
                        >
                            <div className="space-y-5">
                                <div className="space-y-2">
                                    <Label htmlFor="porcentaje-comision" className="text-sm font-medium text-foreground">
                                        Porcentaje de comisión (%)
                                    </Label>
                                    <div className="relative">
                                        <Input
                                            id="porcentaje-comision"
                                            type="number"
                                            step="0.1"
                                            min="0"
                                            max="100"
                                            value={percentInput}
                                            onChange={(e) => setPercentInput(e.target.value)}
                                            placeholder="Ej. 3.5"
                                            className="h-11 pr-10 text-base tabular-nums bg-background border-border/80"
                                        />
                                        <Percent className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                        {[2, 3, 4, 5, 7.5, 10].map((preset) => (
                                            <button
                                                key={preset}
                                                type="button"
                                                onClick={() => setPercentInput(String(preset))}
                                                className="rounded-md bg-muted/65 hover:bg-muted px-2.5 py-1 text-[13px] font-medium text-foreground tabular-nums transition-[background-color] duration-150 cursor-pointer"
                                            >
                                                {preset}%
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="rounded-xl bg-muted/45 p-4 space-y-2">
                                    <div className="text-[13px] text-muted-foreground">
                                        Proyección con las ventas del periodo ({periodoLabel})
                                    </div>
                                    <div className="flex items-baseline justify-between gap-3">
                                        <span className="text-sm text-muted-foreground">
                                            Ventas válidas
                                        </span>
                                        <span className="text-sm font-medium text-foreground tabular-nums">
                                            {formatSoles(montoVendidoPeriodo)}
                                        </span>
                                    </div>
                                    <div className="rounded-lg bg-background px-3.5 py-2.5 flex items-baseline justify-between gap-3">
                                        <span className="text-sm font-medium text-foreground">
                                            Comisión estimada
                                        </span>
                                        <span className="text-lg font-semibold text-foreground tabular-nums">
                                            {formatSoles(previewPayout)}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-col gap-2.5">
                                <Button
                                    type="submit"
                                    disabled={isSaving || !isValidPercent}
                                    className="h-10 w-full text-sm font-medium cursor-pointer"
                                >
                                    {isSaving ? (
                                        <>
                                            <Loader2 className="size-4 animate-spin mr-2" />
                                            Guardando...
                                        </>
                                    ) : (
                                        'Guardar porcentaje personalizado'
                                    )}
                                </Button>

                                {vendedor.origenTasa === 'personalizada' && (
                                    <Button
                                        type="button"
                                        variant="secondary"
                                        disabled={isSaving}
                                        onClick={handleResetToDefault}
                                        className="h-10 w-full text-sm font-medium gap-1.5 cursor-pointer"
                                    >
                                        <RotateCcw className="size-3.5" />
                                        <span>
                                            Usar tasa general ({(defaultRate * 100).toFixed(2)}%)
                                        </span>
                                    </Button>
                                )}
                            </div>
                        </form>
                    </>
                )}
            </SheetContent>
        </Sheet>
    );
}
