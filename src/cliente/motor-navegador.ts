// El motor del parche activo en el navegador: `window.DK_MOTOR` para `planificador.js`.

import type { Fuentes } from "../motor/datos";
import type { Motor } from "../motor/motor";
import { calculo, crearMotor, opciones, type Peticion } from "../motor/planificador";

let motor: Motor | null = null;

const api = {
  async cargar(parche: string): Promise<void> {
    const r = await fetch(`/api/catalogo/${parche}/motor.json`);
    if (!r.ok) throw new Error(`No se pudieron cargar los datos del parche ${parche} (${r.status}).`);
    const { fuentes } = (await r.json()) as { fuentes: Fuentes };
    motor = crearMotor(fuentes);
  },
  calculo(datos: Record<string, unknown>) {
    if (!motor) throw new Error("El motor aún no está cargado.");
    return calculo(motor, datos);
  },
  opciones(peticion: Peticion) {
    if (!motor) throw new Error("El motor aún no está cargado.");
    return opciones(motor, peticion);
  },
};

declare global {
  interface Window {
    DK_MOTOR: typeof api;
  }
}

window.DK_MOTOR = api;
