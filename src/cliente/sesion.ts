// Builds propias del navegador: el token de edición de cada una se guarda en localStorage.
// Un enlace de edición (`/b/<id>#token=…`) añade su token aquí y se limpia de la barra de direcciones.

const CLAVE = "dk_builds";
const CLAVE_AUTOR = "dk_autor";

/** La firma que usó este navegador la última vez, para no tener que escribirla de nuevo. */
export const autorRecordado = (): string => localStorage.getItem(CLAVE_AUTOR) ?? "";
export const recordarAutor = (autor: string): void => localStorage.setItem(CLAVE_AUTOR, autor);

export interface BuildPropia {
  id: string;
  token: string;
  nombre: string;
  clase: string;
  guardada: string;
}

function leer(): Record<string, BuildPropia> {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) || "{}");
  } catch {
    return {};
  }
}

function escribir(builds: Record<string, BuildPropia>): void {
  localStorage.setItem(CLAVE, JSON.stringify(builds));
}

export function guardarToken(id: string, token: string, nombre = "", clase = ""): void {
  const builds = leer();
  builds[id] = { id, token, nombre: nombre || builds[id]?.nombre || "", clase: clase || builds[id]?.clase || "", guardada: new Date().toISOString() };
  escribir(builds);
}

export function tokenDe(id: string): string {
  const enlace = /(?:^#|&)token=([\w-]+)/.exec(location.hash);
  if (enlace) {
    guardarToken(id, enlace[1]!);
    history.replaceState(null, "", location.pathname + location.search);
    return enlace[1]!;
  }
  return leer()[id]?.token ?? "";
}

export function borrarToken(id: string): void {
  const builds = leer();
  delete builds[id];
  escribir(builds);
}

export function misBuilds(): BuildPropia[] {
  return Object.values(leer()).sort((a, b) => b.guardada.localeCompare(a.guardada));
}

/** Crea la build en el servidor, se queda con su token y devuelve la URL donde abrirla. */
export async function crearBuild(nombre: string, autor: string, datos: Record<string, unknown>): Promise<string> {
  const r = await fetch("/api/builds", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nombre, autor, datos }) });
  if (!r.ok) throw new Error(`No se pudo crear la build (${r.status}).`);
  const { id, token } = await r.json();
  guardarToken(id, token, nombre, String(datos.clase ?? ""));
  return `/b/${id}`;
}
