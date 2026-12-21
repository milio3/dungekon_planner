// Ficha del personaje y DPS de ficha con las mismas fórmulas que el juego.
//
// Port de `app/services/motor.py` de dungekon, que a su vez traduce `Sim.compute_stats`, `Sim._talent_recalc`,
// `Sim.ability_pm` y `Sim._estimate_dps10` de `core/sim.gd`. Los datos salen del parche importado, así que una
// actualización del juego se refleja sin tocar este código mientras no cambien las fórmulas.

import { DatosJuego, ErrorClave, obtener, tiene } from "./datos";
import { div, ent, enteroTexto, md, redondear } from "./enteros";

export const CLASE = "mage";
export const CLASES = ["knight", "ranger", "mage", "assassin", "monk", "elementalist", "doomcaller"] as const;
export const TIPOS_DANO = ["physical", "fire", "cold", "lightning", "poison", "arcane"] as const;
export const CLAVES_CONDICION = ["vs_healthy_bp", "vs_injured_bp", "vs_slowed_bp", "vs_stunned_bp", "vs_bleed_bp",
  "vs_poison_bp", "vs_burn_bp", "vs_static_bp", "vs_distant_bp"] as const;
export const ESTADOS_CONDICION: [string, string][] = [["chill", "vs_slowed_bp"], ["stun", "vs_stunned_bp"],
  ["bleed", "vs_bleed_bp"], ["poison", "vs_poison_bp"], ["burn", "vs_burn_bp"], ["static", "vs_static_bp"],
  ["vulnerable", "vuln_bp"]];
// Valores de la ficha del juego que se pueden calibrar: clave de la ficha → [clave de estadística, multiplicador
// del que depende]. Con el multiplicador se deshace el porcentaje que el juego aplica después de sumar.
export const CALIBRABLES: Record<string, [string, string]> = {
  primary: ["main", "primary_bp"], max_hp: ["hp", "hp_bp"], max_mana: ["mana", ""], mana_regen: ["manaregen", ""],
  crit_bp: ["crit_bp", ""], critdmg_bp: ["critdmg_bp", ""], aspd_bp: ["aspd_bp", ""], cdr_bp: ["cdr_bp", ""],
  mcr_bp: ["mcr_bp", ""], dmg_bp: ["dmg_bp", ""], dmg_fire_bp: ["dmg_fire_bp", ""], dmg_cold_bp: ["dmg_cold_bp", ""],
  dmg_lightning_bp: ["dmg_lightning_bp", ""], basic_bp: ["basic_bp", ""], strong_bp: ["strong_bp", ""],
  special_bp: ["special_bp", ""], dot_bp: ["dot_bp", ""], boss_bp: ["boss_bp", ""], vuln_bp: ["vuln_bp", ""],
  xp_bp: ["xp_bp", ""], gf_bp: ["gf_bp", ""], mf_bp: ["mf_bp", ""],
  ...Object.fromEntries(CLAVES_CONDICION.map((c) => [c, [c, ""] as [string, string]])),
};
export const RANURAS = ["weapon", "helm", "shoulders", "chest", "gloves", "belt", "pants", "boots", "ring", "ring2", "necklace"] as const;

export type Linea = [string, number];

export interface Personaje {
  nivel: number;
  // Clase del héroe (`Defs.CLASS_KEYS`): decide el atributo principal, las armas, habilidades y ascendencias.
  clase: string;
  // Por ranura: líneas de estadística del objeto tal como salen en su descripción, y opcionalmente el KON,
  // el objeto único o el Sigilo vinculado.
  equipo: Record<string, Record<string, any>>;
  talentos: Record<string, number>;
  casillas_talento: string[];
  ascendencia: string;
  nodos_ascendencia: string[];
  talismanes: string[];
  mascota: string;
  estrellas_mascota: number;
  // Cuatro casillas en el orden del juego: {id, nivel de la piedra, apoyo, nivel_apoyo}.
  habilidades: Record<string, any>[];
  auras: string[];
  elixir: string;
  pocion_pct: number;
  cenit_nivel: number;
  cenit: Record<string, number>;
  cubo: Record<string, any>[];
  // Totales que enseña la ficha del juego (claves de `CALIBRABLES`): lo que el modelo no explica va al ajuste.
  ficha_juego: Record<string, number>;
  // Líneas del ajuste, calculadas por `Motor.calibrar`.
  ajuste: Linea[];
}

const CAMPOS_DEFECTO: () => Personaje = () => ({
  nivel: 1, clase: CLASE, equipo: {}, talentos: {}, casillas_talento: [], ascendencia: "", nodos_ascendencia: [],
  talismanes: [], mascota: "", estrellas_mascota: 1, habilidades: [], auras: [], elixir: "", pocion_pct: 50,
  cenit_nivel: 0, cenit: {}, cubo: [], ficha_juego: {}, ajuste: [],
});

/** `Personaje.desde_dict`: solo los campos conocidos, con sus valores por defecto. */
export function personajeDesde(datos: Record<string, any>): Personaje {
  const p = CAMPOS_DEFECTO();
  for (const clave of Object.keys(p) as (keyof Personaje)[]) {
    if (Object.hasOwn(datos, clave)) (p as any)[clave] = structuredClone(datos[clave]);
  }
  if (!(CLASES as readonly string[]).includes(p.clase)) p.clase = CLASE;
  return p;
}

export function personajeVacio(clase: string = CLASE): Personaje {
  return { ...CAMPOS_DEFECTO(), clase, habilidades: [0, 1, 2, 3].map(() => ({ id: "", nivel: 1 })) };
}

export interface FilaHabilidad {
  id: string;
  nivel: number;
  dano: number;
  usos: number;
  tipo: string;
}

export interface Resultado {
  ficha: Record<string, number>;
  dps: number;
  habilidades: FilaHabilidad[];
  fuentes: Record<string, Record<string, number>>;
}

export interface Clase {
  hp: number;
  hp_lvl: number;
  atk_ms: number;
  primary: string;
  ranged: boolean;
  weapons: string[];
}

type Efecto = [string, Record<string, any>];

const RE_ARTE_ARMA = /w\/(?:legend_)?([a-z]+)_\d+\.png$/;

/** Tipo del arma (`wtype`) por su dibujo (`w/legend_staff_3.png` → `staff`). */
export function tipoArma(arma: Record<string, any> | undefined | null, armasClase: string[]): string {
  if (!arma || Object.keys(arma).length === 0) return "";
  let tipo = String(arma.wtype || "");
  if (!tipo) tipo = RE_ARTE_ARMA.exec(String(arma.arte || ""))?.[1] ?? "";
  if (armasClase.includes(tipo) || armasClase.length === 0) return tipo;
  return String(armasClase[0]);
}

function campo(patron: RegExp, texto: string, defecto: string): string {
  return patron.exec(texto)?.[1] ?? defecto;
}

export function valorToken(valor: unknown, tokens: Record<string, any>, rango: number): number {
  if (typeof valor === "string" && valor.startsWith("$")) {
    const token = tokens[valor.slice(1)];
    if (token === undefined) throw new ErrorClave(valor);
    return ent(token[0]) + ent(token[1]) * (rango - 1);
  }
  return ent(valor);
}

/** Peso de `vs_distant_bp` en `_estimate_dps10`: 40 a distancia, 10 cuerpo a cuerpo. */
export function pesoLejanoClase(clase: Clase): number {
  return clase.ranged ?? true ? 40 : 10;
}

const unicos = <T>(lista: T[]): T[] => [...new Set(lista)];

export class Motor {
  private readonly cacheClase = new Map<string, Clase>();

  constructor(readonly d: DatosJuego) {}

  habilidadPermitida(idHabilidad: string, clase: string): boolean {
    const hab = this.d.habilidades[idHabilidad];
    if (!hab) return false;
    const fam = String(hab.fam || hab.cls || "");
    let exclusivas: Set<string>;
    try {
      exclusivas = new Set(this.d.constante("skill_data", "EXCLUSIVE"));
    } catch (e) {
      if (!(e instanceof ErrorClave)) throw e;
      exclusivas = new Set(["doomcaller"]);
    }
    if (exclusivas.has(fam) || exclusivas.has(clase)) return fam === clase;
    return true;
  }

  tipoArma(p: Personaje): string {
    return tipoArma(p.equipo.weapon, this.clase(p.clase).weapons);
  }

  habilidadEncaja(ident: string, tipo: string): boolean {
    if (!ident || !tipo) return true;
    const permitidas: string[] = this.d.habilidades[ident]?.wt || [];
    return permitidas.length === 0 || permitidas.includes(tipo);
  }

  /** La entrada de la clase en `Defs.CLASSES` lleva referencias a DeskData: se lee del texto. */
  clase(clase: string = CLASE): Clase {
    const clave = (CLASES as readonly string[]).includes(clase) ? clase : CLASE;
    const guardada = this.cacheClase.get(clave);
    if (guardada) return guardada;
    const texto = String(this.d.constante("defs", "CLASSES"));
    let bloque = texto.slice(texto.indexOf(`"${clave}"`));
    bloque = bloque.slice(0, bloque.indexOf("}"));
    const atk = /"atk_ms":\s*(\d+)/.exec(bloque);
    if (!atk) throw new ErrorClave(`atk_ms de ${clave}`);
    const resultado: Clase = {
      hp: this.c("HERO_HP"), hp_lvl: this.c("HERO_HP_PER_LEVEL"),
      atk_ms: Number(atk[1]),
      primary: campo(/"primary":\s*"(\w+)"/, bloque, "int"),
      ranged: campo(/"ranged":\s*(\w+)/, bloque, "true") === "true",
      weapons: [...campo(/"weapons":\s*\[([^\]]*)\]/, bloque, "").matchAll(/"(\w+)"/g)].map((m) => m[1]!),
    };
    this.cacheClase.set(clave, resultado);
    return resultado;
  }

  private c(nombre: string): number {
    return enteroTexto(this.d.constante("desk_data", nombre));
  }

  private cap(nombre: string): number {
    return enteroTexto(this.d.constante("defs", nombre));
  }

  private equilibrio(clave: string, nivel: number, final: string, clase: string): number {
    const balance = this.d.tabla("defs.BALANCE");
    if (!tiene(balance, clave)) throw new ErrorClave(`defs.BALANCE.${clave}`);
    const base = ent(obtener(balance[clave], clase, 100));
    const ultimo = ent(obtener(obtener(balance, final, balance[clave]), clase, base));
    const desde = this.cap("GUARD_FROM_LEVEL"), max = this.cap("MAX_LEVEL");
    return base + md(ultimo - base, Math.max(0, Math.min(nivel - desde, max - desde)), max - desde);
  }

  private sumar(tot: Record<string, number>, fuentes: Record<string, Record<string, number>>, origen: string,
    mods: any[] | undefined | null, principal = "int"): void {
    for (const mod of mods ?? []) {
      const clave = mod[0] === "main" ? principal : String(mod[0]);
      const valor = ent(mod[1]);
      tot[clave] = (tot[clave] ?? 0) + valor;
      const porOrigen = (fuentes[clave] ??= {});
      porOrigen[origen] = (porOrigen[origen] ?? 0) + valor;
    }
  }

  /** `Items.gem_mods`: cada gema da un bonus distinto en arma, armadura o joya, hasta los engastes de la ranura. */
  private gemas(ranura: string, objeto: Record<string, any>): any[] {
    const base = ranura.replace(/2$/, "");
    const tipo = base === "weapon" ? "weapon" : base === "ring" || base === "necklace" ? "acc" : "armor";
    const gemas = this.d.tabla("gem_data.GEMS");
    const tope = ent(obtener(this.d.tabla("gem_data.SOCKETS"), base, 0));
    return ((objeto.engastes || []) as string[]).slice(0, Math.max(0, tope)).filter((g) => tiene(gemas, g)).map((g) => gemas[g][tipo]);
  }

  /** `effect_key` y `unique_of` del juego: el efecto del objeto y su definición. El Sigilo vinculado manda. */
  efecto(objeto: Record<string, any>): Efecto | null {
    const sigilos = this.d.tabla("sigil_data.SIGILS");
    const sigilo = sigilos[objeto.sigilo || ""];
    if (objeto.sigilo && sigilo) {
      const fx = String(sigilo.fx ?? "");
      const corte = fx.indexOf(":");
      const prefijo = corte >= 0 ? fx.slice(0, corte) : fx;
      const ident = corte >= 0 ? fx.slice(corte + 1) : "";
      const tabla = ({ u: "wiki_data.UNIQUES", k: "kon_data.ITEMS", w: "divine_data.WEAPON" } as Record<string, string>)[prefijo];
      const definicion = tabla ? obtener(this.d.tabla(tabla), ident, null) : null;
      // `Items.sigil_effect`: el arma divina vinculada se identifica como `d:` y no `w:`.
      const clave = prefijo === "w" ? `d:${ident}` : fx;
      return definicion ? [clave, definicion] : null;
    }
    const kon = this.d.tabla("kon_data.ITEMS");
    if (tiene(kon, objeto.kon)) return [`k:${objeto.kon}`, kon[objeto.kon]];
    const unicosTabla = this.d.tabla("wiki_data.UNIQUES");
    if (tiene(unicosTabla, objeto.unico)) return [`u:${objeto.unico}`, unicosTabla[objeto.unico]];
    return null;
  }

  mascota(p: Personaje): Record<string, any> | null {
    const original = obtener(this.d.tabla("minion_data.MINIONS"), p.mascota, null);
    if (!original) return null;
    const maxEstrellas = original.ult ? 1 : 5;
    const k = Math.max(1, Math.min(p.estrellas_mascota, maxEstrellas)) - 1;
    const definicion = structuredClone(original);
    if (k <= 0) return definicion;
    // `Sim.pet_def`: cada estrella extra sube los mods y los tokens, acorta los tiempos («s») y amplía las áreas.
    const potencia = enteroTexto(this.d.constante("defs", "PET_STAR_POWER_BP"));
    const prisa = ent(obtener(definicion, "star_haste_bp", this.capOpcional("PET_STAR_HASTE_BP", 500)));
    const area = this.capOpcional("PET_STAR_AREA_BP", 1000);
    for (const [clave, token] of Object.entries<any[]>(definicion.tok ?? {})) {
      const base = ent(token[0]);
      const unidad = token.length > 2 ? String(token[2]) : "";
      if ((unidad === "s" && clave !== "seconds") || (p.mascota === "hollow_warlock" && clave === "amount")) {
        token[0] = md(base, 10000 - k * prisa, 10000);
      } else {
        const valor = md(base, 10000 + k * potencia, 10000);
        token[0] = clave === "chance" ? Math.min(valor, 10000) : valor;
      }
    }
    for (const mod of definicion.mods ?? []) mod[1] = md(ent(mod[1]), 10000 + k * potencia, 10000);
    for (const regla of definicion.rules ?? []) {
      const nth = obtener(regla, "nth", 0);
      if (Number.isInteger(nth) && nth >= 50000) regla.nth = Math.max(40000, nth - div(k, 2) * 10000);
      for (const accion of regla.do ?? []) {
        let indice = -1;
        if (["st_around", "st_near"].includes(String(accion[0]))) indice = 2;
        else if (String(accion[0]) === "dmg" && accion.length > 4 && ["near", "splash", "others"].includes(String(accion[3]))) indice = 4;
        if (indice >= 0 && Number.isInteger(accion[indice]) && accion[indice] > 0) accion[indice] = md(accion[indice], 10000 + k * area, 10000);
      }
    }
    return definicion;
  }

  /** `Defs.safe_ability`: alguno de sus beneficios da invulnerabilidad o impide morir. */
  habilidadSegura(ident: string): boolean {
    const beneficios = this.d.tabla("kit_data.BUFFS");
    for (const b of this.d.habilidades[ident]?.buffs ?? []) {
      const sid = Array.isArray(b) && b.length ? String(b[0]) : String(b);
      const definicion = beneficios[sid] ?? {};
      if (definicion.invuln || definicion.nodeath) return true;
    }
    return false;
  }

  /** Constante entera de `core/defs` (p. ej. `CAP_DR_BP`), o `defecto` si no está en los datos. */
  tope(nombre: string, defecto: number): number {
    return this.capOpcional(nombre, defecto);
  }

  private capOpcional(nombre: string, defecto: number): number {
    try {
      return this.cap(nombre);
    } catch (e) {
      if (e instanceof ErrorClave || e instanceof TypeError) return defecto;
      throw e;
    }
  }

  nivelesCubo(): number {
    return ent(obtener(this.d.tabla("core/cube_data"), "ULT_STAGES", 60));
  }

  /** `Sim.cube_charms` sin los ya equipados en `p.talismanes` (un mismo efecto solo cuenta una vez). */
  amuletosCubo(p: Personaje): string[] {
    if (!p.cubo?.length) return [];
    const talismanes = this.d.tabla("bless_data.BLESSINGS");
    const vistos = new Set(p.talismanes);
    const salida: string[] = [];
    for (const entrada of p.cubo.slice(0, this.nivelesCubo())) {
      if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) continue;
      const bid = String(entrada.b || "");
      if (!bid || vistos.has(bid) || !tiene(talismanes, bid)) continue;
      const bc = String(obtener(talismanes[bid], "cls", ""));
      if (bc !== "" && bc !== p.clase) continue;
      vistos.add(bid);
      salida.push(bid);
    }
    return salida;
  }

  /** Fuentes con efectos (`fx`) y su rango, como en `_talent_recalc`. */
  efectos(p: Personaje): [Record<string, any>, number][] {
    const efectos: [Record<string, any>, number][] = [];
    const talentos = this.d.talentos;
    for (const [id, rango] of Object.entries(p.talentos)) {
      if (rango > 0 && tiene(talentos, id)) efectos.push([talentos[id], rango]);
    }
    for (const id of this.nodosAscendencia(p)) efectos.push([talentos[id], 1]);
    const vistos = new Set<string>();
    for (const objeto of Object.values(p.equipo)) {
      const efecto = this.efecto(objeto ?? {});
      if (efecto && !vistos.has(efecto[0])) {
        vistos.add(efecto[0]);
        efectos.push([efecto[1], 1]);
      }
    }
    const talismanes = this.d.tabla("bless_data.BLESSINGS");
    for (const t of unicos(p.talismanes)) if (tiene(talismanes, t)) efectos.push([talismanes[t], 1]);
    for (const t of this.amuletosCubo(p)) efectos.push([talismanes[t], 1]);
    const mascota = this.mascota(p);
    if (mascota) efectos.push([mascota, 1]);
    return efectos;
  }

  nodosAscendencia(p: Personaje): string[] {
    const asc = obtener(this.d.tabla("kit_data.ASCENDANCIES"), p.ascendencia, null);
    if (!asc || p.nivel < ent(this.d.constante("defs", "ASC_LVL")[0])) return [];
    return [asc.nodes[0], ...p.nodos_ascendencia.filter((n) => asc.nodes.slice(1).includes(n))];
  }

  /** `am`: modificadores por habilidad de los efectos `amod` y de las piedras de habilidad. */
  modificadoresHabilidad(p: Personaje): Record<string, Record<string, number>> {
    const deClase: string[] = obtener(this.d.tabla("kit_data.CLASS_ABILITIES"), p.clase, []);
    const objetivos = unicos([...deClase, ...p.habilidades.filter((h) => h.id).map((h) => h.id as string)]);
    const am: Record<string, Record<string, number>> = {};
    for (const [fuente, rango] of this.efectos(p)) {
      for (const efecto of fuente.fx ?? []) {
        if (efecto[0] !== "amod") continue;
        const valor = valorToken(efecto[3], fuente.tok ?? {}, rango);
        for (const ident of objetivos) {
          if (this.selecciona(String(efecto[1]), ident)) {
            const mods = (am[ident] ??= {});
            mods[efecto[2]] = (mods[efecto[2]] ?? 0) + valor;
          }
        }
      }
    }
    const danoPorNivel = enteroTexto(this.d.constante("defs", "STONE_LVL_DMG_BP"));
    const apoyos = this.d.tabla("skill_data.SUPPORTS");
    for (const habilidad of p.habilidades) {
      if (!habilidad.id) continue;
      const mods = (am[habilidad.id] ??= {});
      mods.dmg = (mods.dmg ?? 0) + (ent(obtener(habilidad, "nivel", 1)) - 1) * danoPorNivel;
      // `_stone_mods`: la piedra de apoyo engastada en la de habilidad (`support_mod`).
      const apoyo = apoyos[habilidad.apoyo || ""];
      if (habilidad.apoyo && apoyo && this.apoyoEncaja(habilidad.apoyo, habilidad.id)) {
        const nivelApoyo = ent(obtener(habilidad, "nivel_apoyo", 1));
        for (const [clave, base, porNivel] of apoyo.mods ?? []) {
          mods[clave] = (mods[clave] ?? 0) + ent(base) + ent(porNivel) * (nivelApoyo - 1);
        }
      }
    }
    return am;
  }

  /** `Sim.support_fits`: la piedra de apoyo es de la habilidad (o de su versión base, `src`). */
  apoyoEncaja(apoyo: string, habilidad: string): boolean {
    const definicion = obtener(this.d.tabla("skill_data.SUPPORTS"), apoyo, null);
    const datos = obtener(this.d.habilidades, habilidad, null);
    return Boolean(definicion && datos) && String(definicion.for) === String(obtener(datos, "src", habilidad));
  }

  selecciona(selector: string, ident: string): boolean {
    if (selector.startsWith("st:")) return selector.slice(3) === ident;
    const habilidad = obtener(this.d.habilidades, ident, null);
    if (habilidad == null) return false;
    if (selector === "all") return true;
    if (selector.startsWith("ab:")) return [ident, String(obtener(habilidad, "src", ""))].includes(selector.slice(3));
    if (selector.startsWith("kind:")) return selector.slice(5) === habilidad.kind;
    const etiquetas = habilidad.tags;
    return Array.isArray(etiquetas) ? etiquetas.includes(selector.slice(4)) : String(etiquetas).includes(selector.slice(4));
  }

  /** Auras del Doomcaller en sus 3 huecos (`Sim.aura_slots`), con "" en los huecos cerrados. */
  aurasEfectivas(p: Personaje): string[] {
    if (p.clase !== "doomcaller") return [];
    const aurasTabla = this.d.tabla("kit_data.WYRM_AURAS");
    const kit = this.d.tabla("core/kit_data");
    const huecos = ((kit.WYRM_AURA_SLOT_LVL || [5, 10, 20]) as unknown[]).map(ent);
    const orden = ((kit.WYRM_AURA_ORDER || Object.keys(aurasTabla)) as unknown[]).map(String);
    const disponible = orden.filter((a) => tiene(aurasTabla, a) && p.nivel >= ent(obtener(aurasTabla[a], "lvl", 1)));
    let elegidas = (p.auras || []).map(String);
    if (!elegidas.some(Boolean)) elegidas = [...disponible];
    const salida: string[] = [];
    huecos.forEach((nivelHueco, i) => {
      let ak = i < elegidas.length ? elegidas[i]! : "";
      if (p.nivel < nivelHueco || !disponible.includes(ak) || salida.includes(ak)) ak = "";
      salida.push(ak);
    });
    return salida;
  }

  /** `compute_stats` limitado a lo que afecta al daño y a la supervivencia. */
  ficha(p: Personaje): [Record<string, number>, Record<string, Record<string, number>>] {
    const clase = this.clase(p.clase);
    const principal = clase.primary;
    const tot: Record<string, number> = {};
    const fuentes: Record<string, Record<string, number>> = {};
    const sumar = (origen: string, mods: any[] | undefined | null) => this.sumar(tot, fuentes, origen, mods, principal);
    const t = (clave: string) => tot[clave] ?? 0;
    const kon = this.d.tabla("kon_data.ITEMS"), sigilos = this.d.tabla("sigil_data.SIGILS");
    const efectosVistos = new Set<string>();
    for (const ranura of RANURAS) {
      const objeto = p.equipo[ranura] || {};
      sumar(`equipo:${ranura}`, objeto.lineas ?? []);
      // `kon_mods`: las líneas fijas del KON.
      if (tiene(kon, objeto.kon)) sumar(`kon:${objeto.kon}`, obtener(kon[objeto.kon], "sec", []));
      // `unique_of`: los mods del efecto (único, KON o arma divina) cuentan una vez aunque se repita.
      const efecto = this.efecto(objeto);
      if (efecto && !efectosVistos.has(efecto[0])) {
        efectosVistos.add(efecto[0]);
        const origen = objeto.sigilo ? `sigilo:${objeto.sigilo}` : efecto[0].replaceAll("k:", "kon:").replaceAll("u:", "unico:");
        sumar(origen, obtener(efecto[1], "mods", []));
      }
      if (tiene(sigilos, objeto.sigilo) && !objeto.kon) sumar(`sigilo:${objeto.sigilo}`, obtener(sigilos[objeto.sigilo], "mods", []));
      if (!objeto.kon) sumar(`engaste:${ranura}`, this.gemas(ranura, objeto));
    }
    sumar("ajuste:ficha", p.ajuste);
    const mascota = this.mascota(p);
    if (mascota) sumar(`mascota:${p.mascota}`, mascota.mods ?? []);
    const talismanes = this.d.tabla("bless_data.BLESSINGS");
    const talismanesVistos = new Set<string>();
    for (const talisman of p.talismanes) {
      if (tiene(talismanes, talisman) && !talismanesVistos.has(talisman)) {
        talismanesVistos.add(talisman);
        sumar(`talisman:${talisman}`, obtener(talismanes[talisman], "mods", []));
      }
    }

    // El Cubo (`Sim.cube_mods` y `Sim.cube_charms`, sin duplicar amuletos).
    p.cubo.slice(0, this.nivelesCubo()).forEach((entrada, i) => {
      if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) return;
      if (entrada.k && entrada.v) {
        sumar(`cubo:${i + 1}`, [[String(entrada.k), ent(entrada.v)]]);
      } else if (entrada.b) {
        const cbid = String(entrada.b);
        if (tiene(talismanes, cbid) && !talismanesVistos.has(cbid)) {
          const bc = String(obtener(talismanes[cbid], "cls", ""));
          if (bc === "" || bc === p.clase) {
            talismanesVistos.add(cbid);
            sumar(`cubo:${i + 1}`, obtener(talismanes[cbid], "mods", []));
          }
        }
      }
    });

    // Elixir activo (`compute_stats`: sus `mods` van tal cual, sin cambiar «main» por el atributo).
    if (p.elixir && p.nivel >= ent(obtener(this.d.tabla("core/defs"), "ELIXIR_MIN_LEVEL", 10))) {
      const elixir = obtener(this.d.tabla("defs.ELIXIRS"), p.elixir, null);
      if (elixir) {
        for (const [claveEl, valorEl] of elixir.mods ?? []) {
          const clave = String(claveEl);
          tot[clave] = (tot[clave] ?? 0) + ent(valorEl);
          (fuentes[clave] ??= {})[`elixir:${p.elixir}`] = ent(valorEl);
        }
      }
    }

    // Cénit (`Defs.PARAGON`): cada atributo por puntos asignados, con su tope `max`.
    if (p.cenit && Object.keys(p.cenit).length) {
      const paragon = this.d.tabla("defs.PARAGON");
      for (const [clavePg, ptsRaw] of Object.entries(p.cenit)) {
        const nodo = paragon[clavePg];
        if (!nodo) continue;
        let pts = Math.max(0, ent(ptsRaw));
        const capPg = ent(obtener(nodo, "max", 0));
        if (capPg > 0) pts = Math.min(pts, capPg);
        if (pts > 0) sumar(`cenit:${clavePg}`, [[String(nodo.stat), pts * ent(nodo.per)]]);
      }
    }

    const sumas: Record<string, number> = {};
    const tipos: Record<string, string> = {};
    const origenTalento: Record<string, Record<string, number>> = {};
    const talentos = this.d.talentos;
    for (const [id, rango] of Object.entries(p.talentos)) {
      const talento = talentos[id];
      if (!talento || rango < 1) continue;
      for (const [clave, tipo, base, porRango] of talento.mods) {
        const valor = ent(base) + ent(porRango) * (rango - 1);
        sumas[clave] = (sumas[clave] ?? 0) + valor;
        tipos[clave] = tipo;
        (origenTalento[clave] ??= {})[`talento:${id}`] = valor;
      }
    }
    for (const id of this.nodosAscendencia(p)) {
      for (const [clave, tipo, base] of talentos[id].mods) {
        sumas[clave] = (sumas[clave] ?? 0) + ent(base);
        tipos[clave] = tipo;
        (origenTalento[clave] ??= {})[`ascendencia:${id}`] = ent(base);
      }
    }
    for (const [clave, suma] of Object.entries(sumas)) {
      const entero = tipos[clave] === "int";
      const destino = clave === "main" ? principal : clave;
      tot[destino] = (tot[destino] ?? 0) + (entero ? div(suma, 10000) : suma);
      for (const [origen, parcial] of Object.entries(origenTalento[clave]!)) {
        (fuentes[destino] ??= {})[origen] = entero ? div(parcial, 10000) : parcial;
      }
    }

    const o: Record<string, number> = {};
    // `tconv`: «el X % de tu A se suma a tu B» (`_conv`), con el valor de A en ese punto del cálculo.
    const conversiones: [string, string, number][] = [];
    for (const [fuente, rango] of this.efectos(p)) {
      for (const f of fuente.fx ?? []) if (f[0] === "conv") conversiones.push([String(f[1]), String(f[2]), valorToken(f[3], fuente.tok ?? {}, rango)]);
    }
    const conv = (destino: string) =>
      conversiones.reduce((s, [a, b, v]) => (b === destino && Object.hasOwn(o, a) ? s + md(o[a]!, v, 10000) : s), 0);
    o.max_mana = this.c("HERO_MANA") + t("mana");
    let primario = this.c("HERO_PRIMARY") + t(principal) + conv("primary");
    primario = md(primario, 10000 + t("primary_bp"), 10000);
    o.primary = primario;
    o.max_hp = Math.max(1, md(clase.hp + clase.hp_lvl * (p.nivel - 1) + t("hp"), 10000 + Math.max(-9000, t("hp_bp")), 10000));
    if (t("hp_more_bp")) o.max_hp = Math.max(1, md(o.max_hp, 10000 + t("hp_more_bp"), 10000));
    o.max_hp += conv("max_hp");
    const atk: number = obtener(tot, "wdmg", 1) + t("dmg_flat");
    o.atk = atk;
    const danoClase = this.equilibrio("cdmg", p.nivel, "cdmg_end", p.clase);
    o.hit = Math.max(1, md(md(atk, 100 + primario, 100), danoClase, 100));
    o.dmg_bp = t("dmg_bp");
    const mostrado = md(o.hit, 10000 + o.dmg_bp, 10000);
    const dispersion = this.cap("HIT_SPREAD_PM");
    o.dmg_min = Math.max(1, md(mostrado, 1000 - dispersion, 1000));
    o.dmg_max = Math.max(o.dmg_min, md(mostrado, 1000 + dispersion, 1000));
    o.wspd = obtener(tot, "wspd", 100);
    o.aspd_bp = t("aspd_bp");
    o.aspd = Math.max(1000, md(10000 + o.aspd_bp, o.wspd, 100));
    o.atk_need = clase.atk_ms * 100;
    o.crit_bp = Math.max(0, Math.min(this.c("HERO_CRIT_BP") + t("crit_bp"), this.cap("CAP_CRIT_BP")));
    o.ablvl = t("ablvl");
    // El atributo principal es el de la clase; la fuerza suma armadura y la inteligencia, resistencia mágica.
    const fuerza = principal === "str" ? primario : t("str");
    const inteligencia = principal === "int" ? primario : t("int");
    o.armor = md(t("armor") + fuerza, 10000 + t("armor_bp"), 10000) + conv("armor");
    o.mres = md(t("mres") + inteligencia, 10000 + t("mres_bp"), 10000) + conv("mres");
    o.regen = t("regen") + md(o.max_hp, t("regen_mhp_bp"), 10000);
    o.critdmg_bp = this.c("HERO_CRITDMG_BP") + t("critdmg_bp") + conv("critdmg_bp");
    for (const tipo of TIPOS_DANO) o[`dmg_${tipo}_bp`] = t(`dmg_${tipo}_bp`);
    // Espinas: el daño que devuelves a quien te golpea (no entra en el DPS de la ficha).
    let espinas = t("thorns");
    if (this.d.tabla("defs.BALANCE").thorns_main === true) espinas = md(md(espinas, 100 + primario, 100), danoClase, 100);
    espinas += md(o.armor, t("armor_thorns_bp"), 10000) + conv("thorns");
    o.thorns = md(espinas, 10000 + t("thorns_bp") + o.dmg_physical_bp! + o.dmg_bp, 10000);
    if (t("thorns_more_bp")) o.thorns = md(o.thorns, 10000 + t("thorns_more_bp"), 10000);
    o.minion_more_bp = t("minion_more_bp");
    o.loh = t("loh") + md(o.max_hp, t("loh_mhp_bp"), 10000);
    o.cdr_bp = Math.max(0, Math.min(t("cdr_bp"), this.cap("CAP_CDR_BP")));
    o.cd_rate_bp = div(100000000, 10000 - o.cdr_bp);
    o.boss_bp = t("boss_bp") + ent(obtener(this.d.tabla("defs.BALANCE").boss, p.clase, 0));
    o.mana_regen = t("manaregen");
    o.mok = t("mok");
    o.dot_bp = t("dot_bp");
    for (const clave of [...CLAVES_CONDICION, "basic_bp", "strong_bp", "special_bp", "vuln_bp"]) o[clave] = t(clave);
    o.mcr_bp = Math.min(this.cap("CAP_MCR_BP"), t("mcr_bp"));
    o.dr_bp = t("dr_bp") + this.equilibrio("guard", p.nivel, "guard_end", p.clase);
    // Bonus de farmeo: experiencia, oro, hallazgo mágico, velocidad y probabilidad de élites.
    for (const clave of ["xp_bp", "gf_bp", "mf_bp", "move_bp", "elite_bp", "drop_bp"]) o[clave] = t(clave);
    this.defensa(o, tot, p);
    return [o, fuentes];
  }

  /** Defensa de `compute_stats` que no usa el DPS: esquiva, resistencias y reducción contra grandes (para el EHP). */
  private defensa(o: Record<string, number>, tot: Record<string, number>, p: Personaje): void {
    const t = (clave: string) => tot[clave] ?? 0;
    const esquivaClase = ent(obtener(obtener(this.d.tabla("defs.BALANCE"), "dodge", {}), p.clase, 0));
    o.dodge_bp = Math.max(0, Math.min(this.c("HERO_DODGE_BP") + esquivaClase + t("dodge_bp"), this.capOpcional("CAP_DODGE_BP", 4500)));
    const topeRes = this.capOpcional("CAP_RES_BP", 7000);
    for (const tipo of TIPOS_DANO) o[`res_${tipo}_bp`] = Math.max(0, Math.min(t(`res_${tipo}_bp`), topeRes));
    if (t("dodge_pdr_bp") > 0) o.res_physical_bp = Math.min(topeRes, o.res_physical_bp! + md(o.dodge_bp, t("dodge_pdr_bp"), 10000));
    o.bigdr_bp = Math.min(this.capOpcional("CAP_BIGDR_BP", 4000), t("bigdr_bp"));
  }

  /** Copia del personaje con el ajuste que hace que su ficha coincida con la del juego. */
  calibrar(p: Personaje): Personaje {
    const q = personajeDesde({ ...p, ajuste: [] });
    const objetivo: Record<string, number> = {};
    for (const [k, v] of Object.entries(p.ficha_juego ?? {})) if (Object.hasOwn(CALIBRABLES, k) && v != null) objetivo[k] = ent(v);
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      const [o] = this.ficha(q);
      const lineas = new Map<string, number>(q.ajuste.map(([c, v]) => [c, v]));
      let cambio = false;
      for (const [claveFicha, meta] of Object.entries(objetivo)) {
        let [clave, multiplicador] = CALIBRABLES[claveFicha]!;
        if (clave === "main") clave = this.clase(p.clase).primary;
        let diferencia = meta - (o[claveFicha] ?? 0);
        if (diferencia === 0) continue;
        if (multiplicador) {
          const base = Object.hasOwn(o, multiplicador) ? o[multiplicador]! : this.fichaTotal(q, multiplicador);
          diferencia = redondear((diferencia * 10000) / Math.max(1, 10000 + base));
        }
        if (diferencia) {
          lineas.set(clave, (lineas.get(clave) ?? 0) + diferencia);
          cambio = true;
        }
      }
      q.ajuste = [...lineas].filter(([, v]) => v).map(([c, v]) => [c, v] as Linea);
      if (!cambio) break;
    }
    return q;
  }

  /** Suma sin derivar de una estadística (por ejemplo `primary_bp`), de todas las fuentes. */
  fichaTotal(p: Personaje, clave: string): number {
    return Object.values(this.ficha(p)[1][clave] ?? {}).reduce((s, v) => s + v, 0);
  }

  nivelHabilidad(nivelPiedra: number, ablvl: number): number {
    return 1 + div((nivelPiedra - 1) * 9, 19) + ablvl;
  }

  /** `ability_pm`: daño de una acción en milésimas del golpe. */
  multiplicador(ident: string, nivel: number, am: Record<string, number>): number {
    const habilidad = this.d.habilidades[ident];
    const m = (clave: string) => am[clave] ?? 0;
    let total = 0, unaVez = 0, primero = true;
    for (const clave of ["hits", "end", "zend"]) {
      for (const golpe of habilidad[clave] ?? []) {
        if (obtener(golpe, "when", "") === "nth") continue;
        let n = ent(obtener(golpe, "n", 1));
        if (primero || habilidad.strikes_all) {
          n += div(m("strikes"), 10000);
          primero = false;
        }
        if (["multi", "chain"].includes(golpe.a) && !golpe.rep) n = Math.min(n, 2);
        let valor = (ent(golpe.pm) + ent(obtener(golpe, "lv", 0)) * (nivel - 1)) * n;
        valor = md(valor, 10000 + m("twin"), 10000);
        if (["near", "all", "splash"].includes(golpe.a)) valor = div(valor * 3, 2);
        if (clave === "hits") total += valor;
        else unaVez += valor;
      }
    }
    if (Object.hasOwn(habilidad, "chan") && ent(habilidad.chan[1]) > 0) {
      let intervalo = ent(habilidad.chan[1]);
      if (Object.hasOwn(habilidad, "ramp")) intervalo = div(intervalo + ent(habilidad.ramp[1]), 2);
      total *= div(ent(habilidad.chan[0]), Math.max(1, intervalo));
    } else if (Object.hasOwn(habilidad, "zone")) {
      total *= Math.max(1, div(ent(habilidad.zone[0]), ent(habilidad.zone[1])));
    } else if (Object.hasOwn(habilidad, "summon")) {
      total *= div(ent(habilidad.summon[0]), ent(habilidad.summon[1]));
    }
    total += unaVez;
    if (Object.hasOwn(habilidad, "spend")) total = md(total, 10000 + 3 * ent(habilidad.spend[1]), 10000);
    return md(md(total, 10000 + m("dmg"), 10000), Math.max(0, 10000 + m("more")), 10000);
  }

  /** `_estimate_dps10`. `estados` sustituye a los de la clase en los bonus contra estados (por defecto, los del juego). */
  calcular(p: Personaje, estados: string[] | null = null): Resultado {
    const [o, fuentes] = this.ficha(p);
    const am = this.modificadoresHabilidad(p);
    const habilidades = this.d.habilidades;
    let golpe = div(o.dmg_min! + o.dmg_max!, 2);
    golpe = md(golpe, 10000 + md(o.crit_bp!, o.critdmg_bp!, 10000), 10000);
    const acciones = md(1000, o.aspd!, o.atk_need!);
    let total = 0, usadas = 0;
    const porAccion: Record<number, number> = {};
    let idGolpe = "", idPoder = "";
    const detalle: FilaHabilidad[] = [];
    const exigir = (clave: string) => {
      if (!Object.hasOwn(o, clave)) throw new ErrorClave(clave);
      return o[clave]!;
    };
    for (const casilla of p.habilidades) {
      const ident: string = casilla.id || "";
      if (!ident || !tiene(habilidades, ident)) continue;
      const habilidad = habilidades[ident];
      const mods = am[ident] ?? {};
      const nivel = this.nivelHabilidad(ent(obtener(casilla, "nivel", 1)), o.ablvl!);
      let dano = md(golpe, this.multiplicador(ident, nivel, mods), 1000);
      dano = md(md(dano, 10000 + exigir(`dmg_${habilidad.type}_bp`), 10000), 10000 + exigir(`${habilidad.kind}_bp`), 10000);
      let usos = 0;
      if (habilidad.kind === "special") {
        let cd = ent(habilidad.cd) + ent(obtener(habilidad, "cd_lv", 0)) * (nivel - 1);
        const tope = this.habilidadSegura(ident) ? this.capOpcional("CAP_SAFE_CDR_BP", 4000) : this.cap("CAP_CDR_BP");
        cd = Math.max(0, md(cd, 10000 - Math.min(tope, o.cdr_bp! + (mods.cd ?? 0)), 10000 - o.cdr_bp!));
        usos = Math.min(acciones - usadas, div(md(1000, o.cd_rate_bp!, Math.max(1000, cd)), 100));
        if (usos > 0 && dano > 0) {
          usadas += usos;
          total += usos * dano;
        }
      } else if (habilidad.kind === "basic" && !idGolpe) {
        idGolpe = ident;
        porAccion[0] = dano;
      } else if (habilidad.kind === "strong" && !idPoder) {
        idPoder = ident;
        porAccion[1] = dano;
      }
      detalle.push({ id: ident, nivel, dano, usos, tipo: habilidad.kind });
    }
    let resto = Math.max(0, acciones - usadas);
    let usosPoder = 0;
    if (idPoder && resto > 0) {
      let gananciaGolpe = 0;
      if (idGolpe) {
        const modsGolpe = am[idGolpe] ?? {};
        gananciaGolpe = Math.max(0, md(ent(habilidades[idGolpe].gain) + div(modsGolpe.gain ?? 0, 10000), 10000 + (modsGolpe.gainpct ?? 0), 10000));
      }
      const ganancia = gananciaGolpe * 100 + md(o.mana_regen!, 10000, Math.max(1, acciones));
      const poder = habilidades[idPoder];
      const coste = Math.max(1, md(md(ent(poder.cost), 10000 + (am[idPoder]?.cost ?? 0), 10000), 10000 - o.mcr_bp!, 10000)) * 100;
      usosPoder = Math.min(resto, md(resto, ganancia, coste + ganancia));
      const canal = obtener(poder, "chan", [0, 0]);
      if (ent(canal[0]) > 0) {
        const ocupado = Math.max(1, div(md(ent(canal[0]), o.aspd!, o.atk_need!), 100));
        usosPoder = Math.min(usosPoder, div(resto, ocupado));
        resto -= usosPoder * (ocupado - 1);
      }
    }
    const usosGolpe = Math.max(0, resto - usosPoder);
    total += usosPoder * (porAccion[1] ?? 0) + usosGolpe * (porAccion[0] ?? 0);
    for (const fila of detalle) {
      fila.usos = fila.id === idPoder ? usosPoder : fila.id === idGolpe ? usosGolpe : fila.usos;
    }
    // «Contra lejanos» pesa 40 en las clases a distancia y 10 cuerpo a cuerpo (`c["ranged"]`).
    o.peso_lejano = pesoLejanoClase(this.clase(p.clase));
    let condicion = o.vs_healthy_bp! * 30 + o.vs_injured_bp! * 30 + o.boss_bp! * 15 + o.vs_distant_bp! * o.peso_lejano;
    const aplicados = estados ?? obtener<string[]>(this.d.tabla("kit_data.CLASS_STATUS"), p.clase, []);
    for (const [estado, clave] of ESTADOS_CONDICION) if (aplicados.includes(estado)) condicion += o[clave]! * 25;
    const dps10 = md(div(total, 10), 1000000 + condicion, 1000000);
    o.acciones = acciones;
    o.dps10 = dps10;
    return { ficha: o, dps: dps10 / 10, habilidades: detalle, fuentes };
  }
}
