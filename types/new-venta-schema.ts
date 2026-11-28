import { z } from "zod";

const optionalTelefonoValidator = z
    .string()
    .trim()
    .max(30, "El teléfono no puede exceder los 30 caracteres")
    .refine(
        (val) => val === "" || /^[+\d\s()-]+$/.test(val),
        { message: "El teléfono solo puede contener números, espacios, guiones o +" }
    )
    .refine(
        (val) => {
            if (val === "") return true;
            const digits = val.replace(/\D/g, "");
            return digits.length >= 7 && digits.length <= 15;
        },
        { message: "Ingresa un número de teléfono válido (entre 7 y 15 dígitos)" }
    );

const optionalDireccionValidator = z
    .string()
    .trim()
    .max(300, "La dirección no puede exceder los 300 caracteres")
    .refine(
        (val) => val === "" || val.length >= 3,
        { message: "La dirección debe tener al menos 3 caracteres" }
    );

export const ventaItemSchema = z.object({
    productoId: z.string().min(1, "El ID del producto es obligatorio"),
    cantidad: z.coerce
        .number({ error: "La cantidad debe ser un número válido" })
        .int("La cantidad debe ser un número entero")
        .positive("La cantidad debe ser mayor a 0"),
});

export const newVentaSchema = z.object({
    sucursalId: z.string().min(1, "La sucursal es obligatoria"),
    cajaId: z.string().optional(),
    tipoComprobanteId: z.string().optional().nullable(),
    tipoPagoId: z.string().min(1, "El método de pago es obligatorio"),
    tipoDocumentoId: z.string().optional().nullable(),
    numeroDocumento: z.string().trim().max(20, "Número de documento demasiado largo").optional().nullable(),
    clienteNombre: z.string().trim().max(200, "El nombre del cliente es demasiado largo").optional().nullable(),
    clienteDireccion: optionalDireccionValidator.optional().nullable(),
    clienteTelefono: optionalTelefonoValidator.optional().nullable(),
    descuento: z.coerce
        .number({ error: "El descuento debe ser un número válido" })
        .min(0, "El descuento no puede ser negativo")
        .default(0),
    montoRecibido: z.coerce
        .number({ error: "El monto recibido debe ser un número válido" })
        .min(0, "El monto recibido no puede ser negativo")
        .default(0),
    items: z
        .array(ventaItemSchema)
        .min(1, "Debes agregar al menos un producto para registrar la venta")
        .refine(
            (items) => new Set(items.map((item) => item.productoId)).size === items.length,
            { message: "No se permiten productos duplicados en el detalle de la venta." }
        ),
});

export type VentaItemInput = z.infer<typeof ventaItemSchema>;
export type NewVentaInput = z.input<typeof newVentaSchema>;
export type NewVentaValues = z.infer<typeof newVentaSchema>;

export const checkoutFormSchema = z.object({
    tipoComprobanteId: z.string().optional().default(""),
    tipoPagoId: z.string().min(1, "Selecciona un método de pago válido"),
    tipoDocumentoId: z.string().default(""),
    numeroDocumento: z.string().max(20, "Número de documento demasiado largo").default(""),
    clienteNombre: z.string().max(200, "El nombre del cliente es demasiado largo").default(""),
    clienteDireccion: optionalDireccionValidator.default(""),
    clienteTelefono: optionalTelefonoValidator.default(""),
    discountInput: z.string().default(""),
    montoRecibidoInput: z.string().default(""),
});

export type CheckoutFormInput = z.input<typeof checkoutFormSchema>;
export type CheckoutFormValues = z.infer<typeof checkoutFormSchema>;
