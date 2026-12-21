"""Exporta de dungekon lo que necesita el planificador: datos del motor, catálogo del editor, builds y fixtures.

Se ejecuta con el entorno de dungekon (lo lanza `bun run catalogo:importar`):

    uv run --no-sync --project ../dungekon python scripts/exportar_dungekon.py --dungekon ../dungekon --salida .datos/exportacion

El catálogo del editor (nombres, descripciones, iconos y traducciones) se genera con las mismas funciones que usa
dungekon, para que cada parche se traslade sin mantener dos veces la lógica de textos del juego.
"""

from __future__ import annotations

import argparse
import copy
import json
import os
import re
import sqlite3
import sys
from pathlib import Path
from typing import Any

# Fuentes de `registros` que lee el motor: equipo, talentos, sigilos, talismanes, mascotas, habilidades, Cubo y Cénit.
PREFIJOS_FUENTES = (
    "bless_data.", "cube_data.", "defs.", "divine_data.", "forge_data.", "gem_data.", "kit_data.", "kon_data.",
    "minion_data.", "sigil_data.", "skill_data.", "uber_data.", "wiki_data.UNIQUES",
)
IDIOMAS = ("es", "en")


def _fuente_exportable(fuente: str) -> bool:
    if fuente.startswith("core/"):
        return not fuente.endswith(".gd")
    return fuente.startswith(PREFIJOS_FUENTES)


def _fuentes(ruta_bd: Path) -> dict[str, dict[str, Any]]:
    salida: dict[str, dict[str, Any]] = {}
    with sqlite3.connect(ruta_bd) as c:
        for fuente, clave, datos in c.execute("SELECT fuente, clave, datos FROM registros ORDER BY fuente, clave"):
            if not _fuente_exportable(fuente):
                continue
            try:
                valor = json.loads(datos)
            except json.JSONDecodeError:
                valor = datos
            salida.setdefault(fuente, {})[clave] = valor
    return salida


def _parche(ruta_bd: Path) -> dict[str, Any]:
    with sqlite3.connect(ruta_bd) as c:
        fila = c.execute("SELECT build, huella_pck, fecha FROM versiones ORDER BY id DESC LIMIT 1").fetchone()
    return {"build": fila[0], "huella": fila[1], "fecha": fila[2]}


def _iconos(valor: Any, salida: set[str]) -> None:
    if isinstance(valor, str):
        if re.fullmatch(r"[\w./-]+\.png", valor) and not valor.startswith("/"):
            salida.add(valor)
    elif isinstance(valor, dict):
        for v in valor.values():
            _iconos(v, salida)
    elif isinstance(valor, list):
        for v in valor:
            _iconos(v, salida)


def _editor(ruta_bd: Path, ruta_iconos: Path) -> tuple[dict[str, Any], set[str]]:
    from app.api.planificador import _arte
    from app.core.i18n import etiquetas_catalogo
    from app.services import personajes
    from app.services.catalogo import CLASES as NOMBRES_CLASE
    from app.services.motor import CLASES, motor_para
    from app.services.objetos import datos_objetos

    motor = motor_para(ruta_bd)
    editor: dict[str, Any] = {}
    iconos: set[str] = set()
    for clase in CLASES:
        arte = _arte(ruta_iconos, motor, clase)
        # En el planificador los retratos están en /img/retratos/ (en dungekon, en /static/img/retratos/).
        arte["retrato"] = re.sub(r"^/static/img/retratos/([\w-]+\.jpg).*$", r"/img/retratos/\1", arte["retrato"])
        _iconos(arte, iconos)
        for lang in IDIOMAS:
            datos = {**personajes.catalogo(ruta_bd, clase, lang), "objetos": datos_objetos(motor, clase, lang)}
            _iconos(datos, iconos)
            et = etiquetas_catalogo(lang)
            editor.setdefault(clase, {})[lang] = {**datos, "arte": arte, "clases": et["clases"], "elementos": et["elementos"]}
    for clase in CLASES:
        iconos.add(f"chars/{clase}_retrato.png")
    for clave in NOMBRES_CLASE:
        iconos.add(f"chars/{clave}_retrato.png")
    return editor, {i for i in iconos if (ruta_iconos / i).is_file()}


def _builds(ruta_bd: Path) -> list[dict[str, Any]]:
    with sqlite3.connect(ruta_bd) as c:
        filas = c.execute("SELECT nombre, datos, actualizado FROM personajes ORDER BY id").fetchall()
    return [{"nombre": n, "datos": json.loads(d), "actualizado": a} for n, d, a in filas]


def _fixtures(ruta_bd: Path, builds: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Resultados del motor de Python para comprobar la paridad del port en TypeScript."""
    from app.services.estimacion import OLEADA_MS, Estimador
    from app.services.forja import Forja
    from app.services.motor import Personaje, motor_para

    motor = motor_para(ruta_bd)
    salida = []
    for build in builds:
        p0 = Personaje.desde_dict(build["datos"])
        p = p0 if p0.ajuste else motor.calibrar(p0)
        forja = Forja(motor, p.clase)
        reales = forja._estados_reales(p)
        aplicados = forja.estados_aplicados(p)
        ficha = motor.calcular(p)
        real = motor.calcular(p, estados=reales)
        e = Estimador(motor).estimar(p, reales, aplicados, OLEADA_MS)
        salida.append({
            "nombre": build["nombre"], "datos": build["datos"], "ajuste": p.ajuste,
            "dps_ficha": ficha.dps, "dps_real": real.dps, "ficha": real.ficha, "habilidades": real.habilidades,
            "estados": sorted(aplicados), "reales": reales,
            "estimacion": {"exacto": e.exacto, "estimado": e.estimado, "sin_calcular": e.sin_calcular,
                           "supuestos": e.supuestos, "detalle": e.detalle},
            "opciones": _opciones(motor, p),
        })
    return salida


def _opciones(motor: Any, p: Any) -> dict[str, Any]:
    """Lo mismo que `POST /api/planificador/opciones` para la mascota y el primer talismán."""
    from app.services.estimacion import OLEADA_MS, Estimador
    from app.services.forja import Forja

    forja, estimador = Forja(motor, p.clase), Estimador(motor)

    def estimar(q: Any) -> Any:
        return estimador.estimar(q, forja._estados_reales(q), forja.estados_aplicados(q), OLEADA_MS)

    def delta(candidatos: list[tuple[str, Any]], vacio: Any) -> dict[str, Any]:
        base = estimar(vacio)
        eb, tb = base.exacto or 1, base.estimado or 1
        res = {}
        for ident, q in candidatos[:400]:
            e = estimar(q)
            res[ident] = {"exacto": round(100 * (e.exacto - eb) / eb, 2), "total": round(100 * (e.estimado - tb) / tb, 2),
                          "sin_calcular": bool(set(e.sin_calcular) - set(base.sin_calcular)),
                          "supuesto": bool(set(e.supuestos) - set(base.supuestos))}
        return res

    def con(**cambios: Any) -> Any:
        q = copy.deepcopy(p)
        for k, v in cambios.items():
            setattr(q, k, v)
        return q

    mascotas = [(i, con(mascota=i)) for i in motor.d.tabla("minion_data.MINIONS")]
    talismanes = []
    for ident, t in motor.d.tabla("bless_data.BLESSINGS").items():
        if t.get("cls") in ("", p.clase):
            lista = [x for x in p.talismanes if x != ident]
            if lista:
                lista[0] = ident
            else:
                lista.append(ident)
            talismanes.append((ident, con(talismanes=lista)))
    return {
        "mascota": delta(mascotas, con(mascota="")),
        "talisman0": delta(talismanes, con(talismanes=[t for j, t in enumerate(p.talismanes) if j != 0])),
    }


def _fuentes_usadas(ruta_bd: Path, builds: list[dict[str, Any]]) -> set[str]:
    """Fuentes que lee el motor al calcular: sirve para avisar si falta alguna en `PREFIJOS_FUENTES`."""
    from app.services import motor as modulo_motor

    leidas: set[str] = set()
    original = modulo_motor.DatosJuego.tabla

    def tabla(self: Any, fuente: str) -> Any:
        leidas.add(fuente)
        return original(self, fuente)

    modulo_motor.DatosJuego.tabla = tabla  # type: ignore[method-assign]
    try:
        _fixtures(ruta_bd, builds[:3])
    finally:
        modulo_motor.DatosJuego.tabla = original  # type: ignore[method-assign]
    return leidas


def main() -> None:
    args = argparse.ArgumentParser()
    args.add_argument("--dungekon", required=True, type=Path)
    args.add_argument("--salida", required=True, type=Path)
    args.add_argument("--fixtures", action="store_true")
    opciones = args.parse_args()

    raiz = opciones.dungekon.resolve()
    salida = opciones.salida.resolve()
    salida.mkdir(parents=True, exist_ok=True)
    os.chdir(raiz)
    sys.path.insert(0, str(raiz))
    ruta_bd, ruta_iconos = raiz / "data" / "dungekon.db", raiz / "data" / "iconos"

    builds = _builds(ruta_bd)
    if opciones.fixtures:
        (salida / "fixtures.json").write_text(json.dumps(_fixtures(ruta_bd, builds), ensure_ascii=False), encoding="utf-8")
        print(f"fixtures: {len(builds)} builds")
        return

    fuentes = _fuentes(ruta_bd)
    faltan = sorted(f for f in _fuentes_usadas(ruta_bd, builds) if f not in fuentes)
    if faltan:
        print("AVISO: el motor lee fuentes que no se exportan: " + ", ".join(faltan), file=sys.stderr)
    editor, iconos = _editor(ruta_bd, ruta_iconos)
    exportacion = {"parche": _parche(ruta_bd), "fuentes": fuentes, "editor": editor, "builds": builds,
                   "iconos": sorted(iconos)}
    (salida / "exportacion.json").write_text(json.dumps(exportacion, ensure_ascii=False), encoding="utf-8")
    print(f"parche {exportacion['parche']['build']}: {len(fuentes)} fuentes, {len(iconos)} iconos, {len(builds)} builds")


if __name__ == "__main__":
    main()
