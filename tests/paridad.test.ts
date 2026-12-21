// Paridad con el motor de Python de dungekon: mismas builds, misma ficha y mismos DPS.
// Los fixtures se regeneran con `bun run fixtures` después de importar un parche.

import { describe, expect, test } from "bun:test";
import fuentesJson from "./fixtures/fuentes.json";
import paridad from "./fixtures/paridad.json";
import { estadosAplicados, estadosReales } from "../src/motor/estados";
import { Estimador, OLEADA_MS } from "../src/motor/estimacion";
import { personajeDesde } from "../src/motor/motor";
import { crearMotor, opciones } from "../src/motor/planificador";

const motor = crearMotor((fuentesJson as any).fuentes);
const cerca = (a: number, b: number, relativo = 1e-9) => Math.abs(a - b) <= relativo * Math.max(1, Math.abs(b));
// Python trabaja con enteros sin límite; cerca de 2^53 un double ya no es exacto (el DPS sale de `dps10 / 10`).
const igual = (a: number, b: number) => (Math.abs(b) > 2 ** 50 ? cerca(a, b, 1e-15) : a === b);

describe.each((paridad as any[]).map((f) => [f.nombre, f]))("%s", (_nombre, f: any) => {
  const p0 = personajeDesde(f.datos);
  const p = p0.ajuste.length ? p0 : motor.calibrar(p0);

  test("ajuste a la ficha del juego", () => {
    expect(p.ajuste).toEqual(f.ajuste);
  });

  test("ficha, DPS de ficha y DPS real", () => {
    const aplicados = estadosAplicados(motor, p);
    expect([...aplicados].sort()).toEqual(f.estados);
    const reales = estadosReales(motor, p, aplicados);
    expect(reales).toEqual(f.reales);
    expect(igual(motor.calcular(p).dps, f.dps_ficha)).toBe(true);
    const real = motor.calcular(p, reales);
    expect(igual(real.dps, f.dps_real)).toBe(true);
    for (const [clave, valor] of Object.entries<number>(f.ficha)) expect([clave, igual(real.ficha[clave]!, valor)]).toEqual([clave, true]);
    expect(real.habilidades).toEqual(f.habilidades);
  });

  test("DPS estimado", () => {
    const aplicados = estadosAplicados(motor, p);
    const e = new Estimador(motor).estimar(p, estadosReales(motor, p, aplicados), aplicados, OLEADA_MS);
    expect(igual(e.exacto, f.estimacion.exacto)).toBe(true);
    expect(cerca(e.estimado, f.estimacion.estimado)).toBe(true);
    expect(e.sin_calcular).toEqual(f.estimacion.sin_calcular);
    expect(e.supuestos).toEqual(f.estimacion.supuestos);
    expect(Object.keys(e.detalle)).toEqual(Object.keys(f.estimacion.detalle));
    for (const [k, v] of Object.entries<number>(f.estimacion.detalle)) expect(cerca(e.detalle[k]!, v, 1e-6)).toBe(true);
  });

  test("opciones de mascota y del primer talismán", () => {
    for (const [tipo, clave] of [["mascota", "mascota"], ["talisman", "talisman0"]] as const) {
      const obtenido = opciones(motor, { datos: f.datos, tipo, indice: 0 });
      const esperado = f.opciones[clave];
      expect(Object.keys(obtenido).sort()).toEqual(Object.keys(esperado).sort());
      for (const [id, d] of Object.entries<any>(esperado)) {
        const o = obtenido[id]!;
        expect([id, o.sin_calcular, o.supuesto]).toEqual([id, d.sin_calcular, d.supuesto]);
        expect([id, Math.abs(o.exacto - d.exacto) <= 0.011]).toEqual([id, true]);
        expect([id, Math.abs(o.total - d.total) <= 0.011]).toEqual([id, true]);
      }
    }
  });
});
