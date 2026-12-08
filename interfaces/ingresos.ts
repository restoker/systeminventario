export interface IngresosDiaRow {
    dia: number; // 1..31
    fechaIso: string; // YYYY-MM-DD
    fechaCorta: string; // ej. "08 dic"
    diaSemana: string; // ej. "Mar"
    esHoy: boolean;
    yape: number;
    plin: number;
    tarjeta: number;
    deposito: number;
    totalVirtual: number;
    efectivo: number;
    conBoletaFactura: number;
    sinBoletaFactura: number;
    totalGeneral: number;
    operacionesCount: number;
}

export interface IngresosMesTotals {
    yape: number;
    plin: number;
    tarjeta: number;
    deposito: number;
    totalVirtual: number;
    efectivo: number;
    conBoletaFactura: number;
    sinBoletaFactura: number;
    totalGeneral: number;
    operacionesCount: number;
    diasConMovimiento: number;
}

export interface IngresosSucursalOption {
    id: string;
    nombre: string;
    codigo: string;
}

export interface IngresosMensualesData {
    mes: string; // YYYY-MM
    anio: number;
    mesNumero: number; // 1..12
    daysInMonth: number;
    sucursalId: string; // 'all' | sucursal.id
    rows: IngresosDiaRow[];
    totals: IngresosMesTotals;
}
