import type { APIRoute } from "astro";
import { error, json } from "../../lib/api";
import { parcheActivo } from "../../lib/catalogo";

export const prerender = false;

export const GET: APIRoute = async () => {
  const parche = await parcheActivo();
  if (!parche) return error(503, "No hay ningún parche importado.");
  return json(parche, 200, { "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600" });
};
