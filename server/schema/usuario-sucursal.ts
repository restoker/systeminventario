import { index, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { users } from "./auth-schema";
import { sucursal } from "./sucursal";

/**
 * Tabla intermedia (muchos a muchos) entre usuarios y sucursales.
 * Almacena asociaciones opcionales/referenciales entre usuarios y sucursales.
 * Tanto admin como saler pueden elegir en qué sucursal activa vender y abrir caja,
 * sin quedar restringidos a una única sucursal asignada.
 */
export const usuarioSucursal = pgTable(
    "usuario_sucursal",
    {
        userId: text("user_id")
            .notNull()
            .references(() => users.id, { onDelete: "cascade" }),
        sucursalId: text("sucursal_id")
            .notNull()
            .references(() => sucursal.id, { onDelete: "cascade" }),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [
        // Un usuario no puede estar asignado dos veces a la misma sucursal.
        primaryKey({ columns: [table.userId, table.sucursalId] }),
        // Acelera "¿qué usuarios pueden vender en esta sucursal?".
        index("usuario_sucursal_sucursal_id_idx").on(table.sucursalId),
    ],
);

export type UsuarioSucursal = typeof usuarioSucursal.$inferSelect;
export type NewUsuarioSucursal = typeof usuarioSucursal.$inferInsert;
