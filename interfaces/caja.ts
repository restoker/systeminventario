export type MotivoEgresoKey =
    | 'compras'
    | 'servicios'
    | 'remuneracion'
    | 'administrativo'
    | 'comision'
    | 'otros';

export interface CajaAbiertaData {
    id: string;
    montoApertura: number;
    fechaApertura: string | null;
    fechaAperturaFormateada: string;
    horaAperturaFormateada: string;
    usuarioNombre: string;
}

export interface CajaMetodoPagoResumen {
    tipoPagoId: string;
    nombre: string;
    monto: number;
    cantidad: number;
    porcentaje: number;
    esEfectivo: boolean;
}

export interface CajaOtroIngresoItem {
    id: string;
    descripcion: string;
    monto: number;
    tipoPagoId: string;
    tipoPagoNombre: string;
    registradoPor: string;
    fechaFormateada: string;
    horaFormateada: string;
}

export interface CajaEgresoItem {
    id: string;
    motivo: MotivoEgresoKey;
    motivoLabel: string;
    esCompra: boolean;
    tipoDocumento: string | null;
    comprobanteRef: string | null;
    descripcion: string;
    monto: number;
    registradoPor: string;
    fechaFormateada: string;
    horaFormateada: string;
}

export interface CajaMotivoEgresoResumen {
    motivo: MotivoEgresoKey;
    label: string;
    monto: number;
    cantidad: number;
}

export interface CajaAbiertaResumen {
    montoApertura: number;
    ingresosVentasTotal: number;
    ingresosVentasCount: number;
    metodosPagoVentas: CajaMetodoPagoResumen[];
    otrosIngresosTotal: number;
    otrosIngresosCount: number;
    otrosIngresos: CajaOtroIngresoItem[];
    egresosTotal: number;
    egresosCount: number;
    egresosComprasTotal: number;
    egresosComprasCount: number;
    otrosEgresosTotal: number;
    otrosEgresosCount: number;
    egresosPorMotivo: CajaMotivoEgresoResumen[];
    egresos: CajaEgresoItem[];
    saldoNetoCaja: number;
    efectivoEstimado: number | null;
}
