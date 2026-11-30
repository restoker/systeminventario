export type ComisionVistaModo = 'detalle' | 'diario';

export interface ComisionesFilters {
    mes: string; // Formato YYYY-MM
    hastaDia: number; // 1..31 (corte dentro del mes seleccionado)
    vendedorId: string; // 'all' | user.id
    sucursalId: string; // 'all' | sucursal.id
    search: string;
}

export interface ComisionVendedorOption {
    id: string;
    name: string;
    email: string;
    role: 'admin' | 'saler';
    tasaComision: number; // Decimal 0..1 (ej. 0.03 = 3%)
    origenTasa: 'personalizada' | 'general';
}

export interface ComisionSucursalOption {
    id: string;
    nombre: string;
    codigo: string;
}

export interface ComisionVentaRow {
    ventaId: string;
    fechaIso: string;
    diaKey: string; // YYYY-MM-DD en America/Lima
    diaNumero: number;
    fechaFormateada: string;
    diaHeaderLabel: string;
    horaFormateada: string;
    numeroRecibo: string;
    tipoReciboNombre: string;
    vendedorId: string;
    vendedorNombre: string;
    sucursalId: string;
    sucursalNombre: string;
    clienteNombre: string;
    metodoPagoNombre: string;
    totalVenta: number;
    saldoPendiente: number;
    pagado: boolean;
    anulado: boolean;
    porcentajeComision: number; // Decimal 0..1
    origenComision: 'personalizada' | 'general';
    montoComision: number; // 0 si anulado
}

export interface ComisionDiaResumen {
    diaKey: string; // YYYY-MM-DD
    diaNumero: number;
    fechaFormateada: string;
    diaHeaderLabel: string;
    totalVentas: number;
    ventasValidas: number;
    ventasAnuladas: number;
    vendedoresCount: number;
    montoVendido: number;
    montoComision: number;
    tasaPromedio: number;
}

export interface ComisionVendedorResumen {
    vendedorId: string;
    vendedorNombre: string;
    tasaComision: number;
    origenTasa: 'personalizada' | 'general';
    totalVentas: number;
    ventasValidas: number;
    ventasAnuladas: number;
    ventasConSaldo: number;
    montoVendido: number;
    totalAPagar: number;
}

export interface ComisionesMetrics {
    totalVentas: number;
    ventasValidas: number;
    ventasAnuladas: number;
    ventasConSaldo: number;
    montoTotalVendido: number;
    totalComisionAPagar: number;
    comisionPromedioDiaria: number;
    diasConVentas: number;
    tasaEfectivaPromedio: number;
}
