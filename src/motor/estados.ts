// Estados que el personaje aplica de verdad (port de `Forja.estados_aplicados` y `Forja._estados_reales`).
//
// La ficha del juego cuenta los bonus contra todos los estados que la clase *puede* aplicar, aunque tus
// habilidades no los apliquen nunca: el DPS «real» solo cuenta los que salen de tu build.

import { obtener } from "./datos";
import type { Motor, Personaje } from "./motor";

export function estadosAplicados(m: Motor, p: Personaje): Set<string> {
  const estados = m.d.tabla("kit_data.STATUS");
  const reacciones = m.d.tabla("kit_data.REACTIONS");
  const fuentes: unknown[] = [];
  const tipos = new Set<string>();
  const habilidades: string[] = [];
  for (const casilla of p.habilidades) {
    const hid = String(casilla.id || "");
    const habilidad = m.d.habilidades[hid];
    if (hid && habilidad) {
      habilidades.push(hid);
      fuentes.push(habilidad);
      tipos.add(String(obtener(habilidad, "type", "")));
    }
  }
  for (const [definicion] of m.efectos(p)) {
    for (const regla of definicion.rules ?? []) {
      const sel = String(regla.sel || "");
      if (sel && !habilidades.some((hid) => m.selecciona(sel, hid))) continue;
      if (regla.do && regla.do.length) fuentes.push(regla.do);
    }
  }
  // Como en dungekon: un estado cuenta si su nombre aparece entre comillas en las habilidades o en las reglas.
  const texto = JSON.stringify(fuentes);
  const aplicados = new Set(Object.keys(estados).filter((e) => texto.includes(`"${e}"`)));
  for (const estado of [...aplicados]) {
    for (const [tipo, reaccion] of Object.entries<string>(estados[estado]?.react ?? {})) {
      if (tipos.has(tipo) && reacciones[reaccion]?.st) aplicados.add(reacciones[reaccion].st);
    }
  }
  return aplicados;
}

export function estadosReales(m: Motor, p: Personaje, aplicados = estadosAplicados(m, p)): string[] {
  const deClase: string[] = obtener(m.d.tabla("kit_data.CLASS_STATUS"), p.clase, []);
  return deClase.filter((e) => aplicados.has(e));
}
