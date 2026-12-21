// Regenera los fixtures de paridad (`tests/fixtures/`) con el motor de Python de dungekon y el parche exportado.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const raiz = resolve(process.env.DUNGEKON_RUTA ?? "../dungekon");
const salida = resolve(".datos/exportacion");
const proceso = Bun.spawnSync([
  "uv", "run", "--no-sync", "--project", raiz, "python", resolve("scripts/exportar_dungekon.py"),
  "--dungekon", raiz, "--salida", salida, "--fixtures",
], { env: { ...process.env, UV_LINK_MODE: "copy" }, stdout: "inherit", stderr: "inherit" });
if (proceso.exitCode !== 0) throw new Error("No se pudieron generar los fixtures en dungekon.");
const exportacion = JSON.parse(readFileSync(resolve(salida, "exportacion.json"), "utf-8"));
writeFileSync("tests/fixtures/fuentes.json", JSON.stringify({ parche: exportacion.parche, fuentes: exportacion.fuentes }));
writeFileSync("tests/fixtures/paridad.json", readFileSync(resolve(salida, "fixtures.json"), "utf-8"));
console.log(`Fixtures del parche ${exportacion.parche.build} actualizados.`);
