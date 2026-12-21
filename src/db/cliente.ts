// Conexión a la base: Neon Postgres si hay `DATABASE_URL` (Vercel), PGlite en `.datos/pglite` si no (desarrollo).

import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as esquema from "./esquema";

export type Base = PgDatabase<PgQueryResultHKT, typeof esquema>;

// Fuera de carpetas sincronizadas (OneDrive): su sincronización y permisos pueden impedir que PGlite cree su bloqueo.
// Astro carga el `.env` en `import.meta.env`; Bun, en `process.env` (scripts).
const RUTA_LOCAL = process.env.PGLITE_RUTA || import.meta.env?.PGLITE_RUTA || ".datos/pglite";
let local: Promise<Base> | null = null;
let cerrarLocal: () => Promise<void> = async () => {};

function urlBase(): string {
  return process.env.DATABASE_URL ?? "";
}

async function baseLocal(): Promise<Base> {
  local ??= (async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const pglite = new PGlite(RUTA_LOCAL);
    cerrarLocal = async () => {
      await pglite.close();
      local = null;
    };
    const db = drizzle(pglite, { schema: esquema });
    await migrate(db, { migrationsFolder: "drizzle" });
    return db as unknown as Base;
  })();
  return local;
}

/** Para las rutas de la API: consultas sueltas por HTTP, sin conexión abierta entre peticiones. */
export async function conectar(): Promise<Base> {
  const url = urlBase();
  if (!url) return baseLocal();
  const { neon } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-http");
  return drizzle(neon(url), { schema: esquema }) as unknown as Base;
}

/** Para los scripts: conexión con transacciones (importar un parche entero o nada). */
export async function conectarConTransacciones(): Promise<{ db: Base; cerrar: () => Promise<void> }> {
  const url = urlBase();
  if (!url) return { db: await baseLocal(), cerrar: () => cerrarLocal() };
  const { Pool } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-serverless");
  const pool = new Pool({ connectionString: url });
  return { db: drizzle(pool, { schema: esquema }) as unknown as Base, cerrar: () => pool.end() };
}

export async function migrarNeon(): Promise<void> {
  const url = urlBase();
  if (!url) {
    await baseLocal();
    await cerrarLocal();
    return;
  }
  const { Pool } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-serverless");
  const { migrate } = await import("drizzle-orm/neon-serverless/migrator");
  const pool = new Pool({ connectionString: url });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  } finally {
    await pool.end();
  }
}
