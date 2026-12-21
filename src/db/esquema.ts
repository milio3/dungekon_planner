// Tablas de la base de datos. Los datos del juego se guardan como `json` (no `jsonb`): `jsonb` reordena las
// claves y el motor y la interfaz dependen del orden en que el juego las define.

import { boolean, index, integer, json, pgTable, primaryKey, serial, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Cada versión del juego importada. Solo una está activa: la que usa el planificador. */
export const parches = pgTable("parches", {
  id: serial("id").primaryKey(),
  build: text("build").notNull(),
  huella: text("huella").notNull().unique(),
  fecha_juego: text("fecha_juego").notNull(),
  importado: timestamp("importado", { withTimezone: true }).notNull().defaultNow(),
  activo: boolean("activo").notNull().default(false),
  // Altas, bajas y cambios por fuente frente al parche anterior.
  resumen: json("resumen").$type<Record<string, { altas: string[]; bajas: string[]; cambios: string[] }>>().notNull().default({}),
});

/** Datos del motor: objetos, KON, únicos, Sigilos, gemas, talentos, ascendencias, talismanes, mascotas,
 * habilidades, apoyos, elixires, Cénit, Cubo y constantes; una fila por entrada de cada tabla del juego. */
export const catalogoFuentes = pgTable("catalogo_fuentes", {
  parche_id: integer("parche_id").notNull().references(() => parches.id, { onDelete: "cascade" }),
  fuente: text("fuente").notNull(),
  clave: text("clave").notNull(),
  datos: json("datos").notNull(),
}, (t) => [primaryKey({ columns: [t.parche_id, t.fuente, t.clave] })]);

/** Catálogo del editor por clase e idioma (nombres, descripciones, iconos y textos del juego), por secciones. */
export const catalogoEditor = pgTable("catalogo_editor", {
  parche_id: integer("parche_id").notNull().references(() => parches.id, { onDelete: "cascade" }),
  clase: text("clase").notNull(),
  idioma: text("idioma").notNull(),
  seccion: text("seccion").notNull(),
  datos: json("datos").notNull(),
}, (t) => [primaryKey({ columns: [t.parche_id, t.clase, t.idioma, t.seccion] })]);

/** Builds guardadas. Son públicas por su enlace; solo quien tiene el token de edición puede cambiarlas. */
export const builds = pgTable("builds", {
  id: uuid("id").primaryKey().defaultRandom(),
  nombre: text("nombre").notNull(),
  // Firma libre de quien la crea: no hay cuentas.
  autor: text("autor").notNull().default(""),
  clase: text("clase").notNull(),
  nivel: integer("nivel").notNull().default(1),
  datos: json("datos").$type<Record<string, unknown>>().notNull(),
  parche_id: integer("parche_id").references(() => parches.id, { onDelete: "set null" }),
  // SHA-256 del token: el token en claro solo lo tiene quien creó la build.
  token_hash: text("token_hash").notNull(),
  creada: timestamp("creada", { withTimezone: true }).notNull().defaultNow(),
  actualizada: timestamp("actualizada", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("ix_builds_actualizada").on(t.actualizada), index("ix_builds_clase").on(t.clase, t.actualizada)]);
