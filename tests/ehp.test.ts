// EHP con golpes calculados a mano a partir de las reglas de `Sim._hero_take` y `Sim.toughness`.

import { describe, expect, test } from "bun:test";
import fuentesJson from "./fixtures/fuentes.json";
import { calcularEhp, reduccionArmadura, trasSuelo } from "../src/motor/ehp";
import { crearMotor } from "../src/motor/planificador";

const motor = crearMotor((fuentesJson as any).fuentes);
const fichaBase = { max_hp: 10000, armor: 0, mres: 0, dr_bp: 0, dodge_bp: 0, bigdr_bp: 0 };
const tipo = (e: ReturnType<typeof calcularEhp>, t: string) => e.tipos.find((x) => x.tipo === t)!;

describe("reglas del juego", () => {
  test("la armadura rinde menos contra atacantes de más nivel", () => {
    // 5000 · 10000 / (5000 + 50 · 100) = 5000 (50 %).
    expect(reduccionArmadura(5000, 100)).toBe(5000);
    expect(reduccionArmadura(5000, 200)).toBe(3333);
    expect(reduccionArmadura(0, 100)).toBe(0);
  });

  test("suelo de daño: nunca menos del 7 % del golpe", () => {
    expect(trasSuelo(2000, 1500, 700)).toBe(2000);
    expect(trasSuelo(0, 1500, 700)).toBe(700);
    // 700 + 800 · 750 / 1500 = 1100.
    expect(trasSuelo(750, 1500, 700)).toBe(1100);
  });
});

describe("EHP", () => {
  test("sin defensas, el EHP es la vida", () => {
    const e = calcularEhp(motor, fichaBase, 70);
    for (const t of e.tipos) expect([t.tipo, t.ehp, t.ehp_grandes]).toEqual([t.tipo, 10000, 10000]);
    expect(e.medio).toBe(10000);
  });

  test("armadura, resistencia y reducción se multiplican", () => {
    // Físico a nivel 100 con 5000 de armadura (50 %), 20 % de resistencia y 10 % de DR:
    // 10000 · 0,5 · 0,8 · 0,9 = 3600 puntos básicos → EHP = 10000 · 10000 / 3600 = 27777.
    const e = calcularEhp(motor, { ...fichaBase, armor: 5000, res_physical_bp: 2000, dr_bp: 1000 }, 100);
    const fisico = tipo(e, "physical");
    expect(fisico.recibido_bp).toBe(3600);
    expect(fisico.ehp).toBe(27777);
    expect(fisico.suelo).toBe(false);
    // La armadura no protege del fuego.
    expect(tipo(e, "fire").ehp).toBe(11111);
  });

  test("las resistencias tienen tope del 70 % y la DR del 65 %", () => {
    // 10000 · 0,3 (tope de resistencia) · 0,35 (tope de DR) = 1050 → por debajo de la rodilla:
    // 700 + 800 · 1050 / 1500 = 1260 → EHP = 10000 · 10000 / 1260 = 79365.
    const e = calcularEhp(motor, { ...fichaBase, res_fire_bp: 9000, dr_bp: 9000 }, 70);
    const fuego = tipo(e, "fire");
    expect(fuego.resistencia_bp).toBe(7000);
    expect(fuego.reduccion_bp).toBe(6500);
    expect(fuego.recibido_bp).toBe(1260);
    expect(fuego.suelo).toBe(true);
    expect(fuego.ehp).toBe(79365);
  });

  test("la reducción contra grandes solo cuenta contra élites y jefes", () => {
    // 30 % contra grandes: 10000 · 0,7 = 7000 → EHP = 14285.
    const e = calcularEhp(motor, { ...fichaBase, bigdr_bp: 3000 }, 70);
    expect(tipo(e, "cold").ehp).toBe(10000);
    expect(tipo(e, "cold").ehp_grandes).toBe(14285);
  });

  test("la esquiva multiplica el EHP", () => {
    // 20 % de esquiva: 10000 · 10000 / 8000 = 12500.
    const e = calcularEhp(motor, { ...fichaBase, dodge_bp: 2000 }, 70);
    expect(tipo(e, "lightning").ehp).toBe(12500);
  });
});
