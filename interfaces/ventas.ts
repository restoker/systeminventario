export interface VentasFilters {
    fecha: string; // Formato YYYY-MM-DD o ''
    mes: string; // Formato 01..12 o ''
    anio: string; // Formato YYYY o ''
    usuarioId: string; // 'all' | users.id
    search: string;
}

export interface VentaUsuarioOption {
    id: string;
    name: string;
    username: string;
    role: 'admin' | 'saler';
}

export interface VentaRow {
    id: string;
    codigoCorto: string;
    comprobanteId: string | null;
    numeroComprobante: string | null;
    tipoComprobanteNombre: string;
    comprobanteEstado: boolean | null;
    fechaIso: string;
    fechaFormateada: string;
    horaFormateada: string;
    clienteNombre: string;
    tipoDocumentoNombre: string | null;
    numeroDocumento: string | null;
    clienteTelefono: string | null;
    sucursalId: string;
    sucursalNombre: string;
    sucursalCodigo: string;
    vendedorId: string;
    vendedorNombre: string;
    metodoPagoId: string;
    metodoPagoNombre: string;
    subTotal: number;
    descuento: number;
    recargo: number;
    total: number;
    saldoPendiente: number;
    pagado: boolean;
    itemsCount: number;
    unidadesCount: number;
}

export interface VentasMetrics {
    totalVentas: number;
    montoTotal: number;
    ticketPromedio: number;
    ventasPagadas: number;
    ventasPendientes: number;
    ventasAnuladas: number;
    montoSaldoPendiente: number;
    montoDescuentos: number;
}

export interface VentasPaginatedResponse {
    ventas: VentaRow[];
    totalCount: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    metrics: VentasMetrics;
}

export interface VentaProductoDetalle {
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

export interface VentaDetalleData extends VentaRow {
    clienteDireccion: string | null;
    montoCobrado: number;
    items: VentaProductoDetalle[];
}
