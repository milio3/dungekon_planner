# Dungekon · Planificador de builds

Planificador de equipo de **Dungekon Online** para desplegar en Vercel: el de [dungekon](../dungekon) sin optimizador,
generador, simulador ni sugerencias de Cénit o Cubo. Calcula en el navegador la ficha, el DPS de ficha, el DPS real
(solo los estados que aplicas), el DPS estimado con los efectos condicionales y la **vida efectiva (EHP)** por tipo de
golpe, y cuánto cambia cada opción de un hueco.

- **Astro** con el adaptador de Vercel; **Bun** para instalar, compilar, los scripts y los tests.
- **Neon Postgres** en producción (plan gratuito, integración del Marketplace de Vercel) y **PGlite** en local
  (`.datos/pglite`, sin cuenta ni servidor).
- Interfaz en castellano e inglés (selector ES/EN en la cabecera, cookie `dk_lang`).

## Puesta en marcha en local

```powershell
bun install
bun run catalogo:importar --builds   # exporta el parche de ../dungekon y copia las builds guardadas allí
bun run dev                          # http://localhost:8140
bun test                             # paridad con el motor de Python y EHP
```

Los enlaces de edición de las builds importadas quedan en `.datos/enlaces_edicion.txt` (no se versiona).

Si el proyecto está en OneDrive u otra carpeta sincronizada, pon la base local fuera de ella con `PGLITE_RUTA` en un
`.env` (por ejemplo `PGLITE_RUTA=C:/Users/<tú>/AppData/Local/dungekon_planner/pglite`): la sincronización y los permisos
de OneDrive pueden impedir que PGlite cree su fichero de bloqueo.

`catalogo:importar` necesita el entorno de dungekon (`uv`) porque genera el catálogo con sus mismas funciones. La base
local PGlite admite un solo proceso: para importar en local, para antes `bun run dev`.

## Base de datos

| Tabla | Contenido |
| :--- | :--- |
| `parches` | Cada versión del juego importada, la activa y su resumen de altas, bajas y cambios |
| `catalogo_fuentes` | Datos del motor: una fila por entrada de cada tabla del juego (KON, únicos, Sigilos, gemas, talentos, ascendencias, talismanes, mascotas, habilidades, apoyos, elixires, Cénit, Cubo, constantes…) |
| `catalogo_editor` | Catálogo del editor por clase, idioma y sección (nombres, descripciones, iconos y textos) |
| `builds` | Builds guardadas: nombre, autor, clase, nivel, datos y hash del token de edición |

Los datos del juego se guardan como `json` y no `jsonb`, porque `jsonb` reordena las claves y el motor depende del
orden del juego. Se conservan los 3 últimos parches.

Las builds son públicas por su enlace (`/b/<id>`). Al crearlas, el servidor devuelve un token que solo se guarda en
el navegador (`localStorage`); en la base queda su SHA-256. El enlace `/b/<id>#token=…` permite editarla desde otro
navegador. Sin token, la build se puede tocar para probar, pero no se guarda. Cada build lleva una firma de autor opcional (`autor`).

## Actualizar tras cada parche

1. En dungekon: `uv run dungekon actualizar`.
2. Aquí, con la base de producción: `bun --env-file=.env.neon run catalogo:importar` (ver «Despliegue en Vercel»). Crea el parche
   nuevo en una transacción, lo activa, muestra los cambios por fuente y copia a `public/iconos/` los iconos nuevos.
3. `bun run fixtures` y `bun test`: si la paridad falla, el parche cambió alguna fórmula y hay que revisar `src/motor/`.
4. Versiona los iconos nuevos y despliega (`git push`). Los datos ya están activos en cuanto termina el paso 2.

## Despliegue en Vercel

1. Importa el repositorio en Vercel (detecta Astro; instala y compila con Bun por `vercel.json`).
2. En *Storage* añade **Neon** (plan gratuito) y conéctalo al proyecto: crea la variable `DATABASE_URL`.
3. En local, trae la variable a un fichero aparte (para no apuntar `bun run dev` a producción) y úsalo en los scripts:
   `vercel env pull .env.neon`, `bun --env-file=.env.neon run db:migrar` y
   `bun --env-file=.env.neon run catalogo:importar --builds`.

Las funciones de Vercel se ejecutan con el runtime de Node que configura el adaptador de Astro; Bun se usa para la
instalación, la compilación, los scripts y los tests.

## Estructura

- `src/motor/`: port en TypeScript de `motor.py`, `estimacion.py` y los estados de `forja.py` de dungekon, más el EHP
  (`ehp.ts`, reglas de `Sim._hero_take` y `Sim.toughness`). Los productos de más de 2^53 usan `BigInt`.
- `src/cliente/`: el planificador en el navegador (`planificador.js` adaptado de dungekon) y la sesión de builds.
- `src/pages/api/`: parche activo, catálogo inmutable por parche (cacheado un año) y builds.
- `scripts/`: exportación desde dungekon, importación del parche, migraciones y fixtures.

## Builds de referencia para Endless 500

`scripts/endless_austero.py` busca, con el optimizador y el simulador de dungekon, la build más barata de una clase
que llega al piso 500 del Abismo. Sube el iLvl del equipo por escalones (2100 → 8000), prueba 3 semillas del
optimizador en cada uno y se queda con el primer escalón que limpia sin morir los 70 pisos del ciclo 431–500. No usa
contenido Ultimate (talismanes, mascotas y piedras), que empieza a caer en el piso 500. Equipo T1 +12, sigilos T5,
gemas T6, mascota 5★, Cénit 100 (50 regeneración, 25 vida por golpe, 25 daño crítico) y sin Cubo.

```powershell
cd ..\dungekon
.venv\Scripts\python.exe ..\dungekon_planner\scripts\endless_austero.py --clase mage --elemento fire --salida ..\dungekon_planner\.datos\endless_austero\mage.json
cd ..\dungekon_planner
bun --env-file=.env.neon scripts/subir_endless.ts --reemplazar .datos/endless_austero/*.json
```
