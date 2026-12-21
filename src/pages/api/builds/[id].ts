import type { APIRoute } from "astro";
import { cuerpoJson, error, json, tokenDe } from "../../../lib/api";
import { borrar, guardar, idValido, MAXIMO_BYTES, obtener } from "../../../lib/builds";

export const prerender = false;

const sinPermiso = (r: boolean | null) =>
  r === null ? error(404, "Build desconocida.") : error(403, "Este enlace no permite editar la build.");

export const GET: APIRoute = async ({ params }) => {
  if (!idValido(params.id)) return error(404, "Build desconocida.");
  const build = await obtener(params.id);
  return build ? json(build) : error(404, "Build desconocida.");
};

export const PUT: APIRoute = async ({ params, request }) => {
  if (!idValido(params.id)) return error(404, "Build desconocida.");
  let cuerpo: any;
  try {
    cuerpo = await cuerpoJson(request, MAXIMO_BYTES);
  } catch {
    return error(400, "Build no válida o demasiado grande.");
  }
  const datos = cuerpo?.datos && typeof cuerpo.datos === "object" && !Array.isArray(cuerpo.datos) ? cuerpo.datos : undefined;
  const r = await guardar(params.id, tokenDe(request), { nombre: cuerpo?.nombre, autor: cuerpo?.autor, datos });
  return r ? json({ guardado: true }) : sinPermiso(r);
};

export const DELETE: APIRoute = async ({ params, request }) => {
  if (!idValido(params.id)) return error(404, "Build desconocida.");
  const r = await borrar(params.id, tokenDe(request));
  return r ? json({ borrado: true }) : sinPermiso(r);
};
