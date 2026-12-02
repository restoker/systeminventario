import { z } from 'zod';

export const nuevoOtroIngresoSchema = z.object({
    fechaRegistro: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de registro no tiene un formato válido'),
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
    tipoPagoId: z.string().trim().min(1, 'Selecciona un tipo de pago'),
    sucursalId: z.string().trim().optional(),
});

export type NuevoOtroIngresoValues = z.infer<typeof nuevoOtroIngresoSchema>;
