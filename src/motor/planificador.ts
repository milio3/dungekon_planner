// Lo que pide la interfaz del planificador: la ficha con su DPS y EHP, y cuánto cambia cada opción de un hueco.
// Port de `POST /api/planificador/calculo` y `POST /api/planificador/opciones` de dungekon, en el navegador.

import { DatosJuego, type Fuentes, obtener } from "./datos";
import { ent, redondearA } from "./enteros";
import { calcularEhp, type Ehp } from "./ehp";
import { estadosAplicados, estadosReales } from "./estados";
import { Estimador, OLEADA_MS } from "./estimacion";
import { Motor, type Personaje, personajeDesde, RANURAS } from "./motor";

export const LIMITE_OPCIONES = 400;

export function crearMotor(fuentes: Fuentes): Motor {
  return new Motor(new DatosJuego(fuentes));
}

function oleadaMs(datos: Record<string, any>): number {
  const segundos = Number(datos.oleada_s ?? OLEADA_MS / 1000);
  return Number.isFinite(segundos) ? Math.max(1000, Math.min(120000, Math.trunc(segundos * 1000))) : OLEADA_MS;
}

function nivelEnemigo(datos: Record<string, any>, p: Personaje): number {
  const nivel = Number(datos.nivel_enemigo);
  return Number.isFinite(nivel) && nivel >= 1 ? Math.trunc(nivel) : Math.max(1, p.nivel);
}

/** El ajuste a la ficha del juego se calcula una vez y luego viaja congelado con la build: si se recalculara en
 * cada cambio, absorbería la mejora o el empeoramiento que se está probando. */
function calibrado(m: Motor, p: Personaje): Personaje {
  return p.ajuste.length ? p : m.calibrar(p);
}

export interface Calculo {
  ajuste: [string, number][];
  distancia: boolean;
  dps_ficha: number;
  dps_real: number;
  dps_estimado: number;
  sin_calcular: string[];
  supuestos: string[];
  estimado_por_fuente: Record<string, number>;
  ficha: Record<string, number>;
  fuentes: Record<string, Record<string, number>>;
  habilidades: { id: string; nivel: number; dano: number; usos: number; tipo: string }[];
  estados: string[];
  huecos_talisman: number;
  ehp: Ehp;
}

/** Ficha, DPS de ficha, DPS real (solo los estados que aplicas), DPS estimado y EHP de la build. */
export function calculo(m: Motor, datos: Record<string, any>): Calculo {
  const p = calibrado(m, personajeDesde(datos));
  const aplicados = estadosAplicados(m, p);
  const reales = estadosReales(m, p, aplicados);
  const ficha = m.calcular(p);
  const real = m.calcular(p, reales);
  const estimacion = new Estimador(m).estimar(p, reales, aplicados, oleadaMs(datos));
  const huecos = (m.d.constante("defs", "BLESS_SLOT_LEVELS") as unknown[]).filter((n) => p.nivel >= ent(n)).length;
  return {
    ajuste: p.ajuste, distancia: m.clase(p.clase).ranged, dps_ficha: ficha.dps, dps_real: real.dps,
    dps_estimado: estimacion.estimado, sin_calcular: estimacion.sin_calcular, supuestos: estimacion.supuestos,
    estimado_por_fuente: estimacion.detalle, ficha: real.ficha, fuentes: real.fuentes, habilidades: real.habilidades,
    estados: [...aplicados].sort(), huecos_talisman: huecos, ehp: calcularEhp(m, real.ficha, nivelEnemigo(datos, p)),
  };
}

export interface Peticion {
  datos: Record<string, any>;
  tipo: "mascota" | "talisman" | "sigilo" | "kon" | "apoyo";
  ranura?: string;
  indice?: number;
}

export interface Delta {
  exacto: number;
  total: number;
  sin_calcular: boolean;
  supuesto: boolean;
  // Cambio del EHP medio (porcentaje) frente a dejar el hueco vacío.
  ehp: number;
}

/** Cuánto cambia el DPS real (y el EHP) con cada opción de un hueco, frente a dejarlo vacío. */
export function opciones(m: Motor, peticion: Peticion): Record<string, Delta> {
  const p = calibrado(m, personajeDesde(peticion.datos ?? {}));
  const { tipo } = peticion;
  const ranura = String(peticion.ranura ?? "");
  const indice = Math.trunc(Number(peticion.indice ?? 0)) || 0;
  const d = m.d;
  const candidatos: [string, Personaje][] = [];
  const con = (cambio: (q: Personaje) => void): Personaje => {
    const q = personajeDesde(p);
    cambio(q);
    return q;
  };
  let vacio: Personaje;

  if (tipo === "mascota") {
    for (const ident of Object.keys(d.tabla("minion_data.MINIONS"))) candidatos.push([ident, con((q) => { q.mascota = ident; })]);
    vacio = con((q) => { q.mascota = ""; });
  } else if (tipo === "talisman") {
    const poner = (q: Personaje, i: string) => {
      const lista = q.talismanes.filter((t) => t !== i);
      if (indice < lista.length) lista[indice] = i;
      else lista.push(i);
      q.talismanes = lista;
    };
    for (const [ident, t] of Object.entries<any>(d.tabla("bless_data.BLESSINGS"))) {
      if (["", p.clase].includes(obtener(t, "cls", ""))) candidatos.push([ident, con((q) => poner(q, ident))]);
    }
    vacio = con((q) => { q.talismanes = q.talismanes.filter((_, j) => j !== indice); });
  } else if ((tipo === "sigilo" || tipo === "kon") && (RANURAS as readonly string[]).includes(ranura)) {
    const base = ranura.replace(/2$/, "");
    const tabla = d.tabla(tipo === "sigilo" ? "sigil_data.SIGILS" : "kon_data.ITEMS");
    const ponerObjeto = (q: Personaje, i: string) => {
      const objeto = (q.equipo[ranura] ??= {});
      delete objeto.kon;
      delete objeto.sigilo;
      objeto[tipo] = i;
      // Un KON no lleva más líneas ni engastes que las suyas.
      if (tipo === "kon") {
        objeto.lineas = [];
        objeto.engastes = [];
      }
    };
    for (const [ident, definicion] of Object.entries<any>(tabla)) {
      if (definicion.slot === base && (tipo === "kon" || !definicion.cls?.length || definicion.cls.includes(p.clase))) {
        candidatos.push([ident, con((q) => ponerObjeto(q, ident))]);
      }
    }
    vacio = tipo === "kon"
      ? con((q) => { q.equipo[ranura] = {}; })
      : con((q) => { const o = (q.equipo[ranura] ??= {}); delete o.kon; delete o.sigilo; });
  } else if (tipo === "apoyo" && indice >= 0 && indice < p.habilidades.length) {
    const habilidad = p.habilidades[indice]!.id || "";
    for (const ident of Object.keys(d.tabla("skill_data.SUPPORTS"))) {
      if (m.apoyoEncaja(ident, habilidad)) candidatos.push([ident, con((q) => { Object.assign(q.habilidades[indice]!, { apoyo: ident, nivel_apoyo: 1 }); })]);
    }
    vacio = con((q) => { delete q.habilidades[indice]!.apoyo; });
  } else {
    throw new Error("Tipo de opción desconocido");
  }

  const estimador = new Estimador(m);
  const ola = oleadaMs(peticion.datos ?? {});
  const enemigo = nivelEnemigo(peticion.datos ?? {}, p);
  const estimar = (q: Personaje) => {
    const aplicados = estadosAplicados(m, q);
    const reales = estadosReales(m, q, aplicados);
    const e = estimador.estimar(q, reales, aplicados, ola);
    const ehp = calcularEhp(m, m.ficha(q)[0], enemigo).medio;
    return { ...e, ehp };
  };
  const base = estimar(vacio);
  const exactoBase = base.exacto || 1, totalBase = base.estimado || 1, ehpBase = base.ehp || 1;
  const sinBase = new Set(base.sin_calcular), supBase = new Set(base.supuestos);
  const salida: Record<string, Delta> = {};
  for (const [ident, q] of candidatos.slice(0, LIMITE_OPCIONES)) {
    const e = estimar(q);
    salida[ident] = {
      exacto: redondearA((100 * (e.exacto - exactoBase)) / exactoBase, 2),
      total: redondearA((100 * (e.estimado - totalBase)) / totalBase, 2),
      sin_calcular: e.sin_calcular.some((s) => !sinBase.has(s)),
      supuesto: e.supuestos.some((s) => !supBase.has(s)),
      ehp: redondearA((100 * (e.ehp - ehpBase)) / ehpBase, 2),
    };
  }
  return salida;
}
