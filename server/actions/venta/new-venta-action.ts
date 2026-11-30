'use server';

import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { and, desc, eq, ilike, inArray, sql } from 'drizzle-orm';

import db from '@/server';
import { api } from '@/lib/auth';
import { actionClient } from '@/lib/safe-action';
import { caja } from '@/server/schema/caja';
import { comprobante } from '@/server/schema/comprobante';
import { ingresos } from '@/server/schema/ingreso';
import { kardex } from '@/server/schema/kardex';
import { productoVenta } from '@/server/schema/producto-venta';
import { products } from '@/server/schema/products';
import { stockSucursal } from '@/server/schema/stock-sucursal';
import { tipoComprobante } from '@/server/schema/tipo-comprobante';
import { tipoDocumento } from '@/server/schema/tipo-documento';
import { tipoPago } from '@/server/schema/tipo-pago';
import { venta } from '@/server/schema/venta';
import { newVentaSchema } from '@/types/new-venta-schema';

const FALLBACK_PAGOS: Record<string, string> = {
    'pago-efectivo': 'Efectivo',
    'pago-tarjeta': 'Tarjeta',
    'pago-plin': 'PLIN',
    'pago-yape': 'YAPE',
    'pago-deposito': 'Deposito',
    'pago-falta-pagar': 'Falta pagar',
};

function round2(value: number): number {
    return Number(value.toFixed(2));
}

export const newVentaAction = actionClient
    .inputSchema(newVentaSchema)
    .action(async ({ parsedInput }) => {
        try {
            // 1. Autenticación y autorización
            const session = await api.getSession({ headers: await headers() });
            if (!session?.user) {
                return { ok: false as const, msg: 'No autorizado para registrar ventas.' };
            }

            const role = session.user.role;
            if (role !== 'admin' && role !== 'saler') {
                return {
                    ok: false as const,
                    msg: 'Permiso denegado: Tu usuario no tiene permisos para realizar ventas.',
                };
            }

            const {
                sucursalId,
                cajaId,
                tipoComprobanteId,
                tipoPagoId,
                tipoDocumentoId,
                numeroDocumento,
                clienteNombre,
                clienteDireccion,
                clienteTelefono,
                descuento: descuentoInput,
                montoRecibido: montoRecibidoInput,
                items,
            } = parsedInput;

            // Si es vendedor (saler), verificar que tenga asignada esta sucursal
            if (role === 'saler') {
                const asignacion = await db.query.usuarioSucursal.findFirst({
                    where: {
                        userId: session.user.id,
                        sucursalId,
                    },
                });

                if (!asignacion) {
                    return {
                        ok: false as const,
                        msg: 'Permiso denegado: No tienes asignada esta sucursal para vender.',
                    };
                }
            }

            // 2. Verificar que la sucursal exista y esté activa
            const sucursalTarget = await db.query.sucursal.findFirst({
                where: { id: sucursalId },
            });

            if (!sucursalTarget || sucursalTarget.activo === false) {
                return {
                    ok: false as const,
                    msg: 'La sucursal seleccionada no existe o se encuentra inactiva.',
                };
            }

            // 2.1 Si se envió tipoComprobanteId, validar que exista en la base de datos y esté activo
            if (tipoComprobanteId) {
                const tipoComprobanteExiste = await db.query.tipoComprobante.findFirst({
                    where: { id: tipoComprobanteId },
                });

                if (!tipoComprobanteExiste) return { ok: false as const, msg: 'No se encontró el tipo de comprobante enviado.', };

                if (tipoComprobanteExiste.estado === false) return {
                    ok: false as const, msg: 'El tipo de comprobante seleccionado se encuentra inactivo.',
                };
            }

            // 3. Cargar configuración global (porcentaje de recargo por tarjeta) y productos del catálogo
            const [config, productosDb] = await Promise.all([
                db.query.configuracion.findFirst(),
                db
                    .select({
                        id: products.id,
                        name: products.name,
                        codigo: products.codigo,
                        precioVenta: products.precioVenta,
                        precioCompra: products.precioCompra,
                    })
                    .from(products)
                    .where(
                        inArray(
                            products.id,
                            items.map((item) => item.productoId)
                        )
                    ),
            ]);

            if (productosDb.length !== items.length) {
                return {
                    ok: false as const,
                    msg: 'Uno o más productos del carrito ya no existen en el catálogo.',
                };
            }

            const productosMap = new Map(productosDb.map((p) => [p.id, p]));

            // 4. Transacción atómica:
            //    caja -> tipoPago -> tipoComprobante (correlativo++) -> comprobante ->
            //    venta -> productos_venta -> stock_sucursal (FOR UPDATE & resta) ->
            //    kardex (SALIDA / VENTA) -> ingresos
            const resultado = await db.transaction(async (tx) => {
                const fechaActual = new Date();

                // 4.1 Verificar caja abierta en la sucursal (si se envió cajaId, priorizarla)
                const [cajaAbierta] = await tx
                    .select()
                    .from(caja)
                    .where(
                        cajaId
                            ? and(
                                eq(caja.id, cajaId),
                                eq(caja.sucursalId, sucursalId),
                                eq(caja.estado, 'abierto')
                            )
                            : and(
                                eq(caja.sucursalId, sucursalId),
                                eq(caja.estado, 'abierto')
                            )
                    )
                    .limit(1);

                if (!cajaAbierta) {
                    throw new Error(
                        'Operación denegada: No hay una caja abierta en esta sucursal.'
                    );
                }

                // 4.2 Resolver método de pago (soporta ID real de BD o fallback si aún no se sembró tipo_pago)
                let [tipoPagoTarget] = await tx
                    .select()
                    .from(tipoPago)
                    .where(eq(tipoPago.id, tipoPagoId))
                    .limit(1);

                if (!tipoPagoTarget && FALLBACK_PAGOS[tipoPagoId]) {
                    const fallbackName = FALLBACK_PAGOS[tipoPagoId];
                    const [byName] = await tx
                        .select()
                        .from(tipoPago)
                        .where(ilike(tipoPago.nombre, fallbackName))
                        .limit(1);

                    if (byName) {
                        tipoPagoTarget = byName;
                    } else {
                        const [createdPago] = await tx
                            .insert(tipoPago)
                            .values({ nombre: fallbackName, estado: true })
                            .returning();
                        tipoPagoTarget = createdPago;
                    }
                }

                if (!tipoPagoTarget || tipoPagoTarget.estado === false) {
                    throw new Error('El método de pago seleccionado no es válido o está inactivo.');
                }

                const pagoNombreLower = tipoPagoTarget.nombre.toLowerCase();
                const isTarjeta = pagoNombreLower.includes('tarjeta');
                const isFaltaPagar =
                    pagoNombreLower.includes('falta pagar') ||
                    pagoNombreLower.includes('credito') ||
                    pagoNombreLower.includes('crédito');

                // 4.3 Validar y resolver tipo de comprobante (solo si NO es "Falta pagar")
                let tipoCompTarget: (typeof tipoComprobante.$inferSelect) | undefined;

                if (!isFaltaPagar) {
                    if (!tipoComprobanteId) {
                        throw new Error('Debes seleccionar un tipo de comprobante para esta venta.');
                    }

                    const [foundComp] = await tx
                        .select()
                        .from(tipoComprobante)
                        .where(eq(tipoComprobante.id, tipoComprobanteId))
                        .limit(1);

                    if (!foundComp) {
                        throw new Error('No se encontró el tipo de comprobante enviado.');
                    }

                    if (foundComp.estado === false) {
                        throw new Error('El tipo de comprobante seleccionado se encuentra inactivo.');
                    }

                    tipoCompTarget = foundComp;
                }

                // 4.4 Validar datos del cliente según tipo de comprobante y documento
                const cleanNumDoc = numeroDocumento?.trim() || '';
                const cleanNombre = clienteNombre?.trim() || 'CLIENTE VARIOS';
                const cleanDireccion = clienteDireccion?.trim() || null;
                const cleanTelefono = clienteTelefono?.trim() || null;

                let resolvedTipoDocId: string | null = null;
                let resolvedTipoDocNombre = 'Sin Documento';

                if (tipoDocumentoId && !tipoDocumentoId.startsWith('doc-')) {
                    const [docDb] = await tx
                        .select()
                        .from(tipoDocumento)
                        .where(eq(tipoDocumento.id, tipoDocumentoId))
                        .limit(1);
                    if (docDb) {
                        resolvedTipoDocId = docDb.id;
                        resolvedTipoDocNombre = docDb.nombre;
                    }
                } else if (tipoDocumentoId === 'doc-dni') {
                    resolvedTipoDocNombre = 'DNI';
                } else if (tipoDocumentoId === 'doc-ruc') {
                    resolvedTipoDocNombre = 'RUC';
                }

                const isFactura = !isFaltaPagar && Boolean(tipoCompTarget?.nombre.toLowerCase().includes('factura'));
                if (isFactura && cleanNumDoc.replace(/\D/g, '').length !== 11) {
                    throw new Error(
                        'Para emitir Factura debes ingresar un número de RUC válido de 11 dígitos.'
                    );
                }

                const isDni = resolvedTipoDocNombre.toUpperCase() === 'DNI';
                if (isDni && cleanNumDoc.length > 0 && cleanNumDoc !== '00000000' && cleanNumDoc.replace(/\D/g, '').length !== 8) {
                    throw new Error('El número de DNI debe contener 8 dígitos.');
                }

                const finalNumDoc = cleanNumDoc || '00000000';

                // 4.5 Calcular totales autoritativos en servidor (precios de BD + descuento + recargo tarjeta)
                const subTotalBruto = round2(
                    items.reduce((acc, item) => {
                        const prod = productosMap.get(item.productoId)!;
                        return acc + Number(prod.precioVenta || 0) * item.cantidad;
                    }, 0)
                );

                if (subTotalBruto <= 0) {
                    throw new Error('El importe total de los productos debe ser mayor a S/ 0.00.');
                }

                const descuentoAplicado = round2(
                    Math.min(Math.max(0, descuentoInput || 0), subTotalBruto)
                );
                const subtotalNeto = round2(Math.max(0, subTotalBruto - descuentoAplicado));

                // Recargo por pago con tarjeta (configurado en tabla configuracion, por defecto 5%)
                const porcentajeRecargo = isTarjeta ? Number(config?.recargoTarjeta ?? 0.05) : 0;
                const montoRecargo =
                    isTarjeta && subtotalNeto > 0
                        ? round2(subtotalNeto * porcentajeRecargo)
                        : 0;

                const totalFinal = round2(subtotalNeto + montoRecargo);

                // Desglose tributario SUNAT (IGV 18% incluido en el importe neto con descuento)
                const opGravada = subtotalNeto > 0 ? round2(subtotalNeto / 1.18) : 0;
                const igvCalculado = subtotalNeto > 0 ? round2(subtotalNeto - opGravada) : 0;

                // Liquidación de pago, vuelto y saldo pendiente
                const montoRecibido = round2(Math.max(0, montoRecibidoInput || 0));

                if (!isFaltaPagar && montoRecibido + 0.001 < totalFinal) {
                    throw new Error(
                        `El monto recibido (S/ ${montoRecibido.toFixed(2)}) es menor al total a cobrar (S/ ${totalFinal.toFixed(2)}).`
                    );
                }

                const montoIngresado = isFaltaPagar
                    ? round2(Math.min(montoRecibido, totalFinal))
                    : totalFinal;

                const saldoPendiente = isFaltaPagar
                    ? round2(Math.max(0, totalFinal - montoIngresado))
                    : 0;

                const pagado = saldoPendiente <= 0;
                const vuelto = round2(Math.max(0, montoRecibido - totalFinal));

                // 4.6 y 4.7 Si NO es "Falta pagar": incrementar correlativo atómicamente y generar el comprobante.
                //           Si es "Falta pagar": NO se incrementa correlativo ni se genera comprobante.
                let updatedTipoComp: (typeof tipoComprobante.$inferSelect) | null = null;
                let nuevoComprobante: (typeof comprobante.$inferSelect) | null = null;
                let correlativoFormateado: string | null = null;
                let numeroComprobanteCompleto: string | null = null;

                if (!isFaltaPagar && tipoCompTarget) {
                    const [incrementedComp] = await tx
                        .update(tipoComprobante)
                        .set({
                            correlative: sql`${tipoComprobante.correlative} + 1`,
                            numero: sql`lpad((${tipoComprobante.correlative} + 1)::text, 8, '0')`,
                            updatedAt: fechaActual,
                        })
                        .where(eq(tipoComprobante.id, tipoCompTarget.id))
                        .returning();

                    updatedTipoComp = incrementedComp;
                    correlativoFormateado = String(incrementedComp.correlative).padStart(8, '0');
                    numeroComprobanteCompleto = `${incrementedComp.serie}-${correlativoFormateado}`;

                    const [insertedComprobante] = await tx
                        .insert(comprobante)
                        .values({
                            numero: numeroComprobanteCompleto,
                            monto: totalFinal,
                            estado: true,
                            direccion: cleanDireccion,
                            telefono: cleanTelefono,
                            numeroDocumento: finalNumDoc,
                            nombre: cleanNombre,
                            createdByUserId: session.user.id,
                            tipoDocumentoId: resolvedTipoDocId,
                            tipoComprobanteId: incrementedComp.id,
                            rucId: incrementedComp.rucId ?? sucursalTarget.rucId ?? null,
                        })
                        .returning();

                    nuevoComprobante = insertedComprobante;
                }

                const rucIdFinal = updatedTipoComp?.rucId ?? sucursalTarget.rucId ?? null;

                // 4.8 Registrar la venta principal (si es "Falta pagar", comprobanteId queda en null)
                const [nuevaVenta] = await tx
                    .insert(venta)
                    .values({
                        cliente: cleanNombre,
                        numeroDocumento: finalNumDoc,
                        telefono: cleanTelefono,
                        direccion: cleanDireccion,
                        pagado,
                        recargo: montoRecargo,
                        subTotal: subTotalBruto,
                        descuento: descuentoAplicado,
                        total: totalFinal,
                        saldoPendiente,
                        sucursalId,
                        metodoPagoId: tipoPagoTarget.id,
                        comprobanteId: nuevoComprobante?.id ?? null,
                        cajaId: cajaAbierta.id,
                        vendedor: session.user.id,
                        rucId: rucIdFinal,
                    })
                    .returning();

                // 4.9 Registrar detalle de productos vendidos (productos_venta) distribuyendo descuento proporcionalmente
                let descuentoRestante = descuentoAplicado;
                const detalleProductosValues = items.map((item, idx) => {
                    const prod = productosMap.get(item.productoId)!;
                    const precioUnitario = round2(Number(prod.precioVenta || 0));
                    const importeLineaBruto = round2(precioUnitario * item.cantidad);

                    let descuentoLinea = 0;
                    if (descuentoAplicado > 0 && subTotalBruto > 0) {
                        if (idx === items.length - 1) {
                            descuentoLinea = round2(Math.min(descuentoRestante, importeLineaBruto));
                        } else {
                            descuentoLinea = round2(
                                Math.min(
                                    (importeLineaBruto / subTotalBruto) * descuentoAplicado,
                                    importeLineaBruto,
                                    descuentoRestante
                                )
                            );
                            descuentoRestante = round2(Math.max(0, descuentoRestante - descuentoLinea));
                        }
                    }

                    const precioTotalLinea = round2(Math.max(0, importeLineaBruto - descuentoLinea));

                    return {
                        cantidad: item.cantidad,
                        precio: precioUnitario,
                        descuento: descuentoLinea,
                        productId: item.productoId,
                        precioTotal: precioTotalLinea,
                        ventaId: nuevaVenta.id,
                    };
                });

                await tx.insert(productoVenta).values(detalleProductosValues);

                // 4.10 Afectar el inventario (stock_sucursal con bloqueo FOR UPDATE) y registrar Kardex por producto
                for (const item of items) {
                    const prod = productosMap.get(item.productoId)!;

                    const [existingStock] = await tx
                        .select()
                        .from(stockSucursal)
                        .where(
                            and(
                                eq(stockSucursal.productoId, item.productoId),
                                eq(stockSucursal.sucursalId, sucursalId)
                            )
                        )
                        .for('update')
                        .limit(1);

                    if (!existingStock || existingStock.cantidad < item.cantidad) {
                        const disponible = existingStock?.cantidad ?? 0;
                        throw new Error(
                            `Stock insuficiente para "${prod.name}" (${prod.codigo}). Disponible: ${disponible}, solicitado: ${item.cantidad}.`
                        );
                    }

                    const stockAnterior = existingStock.cantidad;
                    const stockActual = stockAnterior - item.cantidad;

                    await tx
                        .update(stockSucursal)
                        .set({
                            cantidad: stockActual,
                            updatedAt: fechaActual,
                        })
                        .where(eq(stockSucursal.id, existingStock.id));

                    // Obtener último movimiento en Kardex para secuencia correlativa y costo promedio vigente
                    const [lastKardex] = await tx
                        .select({
                            secuencia: kardex.secuencia,
                            costoPromedio: kardex.costoPromedio,
                        })
                        .from(kardex)
                        .where(
                            and(
                                eq(kardex.productoId, item.productoId),
                                eq(kardex.sucursalId, sucursalId)
                            )
                        )
                        .orderBy(desc(kardex.secuencia))
                        .limit(1);

                    const secuencia = (lastKardex?.secuencia ?? 0) + 1;
                    const costoCompraNum = Math.max(0, Number(prod.precioCompra ?? 0));
                    const costoPromedioNum = Math.max(
                        0,
                        Number(lastKardex?.costoPromedio ?? costoCompraNum)
                    );
                    const precioVentaNum = Math.max(0, Number(prod.precioVenta ?? 0));

                    const detalleKardex = [
                        numeroComprobanteCompleto && updatedTipoComp
                            ? `Venta POS ${numeroComprobanteCompleto} (${updatedTipoComp.nombre})`
                            : 'Venta POS (Pendiente de pago - Sin comprobante)',
                        `Cliente: ${cleanNombre}`,
                        `Pago: ${tipoPagoTarget.nombre}`,
                        isTarjeta && montoRecargo > 0
                            ? `Recargo tarjeta: S/ ${montoRecargo.toFixed(2)}`
                            : null,
                    ]
                        .filter(Boolean)
                        .join(' | ');

                    await tx.insert(kardex).values({
                        secuencia,
                        tipoMovimiento: 'SALIDA',
                        motivo: 'VENTA',
                        detalleMotivo: detalleKardex,
                        origenTipo: 'VENTA',
                        origenId: nuevaVenta.id,
                        cantidad: item.cantidad,
                        stockAnterior,
                        stockActual,
                        costoUnitario: costoCompraNum.toFixed(4),
                        costoPromedio: costoPromedioNum.toFixed(4),
                        precioVentaUnitario: precioVentaNum.toFixed(2),
                        fecha: fechaActual,
                        comprobanteRef: numeroComprobanteCompleto,
                        productoId: item.productoId,
                        sucursalId,
                        usuarioId: session.user.id,
                    });
                }

                // 4.11 Registrar el ingreso en caja (monto total con recargo de tarjeta, o adelanto en crédito)
                let ingresoId: string | null = null;
                if (montoIngresado > 0) {
                    const descripcionIngreso = [
                        numeroComprobanteCompleto && updatedTipoComp
                            ? `Venta ${numeroComprobanteCompleto} (${updatedTipoComp.nombre})`
                            : 'Venta pendiente de pago (Sin comprobante)',
                        `Cliente: ${cleanNombre}`,
                        `Método: ${tipoPagoTarget.nombre}`,
                        isTarjeta && montoRecargo > 0
                            ? `incl. recargo tarjeta ${(porcentajeRecargo * 100).toFixed(1)}% (+S/ ${montoRecargo.toFixed(2)})`
                            : null,
                        isFaltaPagar && saldoPendiente > 0
                            ? `Adelanto (saldo pendiente: S/ ${saldoPendiente.toFixed(2)})`
                            : null,
                    ]
                        .filter(Boolean)
                        .join(' — ');

                    const [nuevoIngreso] = await tx
                        .insert(ingresos)
                        .values({
                            monto: montoIngresado,
                            descripcion: descripcionIngreso,
                            estado: 'activo',
                            otros: false,
                            isfromAdelanto: isFaltaPagar && saldoPendiente > 0,
                            cajaId: cajaAbierta.id,
                            createdByUserId: session.user.id,
                            tipoPagoId: tipoPagoTarget.id,
                            comprobanteId: nuevoComprobante?.id ?? null,
                        })
                        .returning();

                    ingresoId = nuevoIngreso.id;
                }

                const compSunat = updatedTipoComp
                    ? updatedTipoComp.nombreSunat ||
                    (updatedTipoComp.nombre.toLowerCase().includes('factura')
                        ? 'FACTURA ELECTRÓNICA'
                        : updatedTipoComp.nombre.toLowerCase().includes('boleta')
                            ? 'BOLETA DE VENTA ELECTRÓNICA'
                            : 'TICKET DE VENTA')
                    : 'SIN COMPROBANTE';

                return {
                    ventaId: nuevaVenta.id,
                    sinComprobante: !nuevoComprobante,
                    comprobanteId: nuevoComprobante?.id ?? null,
                    ingresoId,
                    tipoComprobanteId: updatedTipoComp?.id ?? null,
                    tipoComprobanteNombre: updatedTipoComp?.nombre ?? 'Sin Comprobante',
                    tipoComprobanteSunat: compSunat,
                    serie: updatedTipoComp?.serie ?? null,
                    correlativo: correlativoFormateado,
                    numeroComprobante: numeroComprobanteCompleto,
                    tipoPagoId: tipoPagoTarget.id,
                    tipoPagoNombre: tipoPagoTarget.nombre,
                    tipoDocumentoNombre: resolvedTipoDocNombre,
                    numeroDocumento: finalNumDoc,
                    clienteNombre: cleanNombre,
                    clienteDireccion: cleanDireccion ?? undefined,
                    clienteTelefono: cleanTelefono ?? undefined,
                    subTotal: subTotalBruto,
                    descuento: descuentoAplicado,
                    opGravada,
                    igv: igvCalculado,
                    porcentajeRecargo,
                    recargo: montoRecargo,
                    total: totalFinal,
                    montoRecibido,
                    vuelto,
                    saldoPendiente,
                    pagado,
                    fechaIso: fechaActual.toISOString(),
                };
            });

            // 5. Revalidar las rutas impactadas (POS, ventas, caja, inventario, kardex, clientes, devoluciones)
            revalidatePath('/dashboard/pos');
            revalidatePath('/dashboard/ventas');
            revalidatePath('/dashboard/caja');
            revalidatePath('/dashboard/inventario');
            revalidatePath('/dashboard/inventario/stock');
            revalidatePath('/dashboard/inventario/kardex');
            revalidatePath('/dashboard/clientes');
            revalidatePath('/dashboard/devoluciones');
            revalidatePath('/dashboard/recibos');
            revalidatePath('/dashboard/comisiones');

            return {
                ok: true as const,
                msg: resultado.sinComprobante
                    ? `Venta registrada como pendiente de pago (${resultado.tipoPagoNombre}) sin emisión de comprobante.`
                    : `Venta registrada correctamente • Comprobante ${resultado.numeroComprobante} emitido.`,
                data: resultado,
            };
        } catch (e: unknown) {
            // console.error('Error en newVentaAction:', e);
            const message =
                e instanceof Error
                    ? e.message
                    : 'Error inesperado al registrar la venta.';
            return {
                ok: false as const,
                msg: message,
            };
        }
    });
