import type { Sucursal } from './sucursales';

export type ReciboEstadoFiltro = 'all' | 'pagado' | 'pendiente' | 'anulado';

export type ReciboOrdenFiltro = 'recientes' | 'antiguos' | 'mayor_monto' | 'menor_monto';

export interface RecibosFilters {
    search: string;
    mes: string; // Formato YYYY-MM o ''
    dia: string; // Formato YYYY-MM-DD o ''
    tipoRecibo: string; // 'all' | 'sin_comprobante' | tipoComprobante.id
    metodoPagoId: string; // 'all' | tipoPago.id
    estado: ReciboEstadoFiltro;
    sucursalId: string; // 'all' | sucursal.id
    sortBy: ReciboOrdenFiltro;
}

export interface ReciboRow {
    ventaId: string;
    comprobanteId: string | null;
    numeroRecibo: string;
    codigoCortoVenta: string;
    serie: string | null;
    correlativo: string | null;
    tipoReciboId: string | null;
    tipoReciboNombre: string;
    tipoReciboSunat: string;
    sinComprobante: boolean;
    fechaIso: string;
    fechaFormateada: string;
    horaFormateada: string;
    clienteNombre: string;
    tipoDocumentoNombre: string | null;
    numeroDocumento: string | null;
    clienteTelefono: string | null;
    clienteDireccion: string | null;
    sucursalId: string;
    sucursalNombre: string;
    sucursalCodigo: string;
    vendedorNombre: string;
    metodoPagoId: string;
    metodoPagoNombre: string;
    subTotal: number;
    descuento: number;
    recargo: number;
    total: number;
    saldoPendiente: number;
    pagado: boolean;
    comprobanteEstado: boolean | null;
    itemsCount: number;
    unidadesCount: number;
}

export interface ReciboProductoDetalle {
    id: string;
    productoId: string;
    nombre: string;
    codigo: string;
    unidad: string;
    cantidad: number;
    precio: number;
    descuento: number;
    precioTotal: number;
}

export interface ReciboRucInfo {
    id: string;
    numeroRuc: string;
    nombre: string;
    razonSocial: string | null;
    direccionFiscal: string | null;
}

export interface ReciboDetalleData extends ReciboRow {
    fechaTicket: string;
    horaTicket: string;
    opGravada: number;
    igv: number;
    montoRecibido: number;
    vuelto: number;
    sucursalDetalle: Sucursal;
    rucEmisor: ReciboRucInfo | null;
    items: ReciboProductoDetalle[];
}

export interface RecibosMetrics {
    totalRecibos: number;
    montoTotal: number;
    ticketPromedio: number;
    recibosPagados: number;
    recibosPendientes: number;
    recibosAnulados: number;
    montoSaldoPendiente: number;
    montoDescuentos: number;
    montoRecargos: number;
}

export interface TipoReciboCountOption {
    id: string; // 'all' | 'sin_comprobante' | tipoComprobante.id
    nombre: string;
    serie: string | null;
    count: number;
}

export interface ReciboSucursalOption {
    id: string;
    nombre: string;
    codigo: string;
}

export interface ReciboMetodoPagoOption {
    id: string;
    nombre: string;
}

export interface ReciboTipoOption {
    id: string;
    nombre: string;
    serie: string;
    nombreSunat: string | null;
}
