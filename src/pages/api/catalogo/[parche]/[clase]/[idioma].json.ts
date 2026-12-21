import type { APIRoute } from "astro";
import { error, INMUTABLE, json } from "../../../../../lib/api";
import { claseValida } from "../../../../../lib/builds";
import { editorDe } from "../../../../../lib/catalogo";

export const prerender = false;

/** Catálogo del editor de una clase en un idioma: nombres, descripciones, iconos y textos del juego. */
export const GET: APIRoute = async ({ params }) => {
  const id = Number(params.parche);
  const clase = String(params.clase), idioma = String(params.idioma);
  if (!Number.isInteger(id) || !claseValida(clase) || !["es", "en"].includes(idioma)) return error(400, "Petición no válida.");
  const editor = await editorDe(id, clase, idioma);
  if (!editor) return error(404, "Parche desconocido.");
  return json(editor, 200, INMUTABLE);
};
