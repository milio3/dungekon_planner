// Acceso a los datos del juego de un parche: las mismas fuentes que la tabla `registros` de dungekon.

export type Fuentes = Record<string, Record<string, any>>;

export class DatosJuego {
  constructor(private readonly fuentes: Fuentes) {}

  tabla(fuente: string): Record<string, any> {
    return this.fuentes[fuente] ?? {};
  }

  constante(script: string, nombre: string): any {
    const tabla = this.tabla(`core/${script}`);
    if (!Object.hasOwn(tabla, nombre)) throw new ErrorClave(`core/${script}.${nombre}`);
    return tabla[nombre];
  }

  get habilidades(): Record<string, any> {
    return this.tabla("skill_data.SKILLS");
  }

  get talentos(): Record<string, any> {
    return this.tabla("kit_data.TALENTS");
  }
}

/** Equivalente al `KeyError` de Python: un dato que el parche no trae. */
export class ErrorClave extends Error {}

/** `clave in dict` de Python: solo claves propias y nunca `null` ni `undefined`. */
export function tiene(tabla: Record<string, any> | undefined | null, clave: unknown): clave is string {
  return tabla != null && typeof clave === "string" && Object.hasOwn(tabla, clave);
}

/** `dict.get(clave, defecto)` de Python. Los datos del juego no tienen tipos: devuelve `any` salvo que se indique. */
export function obtener<T = any>(tabla: Record<string, any> | undefined | null, clave: string, defecto: unknown): T {
  return (tabla != null && Object.hasOwn(tabla, clave) ? tabla[clave] : defecto) as T;
}
