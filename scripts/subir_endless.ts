// Sube a la base las builds elegidas por `endless_austero.py` (una por clase) y apunta sus enlaces de edición.
// Uso: bun --env-file=.env.neon scripts/subir_endless.ts [--reemplazar] .datos/endless_austero/*.json
// Con `--reemplazar` borra antes las builds del Endless que subió este script (autor «Optimizador»).
import { appendFileSync, readFileSync } from "node:fs";
import { and, eq, like } from "drizzle-orm";
import { conectar, conectarConTransacciones } from "../src/db/cliente";
import { builds } from "../src/db/esquema";
import { crear } from "../src/lib/builds";

const CLASES: Record<string, string> = {
  knight: "Caballero", ranger: "Montaraz", mage: "Mago", assassin: "Asesino", monk: "Monje",
  elementalist: "Elementalista", doomcaller: "Doomcaller",
};
const ELEMENTOS: Record<string, string> = { cold: "escarcha", fire: "fuego", lightning: "rayo", poison: "veneno", physical: "físico" };
const AUTOR = "Optimizador";

const argumentos = process.argv.slice(2);
if (argumentos.includes("--reemplazar")) {
  const db = await conectar();
  const borradas = await db.delete(builds).where(and(eq(builds.autor, AUTOR), like(builds.nombre, "% · Endless %")))
    .returning({ id: builds.id });
  console.log(`${borradas.length} builds anteriores del Endless borradas.`);
}
const enlaces: string[] = [];
for (const fichero of argumentos.filter((a) => !a.startsWith("--"))) {
  const r = JSON.parse(readFileSync(fichero, "utf8"));
  if (!r.elegida) {
    console.log(`${fichero}: sin build que limpie el ciclo del ${r.piso}, no se sube.`);
    continue;
  }
  const { ilvl, franja } = r.elegida;
  const nombre = `${CLASES[r.clase] ?? r.clase} ${ELEMENTOS[r.elemento] ?? r.elemento ?? ""} · Endless ${r.piso} · iLvl ${ilvl}`.replace(/\s+/g, " ");
  const { id, token } = await crear(nombre, AUTOR, r.elegida.datos);
  enlaces.push(`${process.env.DATABASE_URL ? "neon" : "local"}\t${nombre}\t/b/${id}#token=${token}`);
  console.log(`${nombre}: ${franja.limpios_pct} % de los pisos ${r.piso - 69}–${r.piso} a la primera, ${franja.t_medio} s por piso.`);
}
if (enlaces.length) appendFileSync(".datos/enlaces_edicion.txt", `${enlaces.join("\n")}\n`);
console.log(`${enlaces.length} builds subidas a ${process.env.DATABASE_URL ? "Neon" : "la base local"}; enlaces de edición en .datos/enlaces_edicion.txt`);
// Cierra la base: con PGlite, salir sin cerrarla la deja bloqueada.
await (await conectarConTransacciones()).cerrar();
