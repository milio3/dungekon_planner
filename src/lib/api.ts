// Respuestas JSON y lectura del token de edición para las rutas de la API.

export const UN_ANO = 60 * 60 * 24 * 365;

export function json(datos: unknown, estado = 200, cabeceras: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cabeceras },
  });
}

export function error(estado: number, mensaje: string): Response {
  return json({ error: mensaje }, estado);
}

/** Lo que nunca cambia para una URL (el catálogo de un parche concreto) se cachea en el navegador y en Vercel. */
export const INMUTABLE = { "Cache-Control": `public, max-age=${UN_ANO}, s-maxage=${UN_ANO}, immutable` };

export function tokenDe(request: Request): string {
  const cabecera = request.headers.get("Authorization") ?? "";
  return cabecera.startsWith("Bearer ") ? cabecera.slice(7).trim() : "";
}

export async function cuerpoJson(request: Request, maximoBytes: number): Promise<any> {
  const texto = await request.text();
  if (new TextEncoder().encode(texto).length > maximoBytes) throw new RangeError("demasiado grande");
  return JSON.parse(texto);
}
