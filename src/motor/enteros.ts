// Aritmética entera de GDScript (int64) y de Python con números de JavaScript.
// Los productos intermedios del motor (DPS × bonus en millonésimas) pasan de 2^53, así que `md` y `div`
// usan BigInt cuando el resultado exacto no cabe en un double.

const SEGURO = Number.MAX_SAFE_INTEGER;

function cocienteTruncado(a: bigint, b: bigint): bigint {
  return a / b; // BigInt ya trunca hacia cero, como GDScript.
}

/** División entera de GDScript: trunca hacia cero (la de Python redondea hacia abajo). */
export function div(a: number, b: number): number {
  if (b === 0) throw new RangeError("división entre cero");
  if (Math.abs(a) <= SEGURO && Math.abs(b) <= SEGURO) {
    const q = Math.trunc(a / b);
    // El cociente en coma flotante puede pasarse en una unidad: se corrige con el resto exacto.
    if (Math.abs(q) < 2 ** 51) {
      const r = a - q * b;
      if (r !== 0 && Math.sign(r) !== Math.sign(a)) return q - Math.sign(a) * Math.sign(b);
      if (Math.abs(r) >= Math.abs(b)) return q + Math.sign(a) * Math.sign(b);
      return q;
    }
  }
  return Number(cocienteTruncado(BigInt(Math.trunc(a)), BigInt(Math.trunc(b))));
}

/** `div(a * b, c)` exacto aunque `a * b` no quepa en un double. */
export function md(a: number, b: number, c: number): number {
  const producto = a * b;
  if (Math.abs(producto) <= SEGURO) return div(producto, c);
  return Number(cocienteTruncado(BigInt(Math.trunc(a)) * BigInt(Math.trunc(b)), BigInt(Math.trunc(c))));
}

/** División entera de Python (`//`): redondea hacia menos infinito. */
export function fdiv(a: number, b: number): number {
  const q = div(a, b);
  return q * b !== a && Math.sign(a) !== Math.sign(b) ? q - 1 : q;
}

/** `round()` de Python: a la par en los empates. */
export function redondear(x: number): number {
  if (Math.abs(x % 1) === 0.5) return 2 * Math.round(x / 2);
  return Math.round(x);
}

/** `round(x, n)` de Python, suficiente para porcentajes con dos decimales. */
export function redondearA(x: number, decimales: number): number {
  const f = 10 ** decimales;
  return redondear(x * f) / f;
}

/** `int()` de Python sobre un valor de los datos: trunca los números y lee los textos enteros. */
export function ent(valor: unknown): number {
  if (typeof valor === "number") {
    if (!Number.isFinite(valor)) throw new TypeError(`no es un entero: ${valor}`);
    return Math.trunc(valor);
  }
  if (typeof valor === "boolean") return valor ? 1 : 0;
  if (typeof valor === "string" && /^\s*[+-]?\d+(_\d+)*\s*$/.test(valor)) return Number(valor.replaceAll("_", "").trim());
  throw new TypeError(`no es un entero: ${String(valor)}`);
}

/** `_entero` del motor: el primer número de un texto como «60 # comentario». */
export function enteroTexto(valor: unknown): number {
  if (typeof valor === "number" || typeof valor === "boolean") return ent(valor);
  const primero = String(valor).trim().split(/\s+/)[0] ?? "";
  return ent(primero);
}
