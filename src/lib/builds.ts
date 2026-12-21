// Operaciones sobre las builds guardadas.

import { desc, eq, inArray } from "drizzle-orm";
import { conectar } from "../db/cliente";
import { builds, parches } from "../db/esquema";
import { CLASES, personajeDesde } from "../motor/motor";
import { hashToken, mismosHashes, nuevoToken } from "./tokens";

export const MAXIMO_BYTES = 256 * 1024;
const LARGO_NOMBRE = 80;
const LARGO_AUTOR = 40;

export interface ResumenBuild {
  id: string;
  nombre: string;
  autor: string;
  clase: string;
  nivel: number;
  actualizada: Date;
}

/** Como `personajes.guardar` de dungekon: solo los campos del personaje, sin el ajuste calculado. */
export function limpiarDatos(datos: Record<string, any>): Record<string, unknown> {
  const limpio: Record<string, unknown> = { ...personajeDesde(datos), ajuste: [] };
  const nivelEnemigo = Number(datos.nivel_enemigo);
  if (Number.isInteger(nivelEnemigo) && nivelEnemigo >= 1 && nivelEnemigo <= 100000) limpio.nivel_enemigo = nivelEnemigo;
  return limpio;
}

export function limpiarNombre(nombre: unknown): string {
  return String(nombre ?? "").replace(/\s+/g, " ").trim().slice(0, LARGO_NOMBRE) || "Build nueva";
}

export function limpiarAutor(autor: unknown): string {
  return String(autor ?? "").replace(/\s+/g, " ").trim().slice(0, LARGO_AUTOR);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const idValido = (id: string | undefined): id is string => Boolean(id && UUID.test(id));

async function parcheActivo(): Promise<number | null> {
  const db = await conectar();
  const [fila] = await db.select({ id: parches.id }).from(parches).where(eq(parches.activo, true)).limit(1);
  return fila?.id ?? null;
}

/** Las más recientes; con `clase`, solo las de esa clase. */
export async function listar(limite: number, clase = ""): Promise<ResumenBuild[]> {
  const db = await conectar();
  return db.select({ id: builds.id, nombre: builds.nombre, autor: builds.autor, clase: builds.clase, nivel: builds.nivel, actualizada: builds.actualizada })
    .from(builds).where(clase && claseValida(clase) ? eq(builds.clase, clase) : undefined)
    .orderBy(desc(builds.actualizada)).limit(limite);
}

/** De esos identificadores, los que siguen existiendo. */
export async function existentes(ids: string[]): Promise<string[]> {
  const validos = ids.filter(idValido).slice(0, 200);
  if (!validos.length) return [];
  const db = await conectar();
  return (await db.select({ id: builds.id }).from(builds).where(inArray(builds.id, validos))).map((f) => f.id);
}

/** Como `listar`, con los datos de cada build para su previsualización. */
export async function listarConDatos(limite: number, clase = ""): Promise<(ResumenBuild & { datos: Record<string, any> })[]> {
  const db = await conectar();
  return db.select({ id: builds.id, nombre: builds.nombre, autor: builds.autor, clase: builds.clase, nivel: builds.nivel, actualizada: builds.actualizada, datos: builds.datos })
    .from(builds).where(clase && claseValida(clase) ? eq(builds.clase, clase) : undefined)
    .orderBy(desc(builds.actualizada)).limit(limite);
}

export async function obtener(id: string) {
  const db = await conectar();
  const [fila] = await db.select({
    id: builds.id, nombre: builds.nombre, autor: builds.autor, clase: builds.clase, nivel: builds.nivel, datos: builds.datos,
    actualizada: builds.actualizada, parche: parches.build,
  }).from(builds).leftJoin(parches, eq(parches.id, builds.parche_id)).where(eq(builds.id, id));
  return fila ?? null;
}

export async function crear(nombre: unknown, autor: unknown, datos: Record<string, any>): Promise<{ id: string; token: string }> {
  const limpio = limpiarDatos(datos);
  const token = nuevoToken();
  const db = await conectar();
  const [fila] = await db.insert(builds).values({
    nombre: limpiarNombre(nombre), autor: limpiarAutor(autor), clase: String(limpio.clase), nivel: Number(limpio.nivel) || 1, datos: limpio,
    parche_id: await parcheActivo(), token_hash: await hashToken(token),
  }).returning({ id: builds.id });
  return { id: fila!.id, token };
}

/** `null` si no existe, `false` si el token no es el suyo. */
async function autorizada(id: string, token: string): Promise<boolean | null> {
  const db = await conectar();
  const [fila] = await db.select({ hash: builds.token_hash }).from(builds).where(eq(builds.id, id));
  if (!fila) return null;
  return Boolean(token) && mismosHashes(fila.hash, await hashToken(token));
}

export async function guardar(id: string, token: string, cambios: { nombre?: unknown; autor?: unknown; datos?: Record<string, any> }): Promise<boolean | null> {
  const permiso = await autorizada(id, token);
  if (!permiso) return permiso;
  const valores: Partial<typeof builds.$inferInsert> = { actualizada: new Date() };
  if (cambios.nombre !== undefined) valores.nombre = limpiarNombre(cambios.nombre);
  if (cambios.autor !== undefined) valores.autor = limpiarAutor(cambios.autor);
  if (cambios.datos) {
    const limpio = limpiarDatos(cambios.datos);
    Object.assign(valores, { datos: limpio, clase: String(limpio.clase), nivel: Number(limpio.nivel) || 1, parche_id: await parcheActivo() });
  }
  const db = await conectar();
  await db.update(builds).set(valores).where(eq(builds.id, id));
  return true;
}

export async function borrar(id: string, token: string): Promise<boolean | null> {
  const permiso = await autorizada(id, token);
  if (!permiso) return permiso;
  const db = await conectar();
  await db.delete(builds).where(eq(builds.id, id));
  return true;
}

export const claseValida = (clase: string) => (CLASES as readonly string[]).includes(clase);
