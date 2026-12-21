import type { APIRoute } from "astro";
import { cuerpoJson, error, json } from "../../../lib/api";
import { crear, listar, MAXIMO_BYTES } from "../../../lib/builds";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
  const limite = Math.max(1, Math.min(100, Number(url.searchParams.get("limite")) || 50));
  return json(await listar(limite, url.searchParams.get("clase") ?? ""), 200, { "Cache-Control": "public, max-age=0, s-maxage=15" });
};

/** Crea una build y devuelve su token de edición: es la única vez que viaja en claro. */
export const POST: APIRoute = async ({ request }) => {
  let cuerpo: any;
  try {
    cuerpo = await cuerpoJson(request, MAXIMO_BYTES);
  } catch {
    return error(400, "Build no válida o demasiado grande.");
  }
  if (!cuerpo || typeof cuerpo.datos !== "object" || Array.isArray(cuerpo.datos)) return error(422, "Faltan los datos de la build.");
  return json(await crear(cuerpo.nombre, cuerpo.autor, cuerpo.datos), 201);
};
