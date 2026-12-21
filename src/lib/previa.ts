// Previsualización de una build para los listados: habilidades, mascota, talismanes, ascendencia y tableros.

import { seccionesEditor } from "./catalogo";

export interface Pieza {
  nombre: string;
  icono: string;
}

export interface Previa {
  habilidades: (Pieza | null)[];
  mascota: (Pieza & { estrellas: number }) | null;
  talismanes: Pieza[];
  ascendencia: (Pieza & { color: string; puntos: number }) | null;
  tableros: { nombre: string; color: string; puntos: number; principal: boolean }[];
}

interface Indice {
  piezas: Record<"habilidades" | "mascotas" | "talismanes", Map<string, Pieza>>;
  ascendencias: Map<string, Pieza & { color: string }>;
  tableros: Map<string, { nombre: string; color: string; principal: boolean }>;
}

// Un índice por parche, clase e idioma: el catálogo de un parche no cambia, así que se guarda mientras viva la función.
const indices = new Map<string, Promise<Indice>>();

function indice(parcheId: number, clase: string, idioma: string): Promise<Indice> {
  const clave = `${parcheId}:${clase}:${idioma}`;
  let promesa = indices.get(clave);
  if (!promesa) {
    promesa = seccionesEditor(parcheId, clase, idioma, ["habilidades", "mascotas", "talismanes", "ascendencias", "tableros"]).then((s) => {
      const lista = (seccion: string) => (Array.isArray(s[seccion]) ? (s[seccion] as any[]) : []);
      const piezas = (seccion: string) => new Map(lista(seccion).map((x) => [String(x.id), { nombre: String(x.nombre ?? x.id), icono: String(x.icono ?? "") }]));
      return {
        piezas: { habilidades: piezas("habilidades"), mascotas: piezas("mascotas"), talismanes: piezas("talismanes") },
        ascendencias: new Map(lista("ascendencias").map((x) => [String(x.id), { nombre: String(x.nombre), icono: String(x.icono ?? ""), color: `#${x.color ?? "9aa3c7"}` }])),
        tableros: new Map(lista("tableros").map((x) => [String(x.id), { nombre: String(x.nombre), color: `#${x.color ?? "9aa3c7"}`, principal: Boolean(x.principal) }])),
      };
    });
    promesa.catch(() => indices.delete(clave));
    indices.set(clave, promesa);
  }
  return promesa;
}

const TALENTO = /^st_(.+)_\d+_\d+$/;

function previa(datos: Record<string, any>, ind: Indice): Previa {
  const habilidades = (Array.isArray(datos.habilidades) ? datos.habilidades : []).slice(0, 4)
    .map((h: any) => (h?.id && ind.piezas.habilidades.get(h.id)) || null);
  const mascota = datos.mascota && ind.piezas.mascotas.get(datos.mascota);
  const asc = datos.ascendencia && ind.ascendencias.get(datos.ascendencia);
  const puntos: Record<string, number> = {};
  for (const [nodo, rango] of Object.entries(datos.talentos ?? {})) {
    const m = TALENTO.exec(nodo);
    if (m) puntos[m[1]!] = (puntos[m[1]!] ?? 0) + Number(rango || 0);
  }
  const casillas: string[] = Array.isArray(datos.casillas_talento) ? datos.casillas_talento.filter(Boolean) : [];
  return {
    habilidades,
    mascota: mascota ? { ...mascota, estrellas: Number(datos.estrellas_mascota) || 1 } : null,
    talismanes: (Array.isArray(datos.talismanes) ? datos.talismanes : []).map((t: string) => ind.piezas.talismanes.get(t)).filter(Boolean) as Pieza[],
    ascendencia: asc ? { ...asc, puntos: Array.isArray(datos.nodos_ascendencia) ? datos.nodos_ascendencia.length : 0 } : null,
    tableros: casillas.map((id) => {
      const t = ind.tableros.get(id);
      return { nombre: t?.nombre ?? id, color: t?.color ?? "#9aa3c7", principal: Boolean(t?.principal), puntos: puntos[id] ?? 0 };
    }),
  };
}

/** Previsualización de cada build, en el mismo orden. */
export async function previas(parcheId: number, lista: { clase: string; datos: Record<string, any> }[], idioma: string): Promise<Previa[]> {
  const clases = [...new Set(lista.map((b) => b.clase))];
  const porClase = new Map(await Promise.all(clases.map(async (c) => [c, await indice(parcheId, c, idioma)] as const)));
  return lista.map((b) => previa(b.datos, porClase.get(b.clase)!));
}
