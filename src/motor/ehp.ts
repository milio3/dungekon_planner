// EHP (vida efectiva): cuánto daño bruto de un tipo aguanta el héroe antes de morir.
//
// Sigue las reglas del juego para un golpe enemigo (`Sim._enemy_hit` → `Sim._hero_take`) y su propia medida de
// aguante (`Sim.toughness`): armadura (golpes físicos) o resistencia mágica (el resto) según el nivel del
// atacante (`Defs.armor_reduction_bp`), resistencia del tipo con tope `CAP_RES_BP`, reducción de daño `dr_bp`
// con tope `CAP_DR_BP`, reducción contra élites y jefes `bigdr_bp` (solo contra grandes) y el suelo de daño
// (`Defs.dmg_after_floor_bp`: nunca se recibe menos del 7 % del golpe). La esquiva multiplica el resultado
// (`10000 / (10000 − dodge)`), como en `toughness`. No cuenta escudos, barreras, curación ni pociones.

import { obtener } from "./datos";
import { div, enteroTexto, md } from "./enteros";
import { TIPOS_DANO, type Motor } from "./motor";

export interface Mitigacion {
  tipo: string;
  // Lo que reduce cada capa, en puntos básicos del golpe.
  defensa_bp: number;
  resistencia_bp: number;
  reduccion_bp: number;
  grandes_bp: number;
  // Parte del golpe que llega tras las capas y el suelo de daño, en puntos básicos.
  recibido_bp: number;
  recibido_grandes_bp: number;
  suelo: boolean;
  ehp: number;
  ehp_grandes: number;
}

export interface Ehp {
  nivel_enemigo: number;
  vida: number;
  esquiva_bp: number;
  // Media de los seis tipos de golpe, como resumen.
  medio: number;
  medio_grandes: number;
  tipos: Mitigacion[];
}

function constante(m: Motor, nombre: string, defecto: number): number {
  try {
    return enteroTexto(m.d.constante("defs", nombre));
  } catch {
    return defecto;
  }
}

/** `Defs.armor_reduction_bp`: la armadura rinde menos contra atacantes de más nivel. */
export function reduccionArmadura(armadura: number, nivelAtacante: number): number {
  if (armadura <= 0) return 0;
  return md(armadura, 10000, armadura + 50 * Math.max(1, nivelAtacante));
}

/** `Defs.dmg_after_floor_bp`: por debajo de la rodilla, el daño recibido baja cada vez menos. */
export function trasSuelo(restoBp: number, rodilla: number, suelo: number): number {
  if (restoBp >= rodilla) return restoBp;
  return suelo + md(rodilla - suelo, Math.max(0, restoBp), rodilla);
}

export function calcularEhp(m: Motor, ficha: Record<string, number>, nivelEnemigo: number): Ehp {
  const topeRes = constante(m, "CAP_RES_BP", 7000);
  const topeDr = constante(m, "CAP_DR_BP", 6500);
  const topeEsquiva = constante(m, "CAP_DODGE_BP", 4500);
  const rodilla = constante(m, "DMG_KNEE_BP", 1500);
  const suelo = constante(m, "DMG_FLOOR_BP", 700);
  const vida = Math.max(1, ficha.max_hp ?? 1);
  const esquiva = Math.max(0, Math.min(ficha.dodge_bp ?? 0, topeEsquiva));
  const reduccion = Math.max(-10000, Math.min(ficha.dr_bp ?? 0, topeDr));
  const grandes = Math.max(0, ficha.bigdr_bp ?? 0);
  const ra = reduccionArmadura(ficha.armor ?? 0, nivelEnemigo);
  const rm = reduccionArmadura(ficha.mres ?? 0, nivelEnemigo);
  const conEsquiva = (ehp: number) => md(ehp, 10000, 10000 - esquiva);

  const tipos = TIPOS_DANO.map((tipo): Mitigacion => {
    const defensa = tipo === "physical" ? ra : rm;
    const resistencia = Math.max(0, Math.min(obtener(ficha, `res_${tipo}_bp`, 0), topeRes));
    // `_hero_take`: resto = pre_bp · (1 − defensa) · (1 − resistencia) · (1 − DR), con pre_bp = 10000 − bigdr contra grandes.
    const resto = (pre: number) => div(div(div(pre * (10000 - defensa), 10000) * (10000 - resistencia), 10000) * (10000 - reduccion), 10000);
    const recibido = trasSuelo(resto(10000), rodilla, suelo);
    const recibidoGrandes = trasSuelo(resto(10000 - grandes), rodilla, suelo);
    return {
      tipo, defensa_bp: defensa, resistencia_bp: resistencia, reduccion_bp: reduccion, grandes_bp: grandes,
      recibido_bp: recibido, recibido_grandes_bp: recibidoGrandes, suelo: resto(10000) < rodilla,
      ehp: conEsquiva(md(vida, 10000, Math.max(100, recibido))),
      ehp_grandes: conEsquiva(md(vida, 10000, Math.max(100, recibidoGrandes))),
    };
  });
  const media = (k: "ehp" | "ehp_grandes") => Math.round(tipos.reduce((s, t) => s + t[k], 0) / tipos.length);
  return { nivel_enemigo: nivelEnemigo, vida, esquiva_bp: esquiva, medio: media("ehp"), medio_grandes: media("ehp_grandes"), tipos };
}
