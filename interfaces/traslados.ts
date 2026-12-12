export type TrasladoEstado =
    | 'pendiente'
    | 'recibido'
    | 'recibido_parcial'
    | 'cancelado';

export type TrasladoEstadoFiltro = 'all' | TrasladoEstado;

export interface TrasladosFilters {
    fecha: string; // Formato YYYY-MM-DD o ''
    dia: string; // Formato 01..31 o ''
    mes: string; // Formato 01..12 o ''
    anio: string; // Formato YYYY o ''
    estado: TrasladoEstadoFiltro;
    search: string;
}

export interface TrasladoRow {
    id: string;
    codigo: string;
    fechaIso: string;
    fechaFormateada: string;
    horaFormateada: string;
    estado: TrasladoEstado;
    motivo: string;
    observacion: string | null;
    sucursalOrigenId: string;
    sucursalOrigenNombre: string;
    sucursalOrigenCodigo: string;
    sucursalDestinoId: string;
    sucursalDestinoNombre: string;
    sucursalDestinoCodigo: string;
    creadoPorNombre: string;
    recibidoPorNombre: string | null;
    fechaEnvioFormateada: string | null;
    fechaRecepcionFormateada: string | null;
    itemsCount: number;
    unidadesEnviadas: number;
    unidadesRecibidas: number;
    primerProductoNombre: string | null;
}

export interface TrasladosMetrics {
    totalTraslados: number;
    recibidos: number;
    pendientes: number;
    parciales: number;
    cancelados: number;
    totalUnidadesEnviadas: number;
}

export interface TrasladosListResponse {
    traslados: TrasladoRow[];
    totalCount: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
    isDateFiltered: boolean;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    metrics: TrasladosMetrics;
}

export interface TrasladoProductoDetalle {
    id: string;
    productoId: string;
    nombre: string;
    codigo: string;
    unidad: string;
    cantidadEnviada: number;
    cantidadRecibida: number | null;
}

export interface TrasladoDetalleData extends TrasladoRow {
    items: TrasladoProductoDetalle[];
}
