// Idioma de la interfaz: lo elige el selector de la cabecera y viaja en la cookie `dk_lang`.

import type { AstroCookies } from "astro";

export type Idioma = "es" | "en";
export const COOKIE_IDIOMA = "dk_lang";

export function idiomaDe(cookies: AstroCookies, request: Request): Idioma {
  const elegido = cookies.get(COOKIE_IDIOMA)?.value;
  if (elegido === "es" || elegido === "en") return elegido;
  return (request.headers.get("Accept-Language") ?? "").toLowerCase().startsWith("en") ? "en" : "es";
}

export const traductor = (idioma: Idioma) => (es: string, en: string) => (idioma === "en" ? en : es);
