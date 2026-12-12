import { z } from 'zod';

export const MOTIVOS_EGRESO = [
    'compras',
    'servicios',
    'remuneracion',
    'administrativo',
    'comision',
    'otros',
] as const;

export const TIPOS_DOCUMENTO_EGRESO = [
    'sin comprobante',
    'boleta',
    'factura',
    'ticket',
    'cheque',
] as const;

export const nuevoEgresoSchema = z.object({
    motivo: z.enum(MOTIVOS_EGRESO, {
        error: 'Selecciona un motivo válido para el egreso',
    }),
    tipoDocumento: z.enum(TIPOS_DOCUMENTO_EGRESO, {
        error: 'Selecciona un tipo de documento válido',
    }),
    serie: z
        .string()
        .trim()
        .max(20, 'La serie no puede superar los 20 caracteres')
        .optional()
        .default(''),
    numero: z
        .string()
        .trim()
        .max(40, 'El número no puede superar los 40 caracteres')
        .optional()
        .default(''),
    fecha: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Selecciona una fecha válida'),
    descripcion: z
        .string()
        .trim()
        .min(3, 'Ingresa una descripción de al menos 3 caracteres')
        .max(500, 'La descripción no puede superar los 500 caracteres'),
    monto: z
        .number({ error: 'Ingresa un monto numérico válido' })
        .finite('El monto debe ser un número válido')
        .positive('El monto debe ser mayor a 0')
        .max(10_000_000, 'El monto excede el límite permitido'),
    cajaId: z.string().trim().min(1, 'Selecciona una caja abierta'),
});

export type NuevoEgresoInput = z.input<typeof nuevoEgresoSchema>;
export type NuevoEgresoValues = z.output<typeof nuevoEgresoSchema>;
