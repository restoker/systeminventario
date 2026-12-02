export type OtroIngresoEstado = 'activo' | 'anulado';

export type OtroIngresoEstadoFiltro = 'all' | OtroIngresoEstado;

export type OtroIngresoOrdenFiltro =
    | 'recientes'
    | 'antiguos'
    | 'mayor_monto'
    | 'menor_monto';

export interface OtrosIngresosFilters {
    search: string;
    estado: OtroIngresoEstadoFiltro;
    tipoPagoId: string; // 'all' | tipoPago.id
    sucursalId: string; // 'all' | sucursal.id
    mes: string; // Formato YYYY-MM o ''
    dia: string; // Formato YYYY-MM-DD o ''
    sortBy: OtroIngresoOrdenFiltro;
}

export interface OtroIngresoRow {
    id: string;
    codigoCorto: string;
    monto: number;
    descripcion: string;
    estado: OtroIngresoEstado;
    isfromAdelanto: boolean;
    fechaIso: string;
    fechaFormateada: string;
    horaFormateada: string;
    cajaId: string;
    cajaCodigoCorto: string;
    cajaEstado: 'abierto' | 'cerrado' | null;
    sucursalId: string | null;
    sucursalNombre: string;
    sucursalCodigo: string | null;
    tipoPagoId: string;
    tipoPagoNombre: string;
    registradoPorNombre: string;
    comprobanteId: string | null;
    comprobanteNumero: string | null;
    comprobanteCliente: string | null;
}

export interface OtrosIngresosMetrics {
    totalRegistros: number;
    montoTotalActivo: number;
    promedioActivo: number;
    registrosActivos: number;
    registrosAnulados: number;
    montoAnulado: number;
}

export interface OtroIngresoEstadoCounts {
    all: number;
    activo: number;
    anulado: number;
}

export interface OtroIngresoMetodoPagoOption {
    id: string;
    nombre: string;
}

export interface OtroIngresoSucursalOption {
    id: string;
    nombre: string;
    codigo: string;
}
