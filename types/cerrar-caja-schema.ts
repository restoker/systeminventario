import z from "zod";

export const cerrarCajaSchema = z.object({
    cajaId: z.string().min(1, 'El identificador de la caja es requerido'),
    montoCierre: z.coerce
        .number()
        .refine((val) => Number.isFinite(val), 'El monto de cierre debe ser un número válido')
        .optional(),
});

export type CerrarCajaActionInput = z.infer<typeof cerrarCajaSchema>;
