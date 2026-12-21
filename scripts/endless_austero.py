"""Build austera de una clase para el Abismo Endless 500, con el optimizador y el simulador de dungekon.

Sube el iLvl del equipo por escalones, del más barato al más caro. En cada escalón optimiza la build con varias
semillas (como `scripts/endless/escalada.py` de dungekon: optimiza para el piso 500, fija el Cénit de escalada y
reoptimiza) y la da por buena si limpia el ciclo entero anterior al 500 (pisos 431–500, las 70 etapas) sin morir:
cada piso con al menos una de las semillas de combate, porque el juego repite el piso al morir. Se queda con el
primer escalón que pasa y, dentro de él, con la build que más pisos limpia a la primera y más rápido.

Sin contenido Ultimate: talismanes, mascotas y piedras de apoyo Ultimate (`ult: true`) empiezan a caer en el
piso 500 (`endless_data.ULT_PET_FROM`), así que no se tienen para llegar a él. Se quitan de las tablas del juego
antes de optimizar; `--con-ultimate` los deja.

Se ejecuta con el Python de dungekon, desde la raíz de dungekon:
  .venv/Scripts/python.exe ../dungekon_planner/scripts/endless_austero.py --clase mage --elemento fire --salida res.json
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path.cwd() / "scripts" / "endless"))

from app.services import motor as _motor  # noqa: E402

TABLAS_ULTIMATE = ("bless_data.BLESSINGS", "minion_data.MINIONS", "skill_data.SUPPORTS")
_tabla_original = _motor.DatosJuego.tabla


def _tabla_sin_ultimate(self: _motor.DatosJuego, fuente: str) -> dict:
    """`DatosJuego.tabla` sin las entradas Ultimate de talismanes, mascotas y piedras de apoyo."""
    if fuente not in self._cache:
        tabla = _tabla_original(self, fuente)
        if fuente in TABLAS_ULTIMATE:
            self._cache[fuente] = {k: v for k, v in tabla.items() if not (isinstance(v, dict) and v.get("ult"))}
    return self._cache[fuente]


if "--con-ultimate" not in sys.argv:
    _motor.DatosJuego.tabla = _tabla_sin_ultimate  # antes de importar `comun`, que crea el motor

from comun import BD, CENIT_ESCALADA, SEMILLAS, con_cenit_escalada, franja, opciones, piso_limpio  # noqa: E402

from app.services.motor import Personaje  # noqa: E402
from app.services.optimizador import optimizar_build  # noqa: E402

ESCALONES = (2100, 2800, 3500, 4200, 5000, 5600, 6400, 7200, 8000)
PISO = 500
CICLO = range(PISO - 69, PISO + 1)


def ciclo_limpio(p: Personaje) -> tuple[bool, str]:
    """Cada piso del ciclo, limpio con al menos una semilla. Empieza por el 500 y el jefe del 490 para fallar pronto."""
    orden = [PISO, 490, *(n for n in CICLO if n not in (PISO, 490))]
    for piso in orden:
        fuente = ""
        for semilla in SEMILLAS:
            ok, _, fuente = piso_limpio(p, piso, semilla)
            if ok:
                break
        else:
            return False, f"{piso}:{fuente}"
    return True, ""


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--clase", required=True)
    ap.add_argument("--elemento", default=None)
    ap.add_argument("--semillas", default="2026,3000,4000", help="Semillas del optimizador, separadas por comas.")
    ap.add_argument("--escalones", default=",".join(map(str, ESCALONES)), help="iLvl a probar, de menor a mayor.")
    ap.add_argument("--tiempo", type=float, default=25.0, help="Segundos de cada optimización.")
    ap.add_argument("--salida", required=True)
    ap.add_argument("--con-ultimate", action="store_true", help="Deja elegir talismanes, mascotas y piedras Ultimate.")
    a = ap.parse_args()
    semillas = [int(s) for s in a.semillas.split(",")]
    t0 = time.monotonic()
    intentos, elegida = [], None
    for ilvl in (int(x) for x in a.escalones.split(",")):
        buenas = []
        for semilla in semillas:
            r1 = optimizar_build(BD, opciones(a.clase, a.elemento, PISO, semilla, a.tiempo, ilvl))
            d1 = con_cenit_escalada(r1.datos)
            r2 = optimizar_build(BD, opciones(a.clase, a.elemento, PISO, semilla + 1, a.tiempo, ilvl, d1))
            datos = con_cenit_escalada(r2.datos)
            ok, falla = ciclo_limpio(Personaje.desde_dict(datos))
            intento = {"ilvl": ilvl, "semilla": semilla, "ciclo_limpio": ok, "falla_en": falla}
            print(a.clase, a.elemento, intento, f"{time.monotonic() - t0:.0f} s", flush=True)
            intentos.append(intento)
            if ok:
                buenas.append({**intento, "franja": franja(Personaje.desde_dict(datos)), "datos": datos})
        if buenas:
            elegida = max(buenas, key=lambda b: (b["franja"]["limpios_pct"], -b["franja"]["t_medio"]))
            print(a.clase, a.elemento, "elegida", elegida["ilvl"], elegida["semilla"], elegida["franja"], flush=True)
            break
    salida = {"clase": a.clase, "elemento": a.elemento, "piso": PISO, "ultimate": a.con_ultimate, "cenit": CENIT_ESCALADA, "semillas": semillas,
              "segundos": round(time.monotonic() - t0), "intentos": intentos, "elegida": elegida}
    Path(a.salida).parent.mkdir(parents=True, exist_ok=True)
    Path(a.salida).write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    if elegida is None:
        raise SystemExit(f"{a.clase}: ningún escalón limpia el ciclo del {PISO}.")


if __name__ == "__main__":
    main()
