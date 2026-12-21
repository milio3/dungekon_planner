import type { APIRoute } from "astro";
import { error, INMUTABLE, json } from "../../../../lib/api";
import { fuentesDe } from "../../../../lib/catalogo";

export const prerender = false;

/** Datos del motor de un parche: iguales para todas las clases e idiomas, así que se cachean una vez. */
export const GET: APIRoute = async ({ params }) => {
  const id = Number(params.parche);
  if (!Number.isInteger(id)) return error(400, "Parche no válido.");
  const fuentes = await fuentesDe(id);
  if (!fuentes) return error(404, "Parche desconocido.");
  return json({ parche: id, fuentes }, 200, INMUTABLE);
};
