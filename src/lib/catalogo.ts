// Lectura del catálogo de un parche para el navegador.

import { and, eq } from "drizzle-orm";
import { conectar } from "../db/cliente";
import { catalogoEditor, catalogoFuentes, parches } from "../db/esquema";

export async function parcheActivo() {
  const db = await conectar();
  const [fila] = await db.select({ id: parches.id, build: parches.build, fecha_juego: parches.fecha_juego, importado: parches.importado })
    .from(parches).where(eq(parches.activo, true)).limit(1);
  return fila ?? null;
}

export async function fuentesDe(parcheId: number): Promise<Record<string, Record<string, unknown>> | null> {
  const db = await conectar();
  const filas = await db.select({ fuente: catalogoFuentes.fuente, clave: catalogoFuentes.clave, datos: catalogoFuentes.datos })
    .from(catalogoFuentes).where(eq(catalogoFuentes.parche_id, parcheId));
  if (!filas.length) return null;
  const fuentes: Record<string, Record<string, unknown>> = {};
  for (const fila of filas) (fuentes[fila.fuente] ??= {})[fila.clave] = fila.datos;
  return fuentes;
}

export async function editorDe(parcheId: number, clase: string, idioma: string): Promise<Record<string, unknown> | null> {
  const db = await conectar();
  const filas = await db.select({ seccion: catalogoEditor.seccion, datos: catalogoEditor.datos }).from(catalogoEditor)
    .where(and(eq(catalogoEditor.parche_id, parcheId), eq(catalogoEditor.clase, clase), eq(catalogoEditor.idioma, idioma)));
  if (!filas.length) return null;
  return Object.fromEntries(filas.map((f) => [f.seccion, f.datos]));
}

export async function seccionEditor(parcheId: number, clase: string, idioma: string, seccion: string): Promise<unknown> {
  const db = await conectar();
  const [fila] = await db.select({ datos: catalogoEditor.datos }).from(catalogoEditor).where(and(
    eq(catalogoEditor.parche_id, parcheId), eq(catalogoEditor.clase, clase), eq(catalogoEditor.idioma, idioma), eq(catalogoEditor.seccion, seccion)));
  return fila?.datos ?? null;
}
