export type EgresoMotivo =
    | 'compras'
    | 'servicios'
    | 'remuneracion'
    | 'administrativo'
    | 'comision'
    | 'otros';

export type EgresoTipoDocumento =
    | 'ticket'
    | 'boleta'
    | 'factura'
    | 'cheque'
    | 'sin comprobante';

export type EgresoEstado = 'activo' | 'anulado';

export type EgresoEstadoFiltro = 'all' | EgresoEstado;
export type EgresoMotivoFiltro = 'all' | EgresoMotivo;

export interface EgresosFilters {
    search: string;
    fecha: string; // YYYY-MM-DD o ''
    mes: string; // 01..12 o ''
    anio: string; // YYYY o ''
    motivo: EgresoMotivoFiltro;
    estado: EgresoEstadoFiltro;
    sucursalId: string; // 'all' | sucursal.id
}

export interface EgresoRow {
    id: string;
    codigoCorto: string;
    tipoDocumento: EgresoTipoDocumento;
    tipoDocumentoLabel: string;
    motivo: EgresoMotivo;
    motivoLabel: string;
    serie: string | null;
    numero: string | null;
    comprobanteRef: string | null;
    descripcion: string;
    monto: number;
    estado: EgresoEstado;
    fechaIso: string;
    fechaFormateada: string;
    horaFormateada: string;
    cajaId: string;
    sucursalId: string;
    sucursalNombre: string;
    sucursalCodigo: string;
    registradoPorNombre: string;
}

export interface EgresosMetrics {
    totalRegistros: number;
    montoTotalActivo: number;
    montoCompras: number;
    montoOtrosEgresos: number;
    registrosActivos: number;
    registrosAnulados: number;
    montoAnulado: number;
}

export interface EgresosPaginatedResponse {
    egresos: EgresoRow[];
    totalCount: number;
    currentPage: number;
    totalPages: number;
    pageSize: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    metrics: EgresosMetrics;
}

export interface EgresoSucursalOption {
    id: string;
    nombre: string;
    codigo: string;
}

export interface EgresoCajaAbiertaOption {
    id: string;
    sucursalId: string;
    sucursalNombre: string;
    sucursalCodigo: string;
}
