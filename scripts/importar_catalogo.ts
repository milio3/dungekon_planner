// Traslada un parche de dungekon a la base del planificador: datos del motor, catálogo del editor e iconos.
//
//   bun run catalogo:importar                 exporta de dungekon e importa el parche si es nuevo
//   bun run catalogo:importar --forzar        lo vuelve a importar aunque ya esté
//   bun run catalogo:importar --sin-exportar  reutiliza .datos/exportacion/exportacion.json
//   bun run catalogo:importar --builds        además, copia las builds guardadas en dungekon
//
// Antes, en dungekon: `uv run dungekon actualizar` (extrae el .pck e importa la versión nueva del juego).

import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { and, desc, eq, notInArray } from "drizzle-orm";
import { conectarConTransacciones, type Base } from "../src/db/cliente";
import { builds, catalogoEditor, catalogoFuentes, parches } from "../src/db/esquema";
import { hashToken, nuevoToken } from "../src/lib/tokens";

const PARCHES_GUARDADOS = 3;
const LOTE = 250;
const argumentos = new Set(process.argv.slice(2));
const raizDungekon = resolve(process.env.DUNGEKON_RUTA ?? "../dungekon");
const carpetaExportacion = resolve(".datos/exportacion");

interface Exportacion {
  parche: { build: string; huella: string; fecha: string };
  fuentes: Record<string, Record<string, unknown>>;
  editor: Record<string, Record<string, Record<string, unknown>>>;
  builds: { nombre: string; datos: Record<string, any>; actualizado: string }[];
  iconos: string[];
}

function exportar(): void {
  console.log(`Exportando de ${raizDungekon}…`);
  const proceso = Bun.spawnSync([
    "uv", "run", "--no-sync", "--project", raizDungekon, "python", resolve("scripts/exportar_dungekon.py"),
    "--dungekon", raizDungekon, "--salida", carpetaExportacion,
  ], { env: { ...process.env, UV_LINK_MODE: "copy" }, stdout: "inherit", stderr: "inherit" });
  if (proceso.exitCode !== 0) throw new Error("La exportación desde dungekon ha fallado.");
}

function enLotes<T>(filas: T[]): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < filas.length; i += LOTE) lotes.push(filas.slice(i, i + LOTE));
  return lotes;
}

async function resumenCambios(db: Base, anterior: number | undefined, fuentes: Exportacion["fuentes"]) {
  const resumen: Record<string, { altas: string[]; bajas: string[]; cambios: string[] }> = {};
  if (anterior === undefined) return resumen;
  const previas = new Map<string, Map<string, string>>();
  for (const fila of await db.select().from(catalogoFuentes).where(eq(catalogoFuentes.parche_id, anterior))) {
    if (!previas.has(fila.fuente)) previas.set(fila.fuente, new Map());
    previas.get(fila.fuente)!.set(fila.clave, JSON.stringify(fila.datos));
  }
  for (const fuente of new Set([...previas.keys(), ...Object.keys(fuentes)])) {
    const antes = previas.get(fuente) ?? new Map<string, string>();
    const ahora = fuentes[fuente] ?? {};
    const r = { altas: [] as string[], bajas: [] as string[], cambios: [] as string[] };
    for (const [clave, valor] of Object.entries(ahora)) {
      if (!antes.has(clave)) r.altas.push(clave);
      else if (antes.get(clave) !== JSON.stringify(valor)) r.cambios.push(clave);
    }
    for (const clave of antes.keys()) if (!Object.hasOwn(ahora, clave)) r.bajas.push(clave);
    if (r.altas.length || r.bajas.length || r.cambios.length) resumen[fuente] = r;
  }
  return resumen;
}

function copiarIconos(iconos: string[]): number {
  let nuevos = 0;
  const copiar = (origen: string, destino: string) => {
    if (!existsSync(origen)) return;
    if (existsSync(destino) && statSync(destino).size === statSync(origen).size) return;
    mkdirSync(dirname(destino), { recursive: true });
    copyFileSync(origen, destino);
    nuevos++;
  };
  for (const icono of iconos) copiar(join(raizDungekon, "data", "iconos", icono), join("public", "iconos", icono));
  const retratos = join(raizDungekon, "app", "web", "static", "img", "retratos");
  if (existsSync(retratos)) {
    for (const nombre of new Bun.Glob("*.jpg").scanSync(retratos)) copiar(join(retratos, nombre), join("public", "img", "retratos", nombre));
  }
  return nuevos;
}

async function importarBuilds(db: Base, exportacion: Exportacion, parcheId: number): Promise<void> {
  const enlaces: string[] = [];
  for (const build of exportacion.builds) {
    const token = nuevoToken();
    const datos = build.datos;
    const [fila] = await db.insert(builds).values({
      nombre: build.nombre.slice(0, 80), clase: String(datos.clase || "mage"), nivel: Number(datos.nivel) || 1,
      datos, parche_id: parcheId, token_hash: await hashToken(token),
    }).returning({ id: builds.id });
    enlaces.push(`${build.nombre}\t/b/${fila!.id}#token=${token}`);
  }
  mkdirSync(".datos", { recursive: true });
  writeFileSync(".datos/enlaces_edicion.txt", `${enlaces.join("\n")}\n`, { flag: "a" });
  console.log(`${enlaces.length} builds importadas; sus enlaces de edición están en .datos/enlaces_edicion.txt`);
}

async function main(): Promise<void> {
  if (!argumentos.has("--sin-exportar")) exportar();
  const exportacion: Exportacion = JSON.parse(readFileSync(join(carpetaExportacion, "exportacion.json"), "utf-8"));
  const { db, cerrar } = await conectarConTransacciones();
  try {
    const [existente] = await db.select().from(parches).where(eq(parches.huella, exportacion.parche.huella));
    if (existente && !argumentos.has("--forzar")) {
      console.log(`El parche ${existente.build} ya está importado (usa --forzar para repetirlo).`);
    } else {
      const [anterior] = await db.select().from(parches).where(eq(parches.activo, true)).orderBy(desc(parches.id)).limit(1);
      const resumen = await resumenCambios(db, existente ? undefined : anterior?.id, exportacion.fuentes);
      const id = await db.transaction(async (tx) => {
        if (existente) await tx.delete(parches).where(eq(parches.id, existente.id));
        const [parche] = await tx.insert(parches).values({
          build: exportacion.parche.build, huella: exportacion.parche.huella, fecha_juego: exportacion.parche.fecha, resumen,
        }).returning({ id: parches.id });
        const parcheId = parche!.id;
        const filasFuentes = Object.entries(exportacion.fuentes).flatMap(([fuente, tabla]) =>
          Object.entries(tabla).map(([clave, datos]) => ({ parche_id: parcheId, fuente, clave, datos })));
        for (const lote of enLotes(filasFuentes)) await tx.insert(catalogoFuentes).values(lote);
        const filasEditor = Object.entries(exportacion.editor).flatMap(([clase, porIdioma]) =>
          Object.entries(porIdioma).flatMap(([idioma, secciones]) =>
            Object.entries(secciones as Record<string, unknown>).map(([seccion, datos]) => ({ parche_id: parcheId, clase, idioma, seccion, datos }))));
        for (const lote of enLotes(filasEditor)) await tx.insert(catalogoEditor).values(lote);
        await tx.update(parches).set({ activo: false }).where(eq(parches.activo, true));
        await tx.update(parches).set({ activo: true }).where(eq(parches.id, parcheId));
        console.log(`Parche ${exportacion.parche.build} importado: ${filasFuentes.length} entradas del motor y ${filasEditor.length} secciones del editor.`);
        return parcheId;
      });
      const guardados = await db.select({ id: parches.id }).from(parches).orderBy(desc(parches.id)).limit(PARCHES_GUARDADOS);
      await db.delete(parches).where(and(notInArray(parches.id, guardados.map((g) => g.id)), eq(parches.activo, false)));
      const cambios = Object.entries(resumen);
      if (cambios.length) {
        console.log("Cambios frente al parche anterior:");
        for (const [fuente, r] of cambios) console.log(`  ${fuente}: +${r.altas.length} −${r.bajas.length} ~${r.cambios.length}`);
      } else if (anterior && !existente) {
        console.log("Sin cambios en los datos del motor frente al parche anterior.");
      }
      if (argumentos.has("--builds")) await importarBuilds(db, exportacion, id);
    }
    if (argumentos.has("--builds") && existente && !argumentos.has("--forzar")) await importarBuilds(db, exportacion, existente.id);
    const nuevos = copiarIconos(exportacion.iconos);
    console.log(`${nuevos} iconos nuevos o cambiados en public/. Recuerda versionarlos y desplegar.`);
    console.log("Regenera los fixtures de paridad con `bun run fixtures` y pasa `bun test`.");
  } finally {
    await cerrar();
  }
}

await main();
