// Estimación de los efectos que la fórmula de la ficha del juego (`_estimate_dps10`) no cuenta.
//
// Port de `app/services/estimacion.py` de dungekon, sin contexto de combate (el del planificador): muchos Sigilos,
// KON, talismanes, mascotas y talentos dan su daño con condiciones («mientras…», «contra enemigos con…») o bonus
// temporales al empezar cada oleada. Aquí se cuentan con un peso: cuánto tiempo, o qué parte del daño, se cumple
// la condición. Lo que depende de probabilidades, muertes o golpes recibidos queda anotado como sin calcular.
//
// Supuestos según la clase (`Defs.CLASSES[cls].ranged`). A distancia: oleadas de menos de 5 s, los enemigos casi
// nunca llegan a su lado y casi no le golpean. Cuerpo a cuerpo: pelea dentro del grupo y le golpean a menudo.

import { ErrorClave, obtener } from "./datos";
import { ent, fdiv, redondear, redondearA } from "./enteros";
import { ESTADOS_CONDICION, type Motor, type Personaje, personajeDesde, valorToken } from "./motor";

// Mismo peso que da la ficha del juego a «más daño contra X» (`condicion += stat * 25`, en centésimas).
const PESO_ESTADO = 0.25;
// Duración de una oleada, para los bonus de «al empezar cada encuentro»: se limpian en menos de 5 s.
export const OLEADA_MS = 5000;
// `crowd:N`: N o más enemigos a menos de 4 m. Jugando a distancia casi nunca llegan.
const PESO_MULTITUD: Record<number, number> = { 1: 0.15, 2: 0.1 };
const PESO_MULTITUD_GRANDE = 0.05;
// Cuerpo a cuerpo se pelea dentro del grupo: casi siempre hay alguno al lado, y a menudo tres o más.
const PESO_MULTITUD_CUERPO: Record<number, number> = { 1: 0.95, 2: 0.85, 3: 0.7, 4: 0.55, 5: 0.4 };
// `alone:R`: ningún enemigo a menos de R: casi siempre a distancia, casi nunca cuerpo a cuerpo.
const PESO_SOLO = 0.9;
const PESO_SOLO_CUERPO = 0.1;
const PESO_JEFE = 0.15;
// Acciones de reglas que añaden daño o estados (si quedan sin estimar, se avisa).
const ACCIONES_OFENSIVAS = new Set(["dmg", "dmg_stat", "st", "st_near", "st_all", "st_around", "buff", "buff_rand", "recast", "extra", "cd"]);

/** Proporción esperada de impactos a enemigos lejanos (`dist > distant_dm`) sin contexto de combate. */
export function pesoLejanoEfectivo(distancia: boolean, engageDm: number | null, poderDm: number | null, distantDm: number): number {
  let base = distancia ? 0.45 : 0.1;
  // Alcance físico real de la habilidad de Poder y de la Principal (donde el héroe se detiene a atacar).
  if (poderDm !== null) {
    if (poderDm <= distantDm) base *= 0.15;
    else if (!distancia) base = Math.max(base, 0.2);
  }
  if (engageDm !== null) {
    if (engageDm <= distantDm) base *= Math.max(0.25, engageDm / Math.max(1, distantDm));
    else base *= 1 + Math.min(0.2, (engageDm - distantDm) / 200);
  }
  return Math.max(0, Math.min(1, base));
}

function vidaPorEncima(n: number, distancia: boolean): number {
  if (distancia) return n <= 50 ? 1 : Math.max(0, 1 - (n - 50) / 800);
  return Math.max(0, Math.min(1, 0.8 + (50 - n) * 0.008));
}

/** Parte del tiempo en que se cumple una condición de `cstat` (`Sim._cond`); null si no se sabe estimar. */
export function pesoCondicion(condicion: string, distancia: boolean): number | null {
  const partes = condicion.split(":");
  if (partes[0] === "one") return 0.25;
  if (partes[0] === "crowd") {
    const n = ent(partes[1]);
    if (!distancia) return PESO_MULTITUD_CUERPO[n] ?? 0.3;
    return PESO_MULTITUD[n] ?? PESO_MULTITUD_GRANDE;
  }
  if (partes[0] === "alone") return distancia ? PESO_SOLO : PESO_SOLO_CUERPO;
  if (partes[0] === "h" && partes.length === 3 && /^\d+$/.test(partes[2]!)) {
    const arriba = vidaPorEncima(Number(partes[2]), distancia);
    return ({ "hp>": arriba, "hp<": 1 - arriba, "mana>": 0.5, "mana<": 0.25 } as Record<string, number>)[partes[1]!] ?? null;
  }
  return null;
}

export interface Estimacion {
  exacto: number;
  estimado: number;
  // Fuentes con efectos que no se han podido estimar («mascota:x», «sigilo:y»…).
  sin_calcular: string[];
  // Fuentes cuya estimación depende de los supuestos de juego (duración de oleada, distancia, vida).
  supuestos: string[];
  detalle: Record<string, number>;
}

type Fuente = [string, Record<string, any>, number];

export class Estimador {
  private readonly estados: Record<string, any>;
  private readonly bonus: Record<string, any>;

  constructor(private readonly m: Motor) {
    this.estados = m.d.tabla("kit_data.STATUS");
    this.bonus = m.d.tabla("kit_data.BUFFS");
  }

  /** Lo mismo que `Motor.efectos`, con el origen de cada efecto. */
  fuentes(p: Personaje): Fuente[] {
    const salida: Fuente[] = [];
    const talentos = this.m.d.talentos;
    for (const [ident, rango] of Object.entries(p.talentos)) {
      if (rango > 0 && Object.hasOwn(talentos, ident)) salida.push([`talento:${ident}`, talentos[ident], rango]);
    }
    for (const n of this.m.nodosAscendencia(p)) salida.push([`ascendencia:${n}`, talentos[n], 1]);
    const vistos = new Set<string>();
    for (const objeto of Object.values(p.equipo)) {
      const efecto = this.m.efecto(objeto ?? {});
      if (efecto && !vistos.has(efecto[0])) {
        vistos.add(efecto[0]);
        const origen = objeto.sigilo ? `sigilo:${objeto.sigilo}` : efecto[0].replaceAll("k:", "kon:").replaceAll("u:", "unico:");
        salida.push([origen, efecto[1], 1]);
      }
    }
    const talismanes = this.m.d.tabla("bless_data.BLESSINGS");
    for (const t of [...new Set(p.talismanes)]) if (Object.hasOwn(talismanes, t)) salida.push([`talisman:${t}`, talismanes[t], 1]);
    for (const t of this.m.amuletosCubo(p)) salida.push([`cubo:${t}`, talismanes[t], 1]);
    const mascota = this.m.mascota(p);
    if (mascota) salida.push([`mascota:${p.mascota}`, mascota, 1]);
    return salida;
  }

  /** Peso de `cdmg` / `ccrit`: «contra enemigos que…». */
  private cumpleEnemigo(selector: string, aplicados: Set<string>, pesoLejano: number): number {
    const partes = selector.split(":");
    const [a, b, c] = partes;
    if (a === "e" && b === "st") return aplicados.has(c!) || (c === "chill" && aplicados.has("frozen")) ? PESO_ESTADO : 0;
    if (a === "e" && b === "kind") return [...aplicados].some((e) => this.estados[e]?.kind === c) ? PESO_ESTADO : 0;
    if (a === "e" && b === "ctl") return [...aplicados].some((e) => ["cc", "slow", "root"].includes(this.estados[e]?.kind)) ? PESO_ESTADO : 0;
    if (a === "e" && (b === "big" || b === "boss")) return PESO_JEFE;
    if (a === "e" && b === "far") return pesoLejano;
    if (a === "e" && b === "near") return Math.max(0, 1 - pesoLejano);
    // Parte del daño que se hace con el enemigo ya tocado (o aún entero).
    if (a === "e" && partes.length >= 3 && b === "hp<") return ent(c) / 100;
    if (a === "e" && partes.length >= 3 && b === "hp>") return (100 - ent(c)) / 100;
    return 0;
  }

  /** Corrige habilidades con golpes de varios elementos frente al tipo raíz de `Motor.calcular`. */
  private factorMultielemento(ident: string, ficha: Record<string, number>): number {
    const hab = this.m.d.habilidades[ident];
    if (!hab) return 1;
    const tipoRaiz = String(obtener(hab, "type", ""));
    const golpes: any[] = hab.hits || [];
    if (!tipoRaiz || !golpes.length) return 1;
    const tiposGolpe = golpes.filter((g) => obtener(g, "when", "") !== "nth").map((g) => String(g.type || tipoRaiz));
    if (!tiposGolpe.length || tiposGolpe.every((t) => t === tipoRaiz)) return 1;
    let pesoTotal = 0, ponderado = 0;
    for (const g of golpes) {
      if (obtener(g, "when", "") === "nth") continue;
      const pm = Math.max(1, ent(obtener(g, "pm", 0))) * Math.max(1, ent(obtener(g, "n", 1)));
      const t = String(g.type || tipoRaiz);
      pesoTotal += pm;
      ponderado += pm * (10000 + ent(obtener(ficha, `dmg_${t}_bp`, 0)));
    }
    if (pesoTotal <= 0) return 1;
    const multRaiz = Math.max(1, 10000 + ent(obtener(ficha, `dmg_${tipoRaiz}_bp`, 0)));
    return ponderado / pesoTotal / multRaiz;
  }

  /** `[engage_dm, poder_dm, distant_dm]` con `cast`/`reach` reales y `amod range`. */
  private alcances(p: Personaje): [number | null, number | null, number] {
    let distantDm = 60;
    try {
      distantDm = ent(this.m.d.constante("defs", "DISTANT_DM"));
    } catch (e) {
      if (!(e instanceof ErrorClave)) throw e;
    }
    const am = this.m.modificadoresHabilidad(p);
    let engage: number | null = null, poder: number | null = null;
    p.habilidades.forEach((casilla, idx) => {
      const hid = String(casilla.id || "");
      const hab = this.m.d.habilidades[hid];
      if (!hid || !hab) return;
      const rango = ent(am[hid]?.range ?? 0);
      if (idx === 0 || (engage === null && hab.kind === "basic")) {
        engage = fdiv(ent(obtener(hab, "cast", obtener(hab, "reach", 10))) * (10000 + rango), 10000);
      }
      if (poder === null && hab.kind === "strong") poder = fdiv(ent(obtener(hab, "reach", 10)) * (10000 + rango), 10000);
    });
    return [engage, poder, distantDm];
  }

  /** DPS real exacto (fórmula del juego) y con los efectos estimados encima. */
  estimar(p: Personaje, reales: string[], aplicados: Set<string>, oleadaMs = OLEADA_MS): Estimacion {
    const r = this.m.calcular(p, reales);
    const lineas = new Map<string, number>();
    let mas = 0;
    const porHabilidad: Record<string, number> = {};
    const sinCalcular: string[] = [], supuestos: string[] = [];
    const detalle: Record<string, number> = {};
    const habilidades = p.habilidades.filter((h) => h.id).map((h) => String(h.id));
    const distancia = this.m.clase(p.clase).ranged;
    const [engage, poder, distant] = this.alcances(p);
    const pesoLejano = pesoLejanoEfectivo(distancia, engage, poder, distant);

    for (const [origen, definicion, rango] of this.fuentes(p)) {
      const tokens = definicion.tok ?? {};
      const valor = (v: unknown) => valorToken(v, tokens, rango);
      const antes = mas;
      let supone = false;
      // Estados que el propio efecto pone a todos al empezar la oleada («cegados», «helados»…).
      const propios = new Set<string>(aplicados);
      for (const regla of definicion.rules ?? []) {
        if (regla.on === "wave") for (const a of regla.do ?? []) if (a[0] === "st_all") propios.add(a[1]);
      }
      const sumar = (stats: any[], peso: number) => {
        for (const stat of stats) {
          const clave = stat[0], v = valor(stat[1]);
          if (clave === "dmg_all_bp") mas += (v / 10000) * peso;
          else lineas.set(clave, (lineas.get(clave) ?? 0) + v * peso);
        }
      };

      for (const efecto of definicion.fx ?? []) {
        if (efecto[0] === "cdmg") {
          const sel = String(efecto[1]);
          mas += (valor(efecto[2]) / 10000) * this.cumpleEnemigo(sel, propios, pesoLejano);
          if (sel === "e:far" || sel === "e:near") supone = true;
        } else if (efecto[0] === "ccrit") {
          const sel = String(efecto[1]);
          const pesoC = this.cumpleEnemigo(sel, propios, pesoLejano);
          if (pesoC > 0) {
            lineas.set("crit_bp", (lineas.get("crit_bp") ?? 0) + valor(efecto[2]) * pesoC);
            if (sel === "e:far" || sel === "e:near") supone = true;
          }
        } else if (efecto[0] === "cstat") {
          const peso = pesoCondicion(String(efecto[1]), distancia);
          supone = supone || peso !== null;
          if (peso) sumar(efecto[2], peso);
        } else if (efecto[0] === "amod" && (efecto[2] === "zones" || efecto[2] === "zonedur")) {
          for (const ident of habilidades) {
            if (this.m.selecciona(String(efecto[1]), ident)) porHabilidad[ident] = (porHabilidad[ident] ?? 1) * (1 + valor(efecto[3]) / 10000);
          }
        }
      }

      let ofensivaSinEstimar = false;
      for (const regla of definicion.rules ?? []) {
        const acciones: any[] = regla.do ?? [];
        if (regla.on === "wave" && !regla.ch) {
          for (const accion of acciones) {
            if (accion[0] === "buff" && Object.hasOwn(this.bonus, accion[1])) {
              const bonus = this.bonus[accion[1]];
              const peso = Math.min(1, ent(obtener(bonus, "ms", 0)) / Math.max(1, oleadaMs));
              supone = true;
              sumar((bonus.mods ?? []).map((m: any[]) => [m[0], m[1]]), peso);
            } else if (accion[0] !== "st_all" && accion[0] !== "unbuff" && ACCIONES_OFENSIVAS.has(accion[0])) {
              ofensivaSinEstimar = true;
            }
          }
        } else if (acciones.some((a) => ACCIONES_OFENSIVAS.has(a[0]))) {
          ofensivaSinEstimar = true;
        }
      }
      if (ofensivaSinEstimar) sinCalcular.push(origen);
      if (supone) supuestos.push(origen);
      if (mas !== antes) detalle[origen] = redondearA(100 * (mas - antes), 2);
    }

    // Piedras de apoyo con campos extra (`zones`) o más duración (`zonedur`): la fórmula no los cuenta.
    const apoyos = this.m.d.tabla("skill_data.SUPPORTS");
    for (const casilla of p.habilidades) {
      const apoyo = apoyos[casilla.apoyo || ""];
      if (casilla.apoyo && apoyo && this.m.apoyoEncaja(casilla.apoyo, casilla.id || "")) {
        const nivel = ent(obtener(casilla, "nivel_apoyo", 1));
        for (const [clave, base, porNivel] of apoyo.mods ?? []) {
          if (clave === "zones" || clave === "zonedur") {
            const v = ent(base) + ent(porNivel) * (nivel - 1);
            porHabilidad[casilla.id] = (porHabilidad[casilla.id] ?? 1) * (1 + v / 10000);
          }
        }
      }
    }

    let r2 = r;
    if (lineas.size) {
      const q = personajeDesde(p);
      q.ajuste = [...q.ajuste, ...[...lineas].filter(([, v]) => redondear(v)).map(([c, v]) => [c, redondear(v)] as [string, number])];
      r2 = this.m.calcular(q, reales);
    }

    let totalBruto = 0, totalAjustado = 0;
    for (const h of r2.habilidades) {
      const contrib = h.dano * h.usos;
      totalBruto += contrib;
      totalAjustado += contrib * this.factorMultielemento(h.id, r2.ficha) * (porHabilidad[h.id] ?? 1);
    }
    const factorHabilidades = totalBruto > 0 ? totalAjustado / totalBruto : 1;

    // Pesos de `vs_distant_bp` y `boss_bp` frente a los fijos de la ficha (lejanos 40 o 10; jefes 15).
    const o2 = r2.ficha;
    const f = (k: string) => o2[k] ?? 0;
    const pesoLejanoFicha = ent(o2.peso_lejano ?? 40);
    let condMotor = f("vs_healthy_bp") * 30 + f("vs_injured_bp") * 30 + f("boss_bp") * 15 + f("vs_distant_bp") * pesoLejanoFicha;
    for (const [estado, clave] of ESTADOS_CONDICION) if (reales.includes(estado)) condMotor += f(clave) * 25;
    const condReal = condMotor + f("vs_distant_bp") * redondear(pesoLejano * 100 - pesoLejanoFicha) + f("boss_bp") * redondear(PESO_JEFE * 100 - 15);
    const factorCond = (1000000 + condReal) / Math.max(1, 1000000 + condMotor);

    return {
      exacto: r.dps,
      estimado: r2.dps * factorHabilidades * factorCond * (1 + mas),
      sin_calcular: sinCalcular,
      supuestos,
      detalle,
    };
  }
}
