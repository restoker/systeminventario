import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { asc, eq } from 'drizzle-orm';
import { Store } from 'lucide-react';

import { api } from '@/lib/auth';
import db from '@/server';
import { sucursal } from '@/server/schema/sucursal';
import {
    getIngresosAvailableYears,
    getIngresosDiariosMes,
    getLimaToday,
    normalizeIngresosMesParam,
} from '@/server/queries/ingresos';
import SidebarAux, { type UserRole } from '@/app/(home)/_ui/Sidebar';
import type { IngresosSucursalOption } from '@/interfaces/ingresos';
import TableIngresos from './_ui/TableIngresos';

export const dynamic = 'force-dynamic';

interface PageProps {
    searchParams: Promise<{
        mes?: string;
        sucursalId?: string;
    }>;
}

export default async function IngresosPage({ searchParams }: PageProps) {
    const session = await api.getSession({ headers: await headers() });
    if (!session?.user) {
        return redirect('/login');
    }

    const userRole = session.user.role;
    if (userRole !== 'admin' && userRole !== 'saler') {
        return notFound();
    }

    const role: UserRole = userRole;
    const isAdmin = role === 'admin';
    const params = await searchParams;
    const today = getLimaToday();
    const selectedMes = normalizeIngresosMesParam(params.mes, today.isoMonth);

    let sucursalId = params.sucursalId?.trim() || 'all';
    let sucursales: IngresosSucursalOption[] = [];

    if (!isAdmin) {
        const usuarioSucursal = await db.query.usuarioSucursal.findFirst({
            where: { userId: session.user.id },
            with: {
                sucursal: true,
            },
        });

        if (!usuarioSucursal || !usuarioSucursal.sucursal) {
            return (
                <SidebarAux role={role}>
                    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                        <div className="rounded-full bg-amber-500/12 p-3 text-amber-700 dark:text-amber-300 mb-3">
                            <Store className="size-6" />
                        </div>
                        <h1 className="text-xl font-semibold text-foreground">
                            Sin sucursal asignada
                        </h1>
                        <p className="text-[15px] text-muted-foreground mt-1.5 max-w-md leading-relaxed">
                            Tu cuenta aún no tiene una sucursal asignada. Solicita a un
                            administrador que te asigne una sede para consultar los ingresos.
                        </p>
                    </div>
                </SidebarAux>
            );
        }

        sucursalId = usuarioSucursal.sucursalId;
        sucursales = [
            {
                id: usuarioSucursal.sucursal.id,
                nombre: usuarioSucursal.sucursal.nombre,
                codigo: usuarioSucursal.sucursal.codigo,
            },
        ];
    } else {
        sucursales = await db
            .select({
                id: sucursal.id,
                nombre: sucursal.nombre,
                codigo: sucursal.codigo,
            })
            .from(sucursal)
            .where(eq(sucursal.activo, true))
            .orderBy(asc(sucursal.nombre));
    }

    const [availableYears, initialData] = await Promise.all([
        getIngresosAvailableYears(),
        getIngresosDiariosMes(selectedMes, sucursalId),
    ]);

    return (
        <SidebarAux role={role}>
            <TableIngresos
                initialData={initialData}
                currentMonthIso={today.isoMonth}
                availableYears={availableYears}
                sucursales={sucursales}
                isAdmin={isAdmin}
            />
        </SidebarAux>
    );
}
