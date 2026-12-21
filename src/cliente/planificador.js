// Planificador: toda la build a la vista. Las opciones se ordenan por lo que suben el DPS real
// (los objetos se editan en el sitio de los talentos); cada cambio recalcula la ficha en el navegador con
// el motor del parche activo y, si tienes el enlace de edición, se guarda solo.
import { borrarToken, crearBuild, guardarToken, tokenDe } from "./sesion";

(() => {
  const raiz = document.getElementById("pl");
  if (!raiz) return;
  const motor = window.DK_MOTOR;
  const idBuild = raiz.dataset.id, parche = raiz.dataset.parche;
  const token = tokenDe(idBuild);
  const $ = (id) => document.getElementById(id);
  const _tr = (es, en) => (window.dkT ? window.dkT(es, en) : es);
  const _loc = () => window.DK_LOCALE || "es-ES";
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const num = (v, dec = 0) => Number(v).toLocaleString(_loc(), { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const numCorto = (v) => {
    const n = Number(v) || 0, abs = Math.abs(n);
    if (abs < 1e6) return num(n);
    for (const [base, suf] of [[1e15, "Qa"], [1e12, "T"], [1e9, "B"], [1e6, "M"]]) {
      if (abs >= base) {
        const val = n / base;
        return `${num(val, Math.abs(val) >= 100 ? 1 : 2)} ${suf}`;
      }
    }
    return num(n);
  };
  const img = (ruta, alt = "") => (ruta ? `<img src="/iconos/${esc(ruta)}" alt="${esc(alt)}" loading="lazy">` : "");

  // Mismo orden que el personaje del juego.
  const RANURAS_IZQ = [["helm", _tr("Yelmo")], ["shoulders", _tr("Hombros")], ["chest", _tr("Pecho")], ["gloves", _tr("Guantes")], ["pants", _tr("Pantalones")], ["boots", _tr("Botas")]];
  const RANURAS_DER = [["necklace", _tr("Collar")], ["ring", _tr("Anillo")], ["ring2", _tr("Anillo")], ["belt", _tr("Cinturón")], ["weapon", _tr("Arma")]];
  const NOMBRE_RANURA = Object.fromEntries([...RANURAS_IZQ, ...RANURAS_DER]);
  const TIPOS_CASILLA = ["basic", "strong", "special", "special"];
  const NOMBRE_TIPO = { basic: _tr("Golpe"), strong: _tr("Poder"), special: _tr("Arte") };
  const NIVELES_ASC = [20, 30, 40, 55, 70];
  const NIVELES_TALISMAN = [10, 40, 55, 70];
  const ESTADOS = { burn: _tr("en llamas"), chill: _tr("helado"), frozen: _tr("congelado"), vulnerable: _tr("vulnerable"), shock: _tr("electrocutado"), dazed: _tr("mareado"), sunder: _tr("quebrantado"), stagger: _tr("tambaleante"),
    static: _tr("cargado"), stun: _tr("aturdido"), bleed: _tr("sangrando"), poison: _tr("envenenado"), slow: _tr("ralentizado") };

  let p = JSON.parse($("datos-personaje").textContent);
  const arte = JSON.parse($("datos-arte").textContent);
  const clasesNombre = JSON.parse($("datos-clases")?.textContent || "{}");
  let cat = null, ultimo = null;
  // Supuesto de juego de las estimaciones (*), según la clase: el mismo texto en las opciones y en la ficha.
  const SUPUESTOS = {
    distancia: _tr("Supone que juegas a distancia: oleadas de menos de 5 s, los enemigos casi no llegan a tu lado y casi no te golpean", "Assumes ranged play: waves under 5 s, enemies rarely reach you and barely hit you"),
    cuerpo: _tr("Supone que peleas cuerpo a cuerpo: casi siempre con enemigos a menos de 4 m (a menudo tres o más) y un 80 % del tiempo por encima de la mitad de la vida", "Assumes melee combat: enemies almost always within 4 m (often 3+) and 80% of the time above half Life"),
  };
  const supuesto = () => SUPUESTOS[ultimo && ultimo.distancia === false ? "cuerpo" : "distancia"];
  const ATRIBUTO = { int: _tr("Inteligencia"), str: _tr("Fuerza"), dex: _tr("Destreza") };
  p.talismanes ||= []; p.equipo ||= {}; p.talentos ||= {}; p.nodos_ascendencia ||= []; p.clase ||= "mage";
  p.cenit_nivel = Math.max(0, parseInt(p.cenit_nivel, 10) || 0);
  p.cenit ||= {};
  p.cubo = Array.isArray(p.cubo) ? p.cubo : [];
  let cuboSel = Math.max(1, p.cubo.length || 1);

  // ---------- recalcular y guardar ----------
  let tCalculo = 0, tGuardado = 0;
  const estado = (t) => { $("pl-estado").textContent = t; };
  const cambiar = () => { clearTimeout(tCalculo); clearTimeout(tGuardado); tCalculo = setTimeout(calcular, 120); tGuardado = setTimeout(guardar, 700); };
  function calcular() {
    try {
      ultimo = motor.calculo(p);
    } catch (error) {
      console.error(error);
      estado(_tr("No se pudo calcular: revisa los valores de los objetos.", "Could not calculate: check the item values."));
      return;
    }
    p.ajuste = ultimo.ajuste;
    pintarFicha(); pintarTalismanes(); pintarAuras(); pintarConsumibles();
  }
  const horaAhora = () => new Date().toLocaleTimeString(_loc(), { hour: "2-digit", minute: "2-digit" });
  async function guardar(cambios = { datos: p }) {
    if (!token) { estado(_tr("Solo lectura: tus cambios no se guardan. Duplica la build para tener tu copia.", "Read only: your changes are not saved. Duplicate the build to keep your own copy.")); return; }
    const r = await fetch(`/api/builds/${idBuild}`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(cambios) });
    estado(r.ok ? `${_tr("Guardado a las", "Saved at")} ${horaAhora()}` : r.status === 403 ? _tr("Este enlace no permite editar la build.", "This link cannot edit the build.") : _tr("No se pudo guardar.", "Could not save."));
  }

  // ---------- ventana genérica ----------
  const dialogo = $("pl-dialogo");
  let alCerrar = null;
  function abrirDialogo(titulo, pintar, cerrar = null, ancho = false) {
    $("pl-dialogo-titulo").textContent = titulo;
    alCerrar = cerrar;
    dialogo.classList.toggle("pl-dialogo-ancho", Boolean(ancho));
    // Cuerpo nuevo en cada apertura: así no se acumulan los manejadores de la ventana anterior.
    const viejo = $("pl-dialogo-cuerpo"), cuerpo = viejo.cloneNode(false);
    viejo.replaceWith(cuerpo);
    pintar(cuerpo);
    if (!dialogo.open) dialogo.showModal();
    $("pl-dialogo-cuerpo").querySelector("input, select, button")?.focus();
  }
  dialogo.addEventListener("close", () => { const f = alCerrar; alCerrar = null; f?.(); });
  // Intro en un campo no cierra la ventana (el formulario solo se envía con el botón de cerrar).
  dialogo.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("input, select")) e.preventDefault(); });

  // Selector con buscador, paginado y el DPS de cada opción (de mejor a peor).
  function selector(caja, { opciones, actual, peticion, alElegir, quitar, porPagina = 10 }) {
    let filtro = "", pagina = 0, deltas = null;
    caja.innerHTML = `<div class="pl-sel-cab">
        <label class="pl-buscar">${_tr("Buscar", "Search")} <input type="search" autocomplete="off"></label>
        ${quitar ? `<button type="button" class="secundario" data-quitar>${_tr("Quitar", "Remove")}</button>` : ""}
      </div><p class="pl-nota" data-aviso>${peticion ? _tr("Calculando cuánto sube tu DPS cada opción…", "Calculating how much each option raises your DPS…") : ""}</p><ul class="pl-opciones" role="list"></ul><nav class="paginador" aria-label="${_tr("Páginas", "Pages")}"></nav>`;
    const lista = caja.querySelector(".pl-opciones"), nav = caja.querySelector(".paginador");
    const dibujar = () => {
      const q = filtro.toLowerCase();
      let filas = opciones.filter((o) => !q || `${o.nombre} ${o.desc || ""}`.toLowerCase().includes(q));
      if (deltas) filas = [...filas].sort((a, b) => (deltas[b.id]?.total ?? -1e9) - (deltas[a.id]?.total ?? -1e9));
      const total = Math.max(1, Math.ceil(filas.length / porPagina));
      pagina = Math.min(pagina, total - 1);
      lista.innerHTML = filas.slice(pagina * porPagina, (pagina + 1) * porPagina).map((o) => {
        const d = deltas?.[o.id];
        return `<li><button type="button" class="pl-opcion${o.id === actual ? " elegida" : ""}" data-id="${esc(o.id)}" style="--rar:var(--rar-${o.rareza ?? 2})"${o.id === actual ? ' aria-current="true"' : ""}>
          <span class="pl-icono">${img(o.icono)}</span>
          <span class="pl-opcion-texto"><b>${esc(o.nombre)}</b>${o.etiqueta ? ` <small class="pl-etiqueta">${esc(o.etiqueta)}</small>` : ""}<small>${esc(o.desc || "")}</small></span>
          ${d === undefined ? "" : delta(d)}
        </button></li>`;
      }).join("") || `<li class="pl-nota">${_tr("Nada coincide con", "Nothing matches")} «${esc(filtro)}».</li>`;
      nav.innerHTML = total > 1 ? `<button type="button" data-p="-1"${pagina === 0 ? " disabled" : ""}>${_tr("Anterior", "Previous")}</button><span>${_tr(`Página ${pagina + 1} de ${total}`, `Page ${pagina + 1} of ${total}`)}</span><button type="button" data-p="1"${pagina === total - 1 ? " disabled" : ""}>${_tr("Siguiente", "Next")}</button>` : "";
    };
    caja.querySelector("input[type=search]").addEventListener("input", (e) => { filtro = e.target.value; pagina = 0; dibujar(); });
    caja.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.p) { pagina += Number(b.dataset.p); dibujar(); lista.querySelector("button")?.focus(); }
      else if (b.dataset.id !== undefined) alElegir(b.dataset.id);
      else if (b.dataset.quitar !== undefined) quitar();
    });
    dibujar();
    if (peticion) {
      // Se calcula después de pintar la lista, para que la ventana se abra al momento.
      new Promise((resolver) => setTimeout(resolver, 30))
        .then(() => { try { return motor.opciones({ datos: p, ...peticion }); } catch (error) { console.error(error); return null; } })
        .then((d) => {
          const aviso = caja.querySelector("[data-aviso]");
          if (!d) { aviso.textContent = _tr("No se pudo calcular el DPS de las opciones.", "Could not calculate the DPS of the options."); return; }
          deltas = d; pagina = 0;
          aviso.textContent = _tr(`Ordenadas por lo que sube tu DPS frente a dejar el hueco vacío. ≈ incluye efectos estimados; * depende de cómo juegas (${ultimo && ultimo.distancia === false ? "cuerpo a cuerpo, rodeado" : "a distancia, oleadas rápidas"}); ? trae efectos por probabilidad que no se pueden calcular.`, `Sorted by how much they raise your DPS versus leaving the slot empty. ≈ includes estimated effects; * depends on how you play (${ultimo && ultimo.distancia === false ? "melee, surrounded" : "ranged, fast waves"}); ? has chance-based effects that cannot be calculated.`);
          dibujar();
        });
    }
  }

  // ---------- equipo ----------
  // Cada objeto guarda su base (daño y velocidad o armadura), prefijos y sufijos con su tier, Sigilo,
  // engastes y nivel de objeto; `lineas` (lo que suma el motor) se recompone a partir de ellos.
  const O = () => cat.objetos;
  const objeto = (r) => (p.equipo[r] ||= { lineas: [] });
  const base = (r) => r.replace(/2$/, "");
  const kon = (id) => cat.kon.find((k) => k.id === id);
  const sigilo = (id) => cat.sigilos.find((s) => s.id === id);
  const gema = (id) => O().gemas.find((g) => g.id === id);
  const tipoGema = (r) => (base(r) === "weapon" ? "weapon" : ["ring", "necklace"].includes(base(r)) ? "acc" : "armor");
  const COLOR_GEMA = { ruby: "#ff5a5a", sapphire: "#5b9bff", emerald: "#4fd17a", topaz: "#ffd34a", diamond: "#e8f0ff", amethyst: "#c08cff" };
  const TIERS = ["T0", "T1", "T2", "T3", "T4", "T5"];
  const fijasDe = (r) => O()?.ranuras?.[base(r)]?.fijas || [];
  function vacio(r, o) {
    if (!o) return true;
    if (o.kon || o.sigilo) return false;
    const fijas = fijasDe(r);
    const valorBase = (k) => Number(o.base?.[k]) || Number((o.lineas || []).find(([c]) => c === k)?.[1]) || 0;
    const tieneIlvl = Number(o.nivel_objeto) > 0;
    const tieneFijas = fijas.every((k) => valorBase(k) > 0);
    if (tieneIlvl && tieneFijas) return false;
    const tieneAfijos = (o.prefijos || []).some(([c, v]) => c && v)
      || (o.sufijos || []).some(([c, v]) => c && v);
    const tieneLineasNoBase = (o.lineas || []).some(([c, v]) => c && v && !fijas.includes(c) && c !== "wspd");
    return !tieneAfijos && !tieneLineasNoBase && !(o.engastes || []).some(Boolean);
  }
  const dibujoDe = (r) => {
    const o = p.equipo[r] || {};
    if (o.kon && kon(o.kon)) return kon(o.kon).icono;
    if (o.arte) return o.arte;
    return r === "weapon" ? Object.values(arte.armas).find((l) => l.length)?.[0] : arte.equipo[base(r)]?.[0];
  };
  // `Items.shown_rar`: un objeto raro con Sigilo se ve con la rareza del Sigilo.
  const rarezaVista = (r, o) => {
    if (!o || vacio(r, o)) return null;
    if (o.kon) return "kon";
    const rar = o.rareza ?? 2, s = o.sigilo && sigilo(o.sigilo);
    return rar === 2 && s ? s.tier : rar;
  };
  const rarezaDe = rarezaVista;
  const esPct = (c) => c.endsWith("_bp");
  const aVista = (c, v) => (esPct(c) || c === "wspd" ? v / 100 : v);
  const aJuego = (c, v) => Math.round(esPct(c) || c === "wspd" ? v * 100 : v);
  const cifra = (c, v) => (c === "wspd" ? num(v / 100, 2) : esPct(c) ? num(v / 100, v % 100 ? 1 : 0) : num(v));
  const plantilla = (c) => (O().plantillas[c] || cat.estadisticas.find((e) => e.clave === c)?.plantilla || c).replace("%%", "%");
  const textoLinea = (c, v) => plantilla(c).replace("%s", cifra(c, v));
  const opcionLinea = (c) => plantilla(c).replace("%s", "X");

  // `Items.value_at` y las bandas de `ForgeData.TIER_BANDS`: rango de un afijo en un tier.
  const redondeo = (n, d) => Math.floor((n + d / 2) / d);
  function valorAfijo(c, il, rar, reparto) {
    const g = O().grupo_de[c], st = O().valores[g];
    if (!st) return null;
    if (O().con_tope.includes(g)) il = Math.min(il, O().tope_il);
    const n = st[0] * il * (100 + O().bonus_rareza[rar]) * reparto;
    return st[1] === "bp" ? Math.max(1, redondeo(n, 1e9)) * 100 : Math.max(1, redondeo(n, 1e11));
  }
  function danoArmaPara(il, rar, wspd, m = 0) {
    const pctRar = O().bonus_rareza[rar] ?? 50;
    const sp = Math.max(1, wspd || 115);
    const base = Math.max(1, redondeo((2 * il + 50) * (100 + pctRar) * 1000, 10000 * sp));
    return m > 0 ? Math.max(1, Math.round((base * (100 + O().mejora_pct * m)) / 100)) : base;
  }
  // `ForgeData.tier_range`: con la rareza real del objeto (no la que enseña el Sigilo) y escalado por la mejora
  // (`Items.stat_of`: +5 % por nivel), igual que los corchetes del tooltip del juego.
  // El juego escala por visto/tirada; la tirada se deduce del número visto (`bp` en múltiplos de 100).
  const conMejora = (c, x, m, visto) => {
    if (!m) return x;
    const f = 100 + O().mejora_pct * m;
    let y = Math.floor((x * f) / 100);
    if (visto) {
      const tirada = esPct(c) ? Math.round((visto * 100) / f / 100) * 100 : Math.round((visto * 100) / f);
      if (tirada > 0) y = Math.floor((x * visto) / tirada);
    }
    return esPct(c) ? Math.max(100, redondeo(y, 100) * 100) : y;
  };
  function rangoAfijo(c, t, il, rar, m = 0, visto = 0) {
    const g = rangoBase(c, t, il, rar);
    return g && [conMejora(c, g[0], m, visto), conMejora(c, g[1], m, visto)];
  }
  function rangoBase(c, t, il, rar) {
    if (t === 0) {
      const v = valorAfijo(c, il, rar, O().bandas[0][1]);
      if (v == null) return null;
      const mayor = (v * O().mayor_pct) / 100;
      const m = esPct(c) ? Math.max(100, redondeo(mayor, 100) * 100) : Math.floor(mayor);
      return [m, m];
    }
    const [a, b] = O().bandas[t] || [];
    const lo = valorAfijo(c, il, rar, a), hi = valorAfijo(c, il, rar, b);
    return lo == null ? null : [lo, hi];
  }
  function tierDe(c, v, il, rar, m = 0) {
    for (let t = 1; t < O().bandas.length; t++) { const g = rangoAfijo(c, t, il, rar, m, v); if (g && v >= g[0] && v <= g[1]) return t; }
    const t1 = rangoAfijo(c, 1, il, rar, m, v);
    return t1 && v > t1[1] ? 0 : null;
  }
  const rarezaValores = (o) => o.rareza ?? 2;

  // Objetos guardados antes del editor nuevo: sus líneas se reparten en base, prefijos y sufijos.
  function normalizar(r, o) {
    if (o.prefijos) return o;
    const R = O().ranuras[base(r)] || { fijas: [], prefijos: [], sufijos: [] };
    const tieneContenido = Boolean(o.kon || o.sigilo || (o.lineas || []).length || (o.engastes || []).some(Boolean));
    if (tieneContenido) o.nivel_objeto ||= Math.max(10, p.nivel * 10);
    o.rareza ??= 2;
    o.base = {}; o.prefijos = []; o.sufijos = []; o.engastes ||= [];
    const ilRef = o.nivel_objeto || Math.max(10, p.nivel * 10);
    for (const [c, v] of o.kon ? [] : o.lineas || []) {
      if (c === "wdmg" || c === "wspd" || (c === "armor" && R.fijas.includes("armor") && !o.base.armor)) o.base[c] = v;
      else (R.sufijos.includes(c) ? o.sufijos : o.prefijos).push([c, v, tierDe(c, v, ilRef, rarezaValores(o), o.mejora || 0)]);
    }
    return o;
  }
  function sincronizar(o) {
    o.lineas = o.kon ? [] : [
      ...Object.entries(o.base || {}).filter(([, v]) => v),
      ...[...(o.prefijos || []), ...(o.sufijos || [])].filter(([c, v]) => c && v).map(([c, v]) => [c, v]),
    ];
  }
  const huecos = (o, grupo) => (O().afijos[grupo][o.rareza ?? 2] ?? 0);
  const maxEngastes = (r, o) => (((o.nivel_objeto || Math.max(10, p.nivel * 10)) >= O().nivel_engaste * 10) ? O().engastes[base(r)] || 0 : 0);
  // Tipo de arma por su dibujo (`w/legend_sword_3.png` → `sword`); sin dibujo, la primera arma de la clase.
  const tipoArma = (o) => {
    const tipo = /w\/(?:legend_)?([a-z]+)_\d+\.png$/.exec(o.arte || "")?.[1];
    return tipo && O().armas[tipo] ? tipo : Object.keys(O().armas)[0];
  };
  const nombreTipo = (r, o) => (base(r) === "weapon" ? O().armas[tipoArma(o)] : O().nombre_ranura[base(r)]);

  function esBrillante(r, o) {
    if (!o || vacio(r, o) || o.kon || (o.rareza ?? 2) !== 2) return false;
    return Boolean(o.brillante) || brillantePorTiers(r, o);
  }
  // Un raro con algún afijo T1/T0 solo puede ser brillante: no depende de la marca manual.
  function brillantePorTiers(r, o) {
    if (!o || vacio(r, o) || o.kon || (o.rareza ?? 2) !== 2) return false;
    if (o.prefijos || o.sufijos) {
      return [...(o.prefijos || []), ...(o.sufijos || [])].some(([, , t]) => t != null && t <= 1);
    }
    const il = o.nivel_objeto || p.nivel * 10, rar = rarezaValores(o), m = o.mejora || 0;
    const R = O().ranuras[base(r)] || { fijas: [] };
    return (o.lineas || []).some(([c, v]) => {
      if (!c || !v || R.fijas.includes(c)) return false;
      const t = tierDe(c, v, il, rar, m);
      return t != null && t <= 1;
    });
  }
  function pintarRanuras() {
    const ficha = ([r, nombre]) => {
      const o = p.equipo[r], k = o?.kon && kon(o.kon), s = o?.sigilo && sigilo(o.sigilo), bri = esBrillante(r, o), esVacio = vacio(r, o);
      const titulo = k ? k.nombre : o?.nombre || (esVacio ? _tr("vacío", "empty") : nombreTipo(r, o || {}));
      return `<button type="button" class="pl-ranura${esVacio ? " vacia" : ""}${r === "weapon" ? " arma" : ""}${r === editando ? " editando" : ""}" data-ranura="${r}" data-tip="ranura:${r}" style="--rar:var(--rar-${rarezaDe(r, o) ?? "x"})"
          aria-label="${esc(nombre)}: ${esc(titulo)}${bri ? ", brillante" : ""}${s ? `, Sigilo ${esc(s.nombre)}` : ""}. Editar">
        ${img(dibujoDe(r))}${bri ? `<span class="pl-brillante" title="${_tr("Pieza brillante (afijos T1/T0)", "Shiny item (T1/T0 affixes)")}">✦</span>` : ""}${s && !k ? `<span class="pl-sello">${img(arte.sigilos[s.tier])}</span>` : ""}${k ? '<span class="pl-marca-kon">KON</span>' : ""}</button>`;
    };
    $("pl-ranuras-izq").innerHTML = RANURAS_IZQ.map(ficha).join("");
    $("pl-ranuras-der").innerHTML = RANURAS_DER.map(ficha).join("");
    const nombre = clasesNombre[p.clase] || p.clase;
    const rotulo = $("pl-rotulo");
    const inpExistente = rotulo.querySelector("#pl-nivel");
    if (inpExistente && document.activeElement === inpExistente) {
      rotulo.querySelector("span").textContent = `${nombre} · ${_tr("Nv.", "Lv.")}`;
    } else {
      rotulo.innerHTML = `<span>${esc(nombre)} · ${_tr("Nv.", "Lv.")}</span><input id="pl-nivel" class="pl-nivel-input" type="number" min="1" max="70" value="${esc(p.nivel)}" aria-label="${_tr("Nivel del personaje", "Character level")}" title="${_tr("Cambia el nivel para ajustar talentos, ascendencia y huecos", "Change the level to adjust talents, ascendancy and slots")}">`;
    }
  }
  $("pl-rotulo").addEventListener("change", (e) => {
    if (e.target.id !== "pl-nivel") return;
    const nuevo = Math.max(1, Math.min(70, parseInt(e.target.value, 10) || p.nivel));
    e.target.value = nuevo;
    if (nuevo === p.nivel) return;
    p.nivel = nuevo;
    actualizarVista();
  });

  // ---------- tooltips como los del juego ----------
  const T = (clave, ...args) => args.reduce((t, a) => t.replace(/%[sd]/, a), O().textos[clave] || clave);
  function tipObjeto(r) {
    const o = p.equipo[r];
    if (vacio(r, o)) return `<div class="tip"><p class="tip-nota">${esc(NOMBRE_RANURA[r])}: ${_tr("vacío. Haz clic para equiparlo.", "empty. Click to equip it.")}</p></div>`;
    const k = o.kon && kon(o.kon);
    if (k) return `<div class="tip kon" style="--rar:var(--kon)">
        <h4 class="tip-nombre">${esc(k.nombre)}</h4>
        <div class="tip-cab"><span class="tip-icono">${img(k.icono)}</span><span class="tip-escudo"><small>${esc(T("tip_il_cap"))}</small><b>KON</b></span></div>
        <p class="tip-tipo">KON ${esc(O().nombre_ranura[base(r)])}</p>
        <h5>${esc(T("tip_secondary"))}</h5><ul class="tip-lineas">${k.lineas.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
        <p class="tip-sub">${esc(T("tip_kon"))}</p><p class="tip-efecto">${esc(k.descripcion)}</p>
        <p class="tip-reglas">${esc(T("tip_kon_rules")).replace("\n", "<br>")}</p>
        <footer><span></span><span>${esc(T("tip_kon_req"))}</span></footer></div>`;
    normalizar(r, o);
    const s = o.sigilo && sigilo(o.sigilo), rv = rarezaVista(r, o) ?? rarezaValores(o), rar = rarezaValores(o), il = o.nivel_objeto || Math.max(10, p.nivel * 10);
    const nombre = o.nombre || `${O().rarezas[rv]} ${nombreTipo(r, o).toLowerCase()}${o.mejora ? ` +${o.mejora}` : ""}`;
    const fila = ([c, v, t]) => {
      if (!c || !v) return "";
      const g = t != null ? rangoAfijo(c, t, il, rar, o.mejora || 0, v) : null;
      return `<li>${t != null ? `<span class="tip-tier t${t}">${TIERS[t]}</span>` : ""}${esc(textoLinea(c, v))}${g && g[0] !== g[1] ? ` <small>[${cifra(c, g[0])}-${cifra(c, g[1])}]</small>` : ""}</li>`;
    };
    const b = o.base || {};
    const cuerpo = base(r) === "weapon"
      ? `${b.wdmg ? `<p class="tip-base">${esc(T("tip_damage", num(b.wdmg)))}</p>` : ""}<p class="tip-sub">${esc(T("tip_speed", num((b.wspd || 100) / 100, 2)))}</p>${b.wdmg ? `<p class="tip-sub">${esc(T("tip_dps", num((b.wdmg * (b.wspd || 100)) / 100, 1)))}</p>` : ""}`
      : b.armor ? `<p class="tip-base">${esc(T("tip_armor", num(b.armor)))}</p>` : "";
    const pre = (o.prefijos || []).map(fila).join(""), suf = (o.sufijos || []).map(fila).join("");
    const gemas = (o.engastes || []).slice(0, maxEngastes(r, o)).map(gema).filter(Boolean);
    return `<div class="tip" style="--rar:var(--rar-${rv})">
      <h4 class="tip-nombre">${esc(nombre)}</h4>
      <div class="tip-cab">${o.mejora ? `<span class="tip-mejora">+${o.mejora}</span>` : ""}<span class="tip-icono">${img(dibujoDe(r))}</span><span class="tip-escudo"><small>${esc(T("tip_il_cap"))}</small><b>${il}</b></span></div>
      <p class="tip-tipo">${esc(O().rarezas[rv])} ${esc(nombreTipo(r, o))}${esBrillante(r, o) ? " ✦" : ""}</p>${cuerpo}
      ${pre ? `<h5>${esc(T("tip_primary"))}</h5><ul class="tip-lineas">${pre}</ul>` : ""}
      ${suf ? `<h5>${esc(T("tip_secondary"))}</h5><ul class="tip-lineas">${suf}</ul>` : ""}
      ${s ? `<div class="tip-sigilo"><span class="tip-icono mini">${img(arte.sigilos[s.tier])}</span><span><b>${esc(s.nombre)}</b><small>${_tr("Sigilo", "Sigil")} ${esc(O().rarezas[s.tier])}</small></span></div><p class="tip-efecto sigilo">${esc(s.descripcion)}</p>` : ""}
      ${gemas.length ? `<h5>${esc(T("tip_sockets"))}</h5><ul class="tip-lineas gemas">${gemas.map((g) => `<li style="--gema:${COLOR_GEMA[g.tipo]}">${esc(textoLinea(...g[tipoGema(r)]))}</li>`).join("")}</ul>` : ""}
      <footer><span></span><span>${esc(T("tip_req_level", Math.min(70, Math.max(1, Math.floor(il / 10)))))}</span></footer></div>`;
  }
  function tipTalisman(t) {
    return `<div class="tip" style="--rar:var(--rar-${t.rareza})"><h4 class="tip-nombre">${esc(t.nombre)}</h4>
      <div class="tip-fila"><span class="tip-icono mini">${img(t.icono)}</span><span><b class="tip-tipo">${esc(T("bless_type", O().rarezas[t.rareza]))}</b><small>${esc(O().escuelas[t.escuela] || "")}</small></span></div>
      <p class="tip-texto">${esc(t.descripcion)}</p></div>`;
  }
  function tipMascota(m) {
    return `<div class="tip" style="--rar:var(--rar-${m.rareza})"><h4 class="tip-nombre">${esc(m.nombre)}</h4>
      <div class="tip-fila"><span class="tip-icono mini">${img(m.icono)}</span><span><b class="tip-tipo">${_tr(`Mascota ${esc(O().rarezas[m.rareza].toLowerCase())}`, `${esc(O().rarezas[m.rareza])} minion`)}</b><small>${esc(m.truco)}</small></span></div>
      <p class="tip-texto">${esc(m.descripcion)}</p><p class="tip-nota">${_tr(`${p.estrellas_mascota || 1} de 5 estrellas`, `${p.estrellas_mascota || 1} of 5 stars`)}</p></div>`;
  }
  function tipHabilidad(i) {
    const c = p.habilidades[i], h = c && habilidad(c.id), tipo = TIPOS_CASILLA[i];
    if (!h) return `<div class="tip"><p class="tip-nota">${esc(NOMBRE_TIPO[tipo])}: ${_tr("vacía. Haz clic para elegirla.", "empty. Click to choose one.")}</p></div>`;
    const a = c.apoyo && apoyo(c.apoyo);
    return `<div class="tip" style="--rar:var(--rar-2)">
      <h4 class="tip-nombre">${esc(h.nombre)}</h4>
      <div class="tip-fila"><span class="tip-icono mini">${img(h.icono)}</span><span><b class="tip-tipo">${esc(NOMBRE_TIPO[tipo])}</b><small>${_tr(`nivel ${h.nivel} · piedra nv. ${c.nivel || 1}`, `level ${h.nivel} · stone lv. ${c.nivel || 1}`)}</small></span></div>
      <p class="tip-texto">${esc(h.descripcion)}</p>
      ${a ? `<div class="tip-sigilo"><span class="tip-icono mini">${img(a.icono)}</span><span><b>${esc(a.nombre.split(": ").pop())}</b><small>${_tr("Piedra de apoyo", "Support stone")}</small></span></div><p class="tip-efecto sigilo">${esc(a.descripcion)}</p>` : ""}
    </div>`;
  }
  function tipApoyo(i) {
    const c = p.habilidades[i], a = c?.apoyo && apoyo(c.apoyo);
    if (!a) return `<div class="tip"><p class="tip-nota">${_tr("Piedra de apoyo: vacía. Haz clic para elegirla.", "Support stone: empty. Click to choose one.")}</p></div>`;
    return `<div class="tip" style="--rar:var(--rar-3)">
      <h4 class="tip-nombre">${esc(a.nombre.split(": ").pop())}</h4>
      <div class="tip-fila"><span class="tip-icono mini">${img(a.icono)}</span><span><b class="tip-tipo">${_tr("Piedra de apoyo", "Support stone")}</b><small>${esc(habilidad(c.id)?.nombre || "")}</small></span></div>
      <p class="tip-texto">${esc(a.descripcion)}</p></div>`;
  }
  const tip = document.createElement("div");
  tip.className = "pl-tip"; tip.setAttribute("role", "tooltip"); tip.hidden = true;
  document.body.append(tip);
  function mostrarTip(el) {
    if (!cat) return;
    const [tipo, id] = el.dataset.tip.split(":");
    let html = "";
    if (tipo === "ranura") html = tipObjeto(id);
    else if (tipo === "talisman") { const t = talisman(p.talismanes[Number(id)]); html = t ? tipTalisman(t) : ""; }
    else if (tipo === "mascota") { const m = mascota(p.mascota); html = m ? tipMascota(m) : ""; }
    else if (tipo === "habilidad") html = tipHabilidad(Number(id));
    else if (tipo === "apoyo") html = tipApoyo(Number(id));
    if (!html) { tip.hidden = true; return; }
    tip.innerHTML = html; tip.hidden = false;
    const c = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let x = c.right + 12; if (x + w > innerWidth - 8) x = c.left - w - 12;
    const y = Math.max(8, Math.min(c.top, innerHeight - h - 8));
    tip.style.left = `${Math.max(8, x)}px`; tip.style.top = `${y}px`;
  }
  raiz.addEventListener("mouseover", (e) => { const el = e.target.closest("[data-tip]"); if (el) mostrarTip(el); });
  raiz.addEventListener("mouseout", (e) => { const el = e.target.closest("[data-tip]"); if (el && !el.contains(e.relatedTarget)) tip.hidden = true; });
  raiz.addEventListener("focusin", (e) => { const el = e.target.closest("[data-tip]"); if (el) mostrarTip(el); });
  raiz.addEventListener("focusout", () => { tip.hidden = true; });

  // ---------- editor de objetos: en el sitio de los talentos, sin ventana ----------
  let editando = null;
  const panelObjeto = $("pl-objeto"), panelTalentos = raiz.querySelector(".pl-talentos");
  function cerrarObjeto() {
    editando = null; panelObjeto.hidden = true; panelTalentos.hidden = false; pintarRanuras();
  }
  function abrirObjeto(r) {
    editando = r; panelTalentos.hidden = true; panelObjeto.hidden = false;
    pintarRanuras(); pintarObjeto();
    panelObjeto.querySelector("h3")?.focus();
  }
  function actualizarVista() {
    const o = objeto(editando);
    sincronizar(o);
    panelObjeto.querySelector(".pl-obj-vista [data-obj-tip]").innerHTML = tipObjeto(editando);
    pintarRanuras(); cambiar();
  }
  function selectLinea(grupo, i, c, claves) {
    return `<select data-afijo="${grupo}" data-i="${i}" data-parte="clave" aria-label="${grupo === "prefijos" ? _tr("Prefijo", "Prefix") : _tr("Sufijo", "Suffix")} ${i + 1}">
      <option value="">— ${_tr("vacío", "empty")} —</option>${claves.map((x) => `<option value="${x}"${x === c ? " selected" : ""}>${esc(opcionLinea(x))}</option>`).join("")}</select>`;
  }
  function filasAfijo(r, o, grupo) {
    const claves = O().ranuras[base(r)]?.[grupo] || [];
    const n = Math.max(huecos(o, grupo), (o[grupo] || []).length);
    while (o[grupo].length < n) o[grupo].push(["", 0, null]);
    const rar = rarezaValores(o), il = o.nivel_objeto || Math.max(10, p.nivel * 10);
    return o[grupo].map(([c, v, t], i) => {
      const g = c && t != null ? rangoAfijo(c, t, il, rar, o.mejora || 0, v) : null;
      return `<div class="pl-afijo">
        ${selectLinea(grupo, i, c, claves)}
        <input class="numero" type="number" step="any" data-afijo="${grupo}" data-i="${i}" data-parte="valor" value="${c ? aVista(c, v) : ""}" ${c ? "" : "disabled"} aria-label="${_tr("Valor", "Value")}">
        <select data-afijo="${grupo}" data-i="${i}" data-parte="tier" aria-label="${_tr("Tier (T0 es el afijo mayor)", "Tier (T0 is the highest roll)")}" ${c ? "" : "disabled"}><option value="">T?</option>${TIERS.map((x, j) => `<option value="${j}"${j === t ? " selected" : ""}>${x}</option>`).join("")}</select>
        <small class="pl-rango">${g ? (g[0] === g[1] ? cifra(c, g[0]) : `${cifra(c, g[0])}–${cifra(c, g[1])}`) : ""}</small>
        ${i >= huecos(o, grupo) ? `<button type="button" class="secundario" data-quitar-afijo="${grupo}" data-i="${i}" aria-label="${_tr("Quitar", "Remove")}">✕</button>` : "<span></span>"}
      </div>`;
    }).join("");
  }
  const PRESETS_ILVL = [
    [700, _tr("Normal (Nv. 70)", "Normal (Lv. 70)")],
    [900, _tr("Ocaso (10-7)", "Dusk (10-7)")],
    [1000, _tr("Luna de Sangre · tope stats", "Blood Moon · stat cap")],
    [1200, "Endless ~67"],
    [1360, "Endless ~120"],
    [1500, "Endless ~167"],
    [1900, "Endless 300"],
    [2500, "Endless 900"],
    [3600, "Endless 2000"],
    [4600, "Endless 3000"],
    [5600, "Endless 4000"],
    [6600, "Endless 5000"],
    [7600, "Endless 6000"],
  ];
  function comboIlvlHtml({ attr, value = "", placeholder = "Auto", title = "", conAuto = true }) {
    const items = [
      ...(conAuto ? [[ "", placeholder ]] : []),
      ...PRESETS_ILVL,
    ].map(([v, txt]) => `<button type="button" class="pl-ilvl-op" data-ilvl-op="${v}"><b>${v === "" ? "Auto" : v}</b><small>${esc(txt)}</small></button>`).join("");
    return `<div class="pl-ilvl-combo" data-ilvl-combo>
      <input class="numero" type="number" min="10" max="6000" step="10" ${attr} value="${esc(value)}" placeholder="${esc(placeholder)}" title="${esc(title)}">
      <button type="button" class="pl-ilvl-btn" data-ilvl-toggle aria-haspopup="listbox" aria-expanded="false" aria-label="${_tr("Elegir nivel de objeto predefinido", "Choose a preset item level")}">▾</button>
      <div class="pl-ilvl-menu" role="listbox" hidden>${items}</div>
    </div>`;
  }
  function vincularComboIlvl(cont) {
    cont.querySelectorAll("[data-ilvl-combo]").forEach((wrap) => {
      const inp = wrap.querySelector("input");
      const btn = wrap.querySelector("[data-ilvl-toggle]");
      const menu = wrap.querySelector(".pl-ilvl-menu");
      const cerrar = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };
      btn.addEventListener("click", (e) => {
        e.preventDefault(); e.stopPropagation();
        const abrir = menu.hidden;
        cont.querySelectorAll(".pl-ilvl-menu").forEach((m) => { m.hidden = true; });
        cont.querySelectorAll("[data-ilvl-toggle]").forEach((b) => b.setAttribute("aria-expanded", "false"));
        if (abrir) { menu.hidden = false; btn.setAttribute("aria-expanded", "true"); }
      });
      menu.addEventListener("click", (e) => {
        const op = e.target.closest("[data-ilvl-op]");
        if (!op) return;
        e.preventDefault(); e.stopPropagation();
        inp.value = op.dataset.ilvlOp;
        cerrar();
        inp.dispatchEvent(new Event("change", { bubbles: true }));
        inp.focus();
      });
      inp.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });
    });
    cont.addEventListener("click", (e) => {
      if (!e.target.closest("[data-ilvl-combo]")) {
        cont.querySelectorAll(".pl-ilvl-menu").forEach((m) => { m.hidden = true; });
        cont.querySelectorAll("[data-ilvl-toggle]").forEach((b) => b.setAttribute("aria-expanded", "false"));
      }
    });
  }

  // Interruptor (casilla con aspecto de interruptor) con su rótulo encima, como el resto de campos.
  const campoInterruptor = ({ texto, attr, on, disabled = false, title = "" }) =>
    `<label class="pl-switch-campo" title="${esc(title)}">${texto}<span class="pl-switch-fila"><input type="checkbox" role="switch" class="pl-switch" ${attr}${on ? " checked" : ""}${disabled ? " disabled" : ""}></span></label>`;
  // «Brillante» del objeto: solo en raros; si algún afijo es T1/T0 queda encendido y fijo.
  function interruptorBrillante(r, o) {
    const porTiers = brillantePorTiers(r, o), raro = o.rareza === 2;
    return campoInterruptor({
      texto: _tr("Brillante ✦", "Shiny ✦"), attr: 'data-campo="brillante"', on: raro && (porTiers || Boolean(o.brillante)), disabled: !raro || porTiers,
      title: !raro ? _tr("Solo en objetos raros", "Rare items only") : porTiers ? _tr("Brillante por sus afijos T1/T0: baja esos tiers para quitarlo", "Shiny because of its T1/T0 affixes: lower those tiers to remove it") : _tr("Objeto brillante: permite afijos T1/T0 en un objeto Raro", "Shiny item: allows T1/T0 affixes on a Rare item"),
    });
  }
  function pintarObjeto() {
    const r = editando, o = normalizar(r, objeto(r)), k = o.kon && kon(o.kon), s = o.sigilo && sigilo(o.sigilo);
    const kones = cat.kon.filter((x) => x.ranura === base(r));
    const R = O().ranuras[base(r)] || { fijas: [] };
    const tope = O().engastes[base(r)] || 0, abiertos = maxEngastes(r, o);
    const dibujos = r === "weapon" ? Object.values(arte.armas).flat() : arte.equipo[base(r)] || [];
    const modo = k || o.modo === "kon" ? "kon" : "normal";
    panelObjeto.innerHTML = `
      <header class="pl-obj-cab">
        <h3 tabindex="-1">${esc(NOMBRE_RANURA[r])}</h3>
        ${kones.length ? `<div class="pl-modo" role="radiogroup" aria-label="${_tr("Tipo de objeto", "Item type")}">
          <button type="button" role="radio" data-modo="normal" aria-checked="${modo === "normal"}">${_tr("Objeto", "Item")}</button>
          <button type="button" role="radio" data-modo="kon" class="kon" aria-checked="${modo === "kon"}">KON</button></div>` : ""}
        <span class="pl-obj-acciones">${modo === "normal" ? `<button type="button" class="secundario" data-reescalar-ilvl title="${_tr("Recalcula daño/armadura base y afijos al Nivel de objeto y Mejora actuales, manteniendo tiers y el tope real de iLvl 1000", "Recalculates base damage/armor and affixes for the current item level and upgrade, keeping tiers and the real iLvl 1000 cap")}">${_tr("Reescalar al iLvl", "Rescale to iLvl")}</button>` : ""}<button type="button" class="secundario" data-vaciar>${_tr("Vaciar", "Clear")}</button><button type="button" data-cerrar>${_tr("Volver a talentos", "Back to talents")}</button></span>
      </header>
      <div class="pl-obj-cuerpo">
        <div class="pl-obj-form">${modo === "kon" ? `<div id="pl-sel-kon"></div>` : `
          <div class="pl-campos">
            <label>${_tr("Nombre", "Name")} <input type="text" data-campo="nombre" value="${esc(o.nombre || "")}" placeholder="${_tr("Como sale en el juego", "As shown in the game")}"></label>
            <label>${_tr("Rareza", "Rarity")} <select data-campo="rareza">${O().rarezas.map((n, i) => `<option value="${i}"${i === o.rareza ? " selected" : ""}>${n}</option>`).join("")}</select></label>
            <div class="pl-campos-juntos">
            <label>${_tr("Nivel de objeto", "Item level")} ${comboIlvlHtml({ attr: 'data-campo="nivel_objeto"', value: o.nivel_objeto || "", placeholder: String(Math.max(10, p.nivel * 10)), title: _tr("NV. OBJ. del objeto (hasta 6000 en Endless/mercado; stats con tope se frenan en 1000)", "Item level (up to 6000 in Endless/market; capped stats stop at 1000)"), conAuto: false })}</label>
            <label>${_tr("Mejora", "Upgrade")} <input class="numero corto" type="number" min="0" max="${O().mejora_max}" data-campo="mejora" value="${o.mejora || 0}" title="${_tr(`El +N del nombre: cada nivel sube un ${O().mejora_pct} % los valores`, `The +N in the name: each level raises values by ${O().mejora_pct}%`)}"></label>
            ${interruptorBrillante(r, o)}
            </div>
            ${base(r) === "weapon" ? `<label>${_tr("Daño", "Damage")} <input class="numero" type="number" min="1" data-base="wdmg" value="${o.base.wdmg || ""}"></label>
              <label>${_tr("Velocidad", "Speed")} <input class="numero" type="number" step="0.01" min="0.5" max="3" data-base="wspd" value="${o.base.wspd ? (o.base.wspd / 100).toFixed(2) : ""}" placeholder="1.15"></label>
              <label>DPS (auto) <output class="pl-dps-arma">${o.base.wdmg ? num((o.base.wdmg * (o.base.wspd || 100)) / 100, 1) : "—"}</output></label>` : ""}
            ${R.fijas.includes("armor") ? `<label>${_tr("Armadura", "Armor")} <input class="numero" type="number" min="1" data-base="armor" value="${o.base.armor || ""}"></label>` : ""}
          </div>
          <p class="pl-nota">${_tr("Elige la estadística y su tier, y luego escribe el número que ves en el juego: al elegir el tier se pone el máximo de su rango.", "Pick the stat and its tier, then type the number you see in the game: picking the tier sets the top of its range.")}</p>
          <h4>${esc(T("tip_primary"))} <small>${_tr(`${huecos(o, "prefijos")} en un objeto ${esc(O().rarezas[o.rareza].toLowerCase())}`, `${huecos(o, "prefijos")} on a ${esc(O().rarezas[o.rareza].toLowerCase())} item`)}</small></h4>
          <div class="pl-afijos">${filasAfijo(r, o, "prefijos")}</div>
          <h4>${esc(T("tip_secondary"))} <small>${huecos(o, "sufijos")}</small></h4>
          <div class="pl-afijos">${filasAfijo(r, o, "sufijos")}</div>
          <div class="pl-fila-botones"><button type="button" class="secundario" data-anadir-afijo="prefijos">${_tr("Otro prefijo", "Add prefix")}</button><button type="button" class="secundario" data-anadir-afijo="sufijos">${_tr("Otro sufijo", "Add suffix")}</button></div>
          <h4>${_tr("Sigilo", "Sigil")} <small>${o.rareza === 2 ? _tr("un objeto raro toma la rareza de su Sigilo", "a rare item takes its Sigil's rarity") : _tr("solo en objetos raros", "rare items only")}</small></h4>
          ${o.rareza === 2 ? `<details class="pl-sigilo"><summary>${s ? `<span class="pl-icono mini" style="--rar:var(--rar-${s.tier})">${img(arte.sigilos[s.tier])}</span> <b>${esc(s.nombre)}</b> <small>${esc(s.descripcion)}</small>` : _tr("Elegir Sigilo", "Choose Sigil")}</summary><div id="pl-sel-sigilo"></div></details>` : ""}
          <h4>${esc(T("tip_sockets"))} <small>${!tope ? esc(T("gem_no_sockets")) : abiertos ? _tr(`hasta ${tope} en esta ranura`, `up to ${tope} in this slot`) : _tr(`hasta ${tope}, desde nivel de objeto ${O().nivel_engaste * 10} (nivel requerido ${O().nivel_engaste})`, `up to ${tope}, from item level ${O().nivel_engaste * 10} (required level ${O().nivel_engaste})`)}</small></h4>
          ${abiertos ? `<div class="pl-engastes">${Array.from({ length: abiertos }, (_, i) => `<select data-engaste="${i}" aria-label="${_tr("Engaste", "Socket")} ${i + 1}"><option value="">${esc(T("gem_empty"))}</option>${
            Object.entries(Object.groupBy(O().gemas, (g) => g.tipo)).map(([, gs]) => `<optgroup label="${esc(gs[0].nombre.split(" ")[0])}">${gs.map((g) => `<option value="${g.id}"${g.id === o.engastes[i] ? " selected" : ""}>${esc(g.nombre)}: ${esc(textoLinea(...g[tipoGema(r)]))}</option>`).join("")}</optgroup>`).join("")
          }</select>`).join("")}</div>` : ""}
`}
        </div>
        <aside class="pl-obj-vista" aria-label="${_tr("Así se ve en el juego", "How it looks in the game")}"><div data-obj-tip>${tipObjeto(r)}</div>
          ${modo === "normal" && dibujos.length > 1 ? `<details class="pl-dibujos-caja"><summary>${_tr("Cambiar dibujo", "Change artwork")}</summary><div class="pl-dibujos">${dibujos.slice(0, 48).map((d) => `<button type="button" data-dibujo="${d}" aria-pressed="${d === dibujoDe(r)}" aria-label="${_tr("Dibujo", "Artwork")} ${esc(d.split("/").pop())}">${img(d)}</button>`).join("")}</div></details>` : ""}
        </aside>
      </div>`;
    if (modo === "kon") {
      selector($("pl-sel-kon"), {
        opciones: kones.map((x) => ({ id: x.id, nombre: x.nombre, icono: x.icono, rareza: "kon", desc: x.descripcion })),
        actual: o.kon, peticion: { tipo: "kon", ranura: r }, porPagina: 8,
        alElegir: (id) => { o.kon = id; delete o.sigilo; o.modo = "kon"; pintarObjeto(); actualizarVista(); },
        quitar: o.kon ? () => { delete o.kon; o.modo = "normal"; pintarObjeto(); actualizarVista(); } : null,
      });
    } else if (o.rareza === 2) {
      selector($("pl-sel-sigilo"), {
        opciones: cat.sigilos.filter((x) => x.ranura === base(r)).map((x) => ({ id: x.id, nombre: x.nombre, icono: arte.sigilos[x.tier], rareza: x.tier, desc: x.descripcion, etiqueta: O().rarezas[x.tier] })),
        actual: o.sigilo, peticion: { tipo: "sigilo", ranura: r }, porPagina: 6,
        alElegir: (id) => { o.sigilo = id; pintarObjeto(); actualizarVista(); },
        quitar: o.sigilo ? () => { delete o.sigilo; pintarObjeto(); actualizarVista(); } : null,
      });
    }
    vincularComboIlvl(panelObjeto);
  }
  panelObjeto.addEventListener("change", (e) => {
    const t = e.target, o = objeto(editando);
    if (t.dataset.campo === "nombre") o.nombre = t.value.trim() || undefined;
    else if (t.dataset.campo === "rareza") { o.rareza = Number(t.value); if (o.rareza !== 2) { delete o.sigilo; delete o.brillante; } }
    else if (t.dataset.campo === "brillante") { if (t.checked) o.brillante = true; else delete o.brillante; }
    else if (t.dataset.campo === "nivel_objeto") {
      if (t.value.trim() === "") delete o.nivel_objeto;
      else o.nivel_objeto = Math.max(10, Math.min(6000, parseInt(t.value, 10) || 10));
    }
    else if (t.dataset.campo === "mejora") o.mejora = Math.max(0, Math.min(O().mejora_max, parseInt(t.value, 10) || 0));
    else if (t.dataset.base) { const v = parseFloat(t.value.replace(",", ".")) || 0; o.base[t.dataset.base] = t.dataset.base === "wspd" ? Math.round(v * 100) : Math.round(v); }
    else if (t.dataset.engaste !== undefined) {
      o.engastes[Number(t.dataset.engaste)] = t.value || null;
      if (t.value && !o.nivel_objeto) o.nivel_objeto = Math.max(10, p.nivel * 10);
    }
    else if (t.dataset.afijo) {
      if (!o.nivel_objeto && t.value) o.nivel_objeto = Math.max(10, p.nivel * 10);
      const il = o.nivel_objeto || Math.max(10, p.nivel * 10);
      const l = o[t.dataset.afijo][Number(t.dataset.i)], rar = rarezaValores(o);
      const m = o.mejora || 0, ajustar = () => {
        const g = l[0] && l[2] != null ? rangoAfijo(l[0], l[2], il, rar, m) : null;
        if (g && !(l[1] >= g[0] && l[1] <= g[1])) l[1] = g[1];
      };
      if (t.dataset.parte === "clave") { l[0] = t.value; l[1] = 0; l[2] = l[0] ? l[2] ?? 2 : null; ajustar(); }
      else if (t.dataset.parte === "valor") {
        l[1] = aJuego(l[0], parseFloat(t.value.replace(",", ".")) || 0);
        // Si el número cabe en el tier elegido se respeta (los rangos de tiers vecinos se pisan en un punto).
        const g = l[2] != null ? rangoAfijo(l[0], l[2], il, rar, m, l[1]) : null;
        if (!(g && l[1] >= g[0] && l[1] <= g[1])) l[2] = tierDe(l[0], l[1], il, rar, m) ?? l[2];
      }
      else { l[2] = t.value === "" ? null : Number(t.value); ajustar(); }
    } else return;
    const foco = t.dataset.afijo ? `[data-afijo="${t.dataset.afijo}"][data-i="${t.dataset.i}"][data-parte="${t.dataset.parte}"]`
      : t.dataset.campo === "brillante" ? '[data-campo="brillante"]' : null;
    pintarObjeto(); actualizarVista();
    if (foco) panelObjeto.querySelector(foco)?.focus();
  });
  panelObjeto.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.closest("#pl-sel-kon, #pl-sel-sigilo")) return;
    const o = objeto(editando);
    if (b.dataset.cerrar !== undefined) { const r = editando; cerrarObjeto(); raiz.querySelector(`[data-ranura="${r}"]`)?.focus(); return; }
    if (b.dataset.modo) { o.modo = b.dataset.modo; if (o.modo === "normal") delete o.kon; }
    else if (b.dataset.reescalarIlvl !== undefined) {
      normalizar(editando, o);
      const il = Math.max(10, Math.min(6000, parseInt(o.nivel_objeto, 10) || Math.max(10, p.nivel * 10)));
      const rar = rarezaValores(o), m = o.mejora || 0;
      const R = O().ranuras[base(editando)] || { fijas: [] };
      o.nivel_objeto = il;
      if (base(editando) === "weapon") {
        o.base.wspd = o.base.wspd || 115;
        o.base.wdmg = danoArmaPara(il, rar, o.base.wspd, m);
      } else if (R.fijas.includes("armor")) {
        const tArm = o.prefijos?.[0]?.[2] ?? 2;
        const gArm = rangoAfijo("armor", tArm, il, rar, m);
        if (gArm) o.base.armor = gArm[1];
      }
      for (const grupo of ["prefijos", "sufijos"]) {
        for (const l of o[grupo] || []) {
          if (!l[0]) continue;
          const t = l[2] ?? 2;
          const g = rangoAfijo(l[0], t, il, rar, m);
          if (g) l[1] = g[1];
        }
      }
      estado(`${_tr("Valores reescalados a iLvl", "Values rescaled to iLvl")} ${il}${m ? ` (+${m})` : ""}.`);
    }
    else if (b.dataset.vaciar !== undefined) p.equipo[editando] = { lineas: [] };
    else if (b.dataset.dibujo) o.arte = b.dataset.dibujo;
    else if (b.dataset.anadirAfijo) o[b.dataset.anadirAfijo].push(["", 0, null]);
    else if (b.dataset.quitarAfijo) o[b.dataset.quitarAfijo].splice(Number(b.dataset.i), 1);
    else return;
    pintarObjeto(); actualizarVista();
    if (b.dataset.dibujo) panelObjeto.querySelector(`[data-dibujo="${b.dataset.dibujo}"]`)?.closest("details")?.setAttribute("open", "");
  });
  panelObjeto.addEventListener("keydown", (e) => { if (e.key === "Escape") { const r = editando; cerrarObjeto(); raiz.querySelector(`[data-ranura="${r}"]`)?.focus(); } });

  // ---------- mascota y talismanes ----------
  const mascota = (id) => cat.mascotas.find((m) => m.id === id);
  function pintarMascota() {
    const m = mascota(p.mascota);
    const estrellas = p.estrellas_mascota || 1;
    $("pl-mascota").innerHTML = `<div class="pl-mascota">
      <button type="button" class="pl-hueco" data-elegir-mascota style="--rar:var(--rar-${m ? m.rareza : "x"})"
        aria-label="${_tr("Mascota", "Minion")}: ${esc(m ? m.nombre : _tr("ninguna", "none"))}. ${_tr("Cambiar", "Change")}"${m ? ' data-tip="mascota"' : ""}>${m ? img(m.icono) : `<span class="pl-hueco-texto">${_tr("Mascota", "Minion")}</span>`}</button>
      ${m ? `<div class="pl-estrellas" role="radiogroup" aria-label="${_tr("Estrellas de la mascota", "Minion stars")}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="${n === estrellas}" aria-label="${n} ${_tr("estrella", "star")}${n > 1 ? "s" : ""}" data-estrellas="${n}" class="${n <= estrellas ? "llena" : ""}">${img(arte.estrella)}</button>`).join("")}</div>` : ""}
    </div>`;
  }
  $("pl-mascota").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.estrellas) { p.estrellas_mascota = Number(b.dataset.estrellas); pintarMascota(); cambiar(); $("pl-mascota").querySelector(`[data-estrellas="${p.estrellas_mascota}"]`)?.focus(); return; }
    abrirDialogo(_tr("Mascota", "Minion"), (caja) => selector(caja, {
      opciones: cat.mascotas.map((x) => ({ id: x.id, nombre: x.nombre, icono: x.icono, rareza: x.rareza, desc: `${x.truco}: ${x.descripcion}` })),
      actual: p.mascota, peticion: { tipo: "mascota" },
      alElegir: (id) => { p.mascota = id; pintarMascota(); cambiar(); dialogo.close(); },
      quitar: () => { p.mascota = ""; pintarMascota(); cambiar(); dialogo.close(); },
    }));
  });
  $("pl-mascota").addEventListener("keydown", (e) => {
    const b = e.target.closest("[data-estrellas]");
    if (!b || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    p.estrellas_mascota = Math.max(1, Math.min(5, (p.estrellas_mascota || 1) + (e.key === "ArrowRight" ? 1 : -1)));
    pintarMascota(); cambiar(); $("pl-mascota").querySelector(`[data-estrellas="${p.estrellas_mascota}"]`)?.focus();
  });
  const talisman = (id) => cat.talismanes.find((t) => t.id === id);
  function pintarTalismanes() {
    $("pl-talismanes").innerHTML = NIVELES_TALISMAN.map((nivel, i) => {
      if (p.nivel < nivel) return `<span class="pl-hueco cerrado" role="img" aria-label="${_tr(`Talismán ${i + 1}: se abre a nivel ${nivel}`, `Blessing ${i + 1}: unlocks at level ${nivel}`)}" title="${_tr(`Se abre a nivel ${nivel}`, `Unlocks at level ${nivel}`)}"><span aria-hidden="true">🔒</span><small>${nivel}</small></span>`;
      const t = talisman(p.talismanes[i]);
      return `<button type="button" class="pl-hueco" data-talisman="${i}" style="--rar:var(--rar-${t ? t.rareza : "x"})" aria-label="${_tr("Talismán", "Blessing")} ${i + 1}: ${esc(t ? t.nombre : _tr("vacío", "empty"))}. ${_tr("Cambiar", "Change")}"${t ? ` data-tip="talisman:${i}"` : ""}>${t ? img(t.icono) : '<span class="pl-hueco-texto">+</span>'}</button>`;
    }).join("");
  }
  $("pl-talismanes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-talisman]");
    if (!b) return;
    const i = Number(b.dataset.talisman);
    abrirDialogo(`${_tr("Talismán", "Blessing")} ${i + 1}`, (caja) => selector(caja, {
      opciones: cat.talismanes.map((t) => ({ id: t.id, nombre: t.nombre, icono: t.icono, rareza: t.rareza, desc: t.descripcion })),
      actual: p.talismanes[i], peticion: { tipo: "talisman", indice: i },
      alElegir: (id) => { const l = p.talismanes.filter((x) => x !== id); if (i < l.length) l[i] = id; else l.push(id); p.talismanes = l; pintarTalismanes(); cambiar(); dialogo.close(); },
      quitar: () => { p.talismanes.splice(i, 1); pintarTalismanes(); cambiar(); dialogo.close(); },
    }));
  });

  // ---------- auras oscuras del Doomcaller (`KitData.WYRM_AURAS`) ----------
  const catAuras = () => cat?.auras || { huecos: [], auras: [] };
  const aura = (id) => catAuras().auras.find((a) => a.id === id);
  // `Sim.aura_level` = `stone_level_for(nivel)`: a nivel 40 o 70 ya es 20.
  const nivelAura = () => { const n = parseInt(p.nivel, 10) || 1; return n <= 1 ? 1 : Math.min(20, 1 + Math.floor(((n - 1) * 19 + 8) / 9)); };
  const textoAura = (a) => a.descripcion.replace(/\{(\w+)\}/g, (_, k) => {
    const t = a.tok?.[k];
    if (!t) return k;
    const v = Number(t[0]) + Number(t[1]) * (nivelAura() - 1);
    return t[2] === "%" ? `${num(v / 100, v % 100 ? 1 : 0)} %` : num(v);
  });
  // Como `Motor.auras_efectivas`: huecos que se abren a nivel 5, 10 y 20; sin elegir, se rellenan en el orden del juego.
  function aurasEfectivas() {
    const { huecos, auras } = catAuras();
    const disponibles = auras.filter((a) => p.nivel >= a.nivel).map((a) => a.id);
    const elegidas = (p.auras || []).some(Boolean) ? p.auras : disponibles;
    const out = [];
    huecos.forEach((nv, i) => {
      const id = elegidas[i] || "";
      out.push(p.nivel >= nv && disponibles.includes(id) && !out.includes(id) ? id : "");
    });
    return out;
  }
  function pintarAuras() {
    const caja = $("pl-auras");
    const { huecos, auras } = catAuras();
    const titulo = $("t-auras");
    const ver = Boolean(caja) && p.clase === "doomcaller" && auras.length > 0;
    if (titulo) titulo.hidden = !ver;
    if (!ver) { if (caja) { caja.hidden = true; caja.innerHTML = ""; } return; }
    caja.hidden = false;
    const ef = aurasEfectivas();
    caja.innerHTML = `<div class="pl-auras-huecos">${huecos.map((nv, i) => {
        if (p.nivel < nv) return `<div class="pl-aura-hueco"><span class="pl-hueco cerrado" role="img" aria-label="${esc(_tr(`Aura ${i + 1}: se abre a nivel ${nv}`, `Aura ${i + 1}: unlocks at level ${nv}`))}" title="${esc(_tr(`Se abre a nivel ${nv}`, `Unlocks at level ${nv}`))}"><span aria-hidden="true">🔒</span><small>${nv}</small></span><small>${esc(_tr(`Nivel ${nv}`, `Level ${nv}`))}</small></div>`;
        const a = aura(ef[i]);
        return `<div class="pl-aura-hueco"><button type="button" class="pl-hueco pl-aura" data-aura="${i}" style="--aura:${a ? a.color : "transparent"}"
          title="${esc(a ? `${a.nombre}: ${textoAura(a)}` : _tr("Hueco vacío", "Empty slot"))}" aria-label="Aura ${i + 1}: ${esc(a ? a.nombre : _tr("vacía", "empty"))}. ${esc(_tr("Cambiar", "Change"))}">${a ? img(a.icono) : '<span class="pl-hueco-texto">+</span>'}</button>
          <small>${esc(a ? a.nombre.replace(/ Aura$/, "") : _tr("Vacía", "Empty"))}</small></div>`;
      }).join("")}</div>`;
  }
  $("pl-auras")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-aura]");
    if (!b) return;
    const i = Number(b.dataset.aura);
    const poner = (id) => { const l = aurasEfectivas().map((x) => (x === id ? "" : x)); l[i] = id; p.auras = l; pintarAuras(); cambiar(); dialogo.close(); };
    abrirDialogo(_tr(`Aura oscura ${i + 1}`, `Dark aura ${i + 1}`), (caja) => selector(caja, {
      opciones: catAuras().auras.filter((a) => p.nivel >= a.nivel).map((a) => ({ id: a.id, nombre: a.nombre, icono: a.icono, rareza: 3, desc: textoAura(a) })),
      actual: aurasEfectivas()[i],
      alElegir: poner,
      quitar: () => poner(""),
    }));
  });

  // ---------- elixir: uno activo a la vez (`Defs.ELIXIRS`), desde nivel 10 ----------
  const elixir = (id) => (cat?.consumibles?.elixires || []).find((e) => e.id === id);
  function pintarConsumibles() {
    const caja = $("pl-consumibles");
    const c = cat?.consumibles;
    if (!caja || !c) return;
    if ((parseInt(p.nivel, 10) || 1) < c.nivel_min) {
      caja.innerHTML = `<span class="pl-hueco cerrado" role="img" aria-label="${esc(_tr(`Elixir: se abre a nivel ${c.nivel_min}`, `Elixir: unlocks at level ${c.nivel_min}`))}" title="${esc(_tr(`Se abre a nivel ${c.nivel_min}`, `Unlocks at level ${c.nivel_min}`))}"><span aria-hidden="true">🔒</span><small>${c.nivel_min}</small></span>`;
      return;
    }
    const e = elixir(p.elixir);
    caja.innerHTML = `<button type="button" class="pl-hueco pl-elixir" data-elixir style="--rar:${e ? e.color : "var(--linea)"}"
      title="${esc(e ? `${e.nombre}: ${e.descripcion}` : _tr("Sin elixir", "No elixir"))}" aria-label="${esc(_tr("Elixir", "Elixir"))}: ${esc(e ? e.nombre : _tr("ninguno", "none"))}. ${esc(_tr("Cambiar", "Change"))}">${e ? img(e.icono) : `<span class="pl-hueco-texto">${esc(_tr("Elixir", "Elixir"))}</span>`}</button>`;
  }
  $("pl-consumibles")?.addEventListener("click", (ev) => {
    if (!ev.target.closest("[data-elixir]")) return;
    const grupos = { battle: _tr("Combate", "Battle"), ward: _tr("Protección", "Ward"), fortune: _tr("Fortuna", "Fortune") };
    abrirDialogo(_tr("Elixir (uno activo)", "Elixir (one active)"), (caja) => selector(caja, {
      opciones: (cat.consumibles.elixires || []).map((e) => ({ id: e.id, nombre: e.nombre, icono: e.icono, rareza: 3, desc: e.descripcion, etiqueta: grupos[e.grupo] || "" })),
      actual: p.elixir,
      alElegir: (id) => { p.elixir = id; pintarConsumibles(); cambiar(); dialogo.close(); },
      quitar: () => { p.elixir = ""; pintarConsumibles(); cambiar(); dialogo.close(); },
    }));
  });

  // ---------- habilidades ----------
  const habilidad = (id) => cat.habilidades.find((h) => h.id === id);
  const apoyo = (id) => cat.apoyos.find((a) => a.id === id);
  // Como `Sim.weapon_fits`: una piedra solo se engasta si el arma equipada está entre sus armas. Sin arma, no se filtra.
  const armaEquipada = () => (vacio("weapon", p.equipo.weapon) ? "" : tipoArma(p.equipo.weapon));
  const encajaArma = (h, arma = armaEquipada()) => !h || !arma || !h.armas?.length || h.armas.includes(arma);
  const nombresArmas = (h) => (h.armas || []).filter((a) => O().armas[a]).map((a) => O().armas[a].toLowerCase()).join(" o ");
  function pintarHabilidades() {
    while (p.habilidades.length < 4) p.habilidades.push({ id: "", nivel: 1 });
    const arma = armaEquipada();
    $("pl-habilidades").innerHTML = TIPOS_CASILLA.map((tipo, i) => {
      const c = p.habilidades[i], h = habilidad(c.id), a = apoyo(c.apoyo);
      const uso = ultimo?.habilidades.find((x) => x.id === c.id);
      const malArma = h && !encajaArma(h, arma);
      return `<article class="pl-habilidad${malArma ? " mal-arma" : ""}" aria-label="${NOMBRE_TIPO[tipo]}: ${esc(h?.nombre || _tr("vacía", "empty"))}">
        <button type="button" class="pl-hab-icono" data-habilidad="${i}" data-tip="habilidad:${i}" aria-label="${_tr("Cambiar", "Change")} ${NOMBRE_TIPO[tipo]}: ${esc(h?.nombre || _tr("vacía", "empty"))}">${img(h?.icono)}</button>
        <div class="pl-hab-texto" data-tip="habilidad:${i}"><small>${NOMBRE_TIPO[tipo]}</small><b>${esc(h?.nombre || _tr("Vacía", "Empty"))}</b>
          ${malArma ? `<small class="pl-hab-aviso">${_tr(`Solo con ${esc(nombresArmas(h))}: no se puede usar con ${esc((O().armas[arma] || arma).toLowerCase())}`, `Only with ${esc(nombresArmas(h))}: cannot be used with ${esc((O().armas[arma] || arma).toLowerCase())}`)}</small>` : ""}
          ${uso ? `<small title="${_tr(`Daño por uso: ${num(uso.dano)} · ${uso.usos} usos en 100 s`, `Damage per use: ${num(uso.dano)} · ${uso.usos} uses in 100 s`)}">${numCorto(uso.dano)} × ${uso.usos} ${_tr("usos", "uses")}</small>` : ""}</div>
        <label class="pl-hab-nivel">${_tr("Nivel", "Level")} <input class="numero" type="number" min="1" max="20" data-nivel="${i}" value="${c.nivel || 1}" aria-label="${_tr("Nivel de la piedra de", "Stone level of")} ${esc(h?.nombre || NOMBRE_TIPO[tipo])}"></label>
        ${h?.apoyos?.length ? `<button type="button" class="pl-apoyo${a ? " puesta" : ""}" data-apoyo="${i}" data-tip="apoyo:${i}" aria-label="${_tr("Piedra de apoyo", "Support stone")}: ${esc(a ? a.nombre : _tr("ninguna", "none"))}. ${_tr("Cambiar", "Change")}">${a ? img(a.icono) : "+"}</button>` : ""}
      </article>`;
    }).join("");
  }
  $("pl-habilidades").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.habilidad !== undefined) {
      const i = Number(b.dataset.habilidad), tipo = TIPOS_CASILLA[i];
      abrirDialogo(NOMBRE_TIPO[tipo], (caja) => selector(caja, {
        opciones: cat.habilidades.filter((h) => h.tipo === tipo && encajaArma(h)).map((h) => ({
          id: h.id, nombre: h.nombre, icono: h.icono, rareza: 2, desc: h.descripcion,
          etiqueta: `${_tr("nivel", "level")} ${h.nivel}${h.armas?.length && Object.keys(O().armas).some((x) => !h.armas.includes(x)) ? ` · ${_tr("solo", "only")} ${nombresArmas(h)}` : ""}`,
        })),
        actual: p.habilidades[i].id,
        alElegir: (id) => { p.habilidades[i] = { id, nivel: p.habilidades[i].nivel || 1 }; pintarHabilidades(); cambiar(); dialogo.close(); },
        quitar: () => { p.habilidades[i] = { id: "", nivel: 1 }; pintarHabilidades(); cambiar(); dialogo.close(); },
      }));
    } else if (b.dataset.apoyo !== undefined) {
      const i = Number(b.dataset.apoyo), h = habilidad(p.habilidades[i].id);
      abrirDialogo(_tr(`Piedra de apoyo de ${h.nombre}`, `Support stone for ${h.nombre}`), (caja) => selector(caja, {
        opciones: h.apoyos.map(apoyo).filter(Boolean).map((a) => ({ id: a.id, nombre: a.nombre.split(": ").pop(), icono: a.icono, rareza: 3, desc: a.descripcion })),
        actual: p.habilidades[i].apoyo, peticion: { tipo: "apoyo", indice: i },
        alElegir: (id) => { p.habilidades[i].apoyo = id; p.habilidades[i].nivel_apoyo = 1; pintarHabilidades(); cambiar(); dialogo.close(); },
        quitar: () => { delete p.habilidades[i].apoyo; pintarHabilidades(); cambiar(); dialogo.close(); },
      }));
    }
  });
  $("pl-habilidades").addEventListener("change", (e) => {
    const i = e.target.dataset.nivel;
    if (i === undefined) return;
    p.habilidades[Number(i)].nivel = Math.max(1, Math.min(20, parseInt(e.target.value, 10) || 1));
    cambiar();
  });

  // ---------- talentos: ascendencia y cuatro casillas, como en el juego ----------
  const REQ_CASILLA = [0, 15, 30, 50]; // `Defs.STAR_SLOT_REQ`
  let pestana = 1, eligiendo = false;
  const tablero = (id) => cat.tableros.find((t) => t.id === id);
  const normales = (t) => t.nodos.filter((n) => !n.especial);
  const puntos = (t) => (t ? normales(t).reduce((s, n) => s + (parseInt(p.talentos[n.id], 10) || 0), 0) : 0);
  const gastados = () => cat.tableros.reduce((s, t) => s + puntos(t), 0);
  // Un punto por nivel; los nodos especiales no cuestan.
  const libres = () => (parseInt(p.nivel, 10) || 0) - gastados();
  const especialesPermitidos = (t) => (puntos(t) >= 15 ? 1 : 0) + (t.principal && puntos(t) >= 30 ? 1 : 0);
  const especialesUsados = (t) => t.nodos.filter((n) => n.especial && p.talentos[n.id]).length;
  // `Sim.star_slot_have` / `star_slot_open`: la casilla 2 mira los puntos del tablero principal; la 3 y la 4, el total sin los suyos.
  const tiene = (i) => (i === 1 ? puntos(tablero(p.casillas_talento[0])) : gastados() - puntos(tablero(p.casillas_talento[i])));
  const abierta = (i) => i <= 0 || tiene(i) >= REQ_CASILLA[i];
  const antesDeFila = (t, fila) => normales(t).filter((n) => n.fila < fila).reduce((s, n) => s + (p.talentos[n.id] || 0), 0);

  function prepararCasillas() {
    // Builds antiguas sin casillas: el tablero principal con puntos va a la 1 y los subtableros, en orden, a las demás.
    if (!Array.isArray(p.casillas_talento) || p.casillas_talento.length !== 4) {
      const usados = cat.tableros.filter((t) => t.nodos.some((n) => p.talentos[n.id]));
      const subs = usados.filter((t) => !t.principal).map((t) => t.id);
      p.casillas_talento = [usados.find((t) => t.principal)?.id || "", ...subs, "", "", ""].slice(0, 4);
    }
  }
  function quitarTablero(i) {
    const t = tablero(p.casillas_talento[i]);
    if (t) for (const n of t.nodos) delete p.talentos[n.id];
    p.casillas_talento[i] = "";
  }
  function tableroValido(t) {
    return t.puntos_por_fila.every((req, fila) => !normales(t).some((n) => n.fila === fila && p.talentos[n.id]) || antesDeFila(t, fila) >= req)
      && especialesUsados(t) <= especialesPermitidos(t);
  }

  const cenitGastados = () => Object.values(p.cenit || {}).reduce((s, v) => s + (parseInt(v, 10) || 0), 0);
  let seccionCentral = "talentos"; // "ascendencia" | "talentos" | "cenit" | "cubo"
  let cenitPaso = 1;

  function resumenTalentosHtml() {
    const puestos = gastados(), lib = libres();
    const estadoPend = lib >= 0
      ? `${_tr("Pendientes", "Unspent")}: <b${lib > 0 ? ' class="pl-pend"' : ""}>${lib}</b>`
      : `${_tr("Exceso", "Over")}: <b class="pl-exceso">${-lib}</b>`;
    return `<span class="pl-libres">${_tr("Puestos", "Spent")}: <b>${puestos}</b> / ${p.nivel} · ${estadoPend}</span>`;
  }

  function pintarTalentos() { pintarPestanas(); pintarPanel(); }
  function pintarPestanas() {
    const a = cat.ascendencias.find((x) => x.id === p.ascendencia);
    const ascTotal = NIVELES_ASC.filter((n) => p.nivel >= n).length;
    const ascUsados = (p.nodos_ascendencia || []).length;
    const ascPend = Math.max(0, ascTotal - ascUsados);
    const pgTot = Math.max(0, parseInt(p.cenit_nivel, 10) || 0);
    const pgGast = cenitGastados();
    const nCubo = (p.cubo || []).length;
    const ptsTal = gastados();
    const libTal = libres();
    const pendTal = Math.max(0, libTal);
    const secEl = $("pl-secciones");
    if (secEl) {
      secEl.innerHTML = [
        `<button type="button" role="tab" id="pl-sec-ascendencia" data-seccion="ascendencia" aria-selected="${seccionCentral === "ascendencia"}" aria-controls="pl-panel" tabindex="${seccionCentral === "ascendencia" ? 0 : -1}" style="--c:#${a?.color || "a2abcf"}" title="${esc(a ? a.nombre : _tr("Sin ascendencia", "No ascendancy"))} · ${ascUsados}/${ascTotal}"><b>${_tr("Ascendencia")}</b><span${ascPend > 0 ? ' class="pl-pend"' : ""}>${ascUsados}/${ascTotal}</span></button>`,
        `<button type="button" role="tab" id="pl-sec-talentos" data-seccion="talentos" aria-selected="${seccionCentral === "talentos"}" aria-controls="pl-panel" tabindex="${seccionCentral === "talentos" ? 0 : -1}" style="--c:var(--oro)" title="${ptsTal}/${p.nivel}"><b>${_tr("Talentos")}</b><span${libTal < 0 ? ' class="pl-exceso"' : pendTal > 0 ? ' class="pl-pend"' : ""}>${ptsTal}/${p.nivel}</span></button>`,
        `<button type="button" role="tab" id="pl-sec-cenit" data-seccion="cenit" aria-selected="${seccionCentral === "cenit"}" aria-controls="pl-panel" tabindex="${seccionCentral === "cenit" ? 0 : -1}" style="--c:#72c7ff" title="${pgGast}/${pgTot}"><b>✦ ${_tr("Cénit")}</b><span>${pgTot ? `${pgGast}/${pgTot}` : "0"}</span></button>`,
        `<button type="button" role="tab" id="pl-sec-cubo" data-seccion="cubo" aria-selected="${seccionCentral === "cubo"}" aria-controls="pl-panel" tabindex="${seccionCentral === "cubo" ? 0 : -1}" style="--c:#c78dff" title="${nCubo}/30"><b>❖ ${_tr("El Cubo")}</b><span>${nCubo}/30</span></button>`,
      ].join("");
    }
    const pestEl = $("pl-pestanas");
    pestEl.hidden = seccionCentral !== "talentos";
    if (seccionCentral === "talentos") {
      if (pestana < 1 || pestana > 4) pestana = 1;
      const fichas = [];
      for (let i = 0; i < 4; i++) {
        const t = tablero(p.casillas_talento[i]), cerrada = !abierta(i);
        const etiqueta = t ? `${i === 0 ? `<span aria-label="${_tr("Principal", "Main")}">♛</span> ` : ""}${esc(t.nombre)}` : `${_tr("Casilla", "Slot")} ${i + 1}`;
        const cifra = t ? puntos(t) : cerrada ? `${tiene(i)}/${REQ_CASILLA[i]}` : "";
        fichas.push(`<button type="button" role="tab" id="pl-tab-${i + 1}" data-pestana="${i + 1}" aria-selected="${pestana === i + 1}" aria-controls="pl-panel" tabindex="${pestana === i + 1 ? 0 : -1}"
          class="${cerrada && !t ? "cerrada" : ""}" style="--c:#${t?.color || "a2abcf"}"><b>${etiqueta}</b>${cifra !== "" ? `<span>${cifra}</span>` : ""}</button>`);
      }
      pestEl.innerHTML = fichas.join("");
      $("pl-panel").setAttribute("aria-labelledby", `pl-tab-${pestana}`);
    } else {
      $("pl-panel").setAttribute("aria-labelledby", `pl-sec-${seccionCentral}`);
    }
  }
  $("pl-secciones")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-seccion]");
    if (b) { seccionCentral = b.dataset.seccion; eligiendo = false; pintarTalentos(); }
  });
  $("pl-secciones")?.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const orden = ["ascendencia", "talentos", "cenit", "cubo"];
    const i = orden.indexOf(seccionCentral);
    seccionCentral = e.key === "Home" ? orden[0] : e.key === "End" ? orden[3] : orden[(i + (e.key === "ArrowRight" ? 1 : 3)) % 4];
    eligiendo = false; pintarTalentos(); $(`pl-sec-${seccionCentral}`)?.focus();
  });
  $("pl-pestanas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pestana]");
    if (b) { pestana = Number(b.dataset.pestana); eligiendo = false; pintarTalentos(); }
  });
  $("pl-pestanas").addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    pestana = e.key === "Home" ? 1 : e.key === "End" ? 4 : e.key === "ArrowRight" ? (pestana % 4) + 1 : ((pestana + 2) % 4) + 1;
    eligiendo = false; pintarTalentos(); $(`pl-tab-${pestana}`)?.focus();
  });

  function pintarCenit() {
    const meta = cat.cenit || { categorias: [], nodos: [] };
    p.cenit_nivel = Math.max(0, parseInt(p.cenit_nivel, 10) || 0);
    p.cenit ||= {};
    const gastados = cenitGastados();
    const libres = Math.max(0, p.cenit_nivel - gastados);
    const fmtValorPg = (nd, pts) => {
      const total = pts * nd.per;
      if (!nd.pct) return `+${num(total)}`;
      const val = total / 100;
      const dec = total % 100 === 0 ? 0 : (total % 10 === 0 ? 1 : 2);
      return `+${num(val, dec)} %`;
    };
    const bloqueCat = (cid, titulo) => {
      const filas = (meta.nodos || []).filter((n) => n.cat === cid).map((nd) => {
        const act = parseInt(p.cenit[nd.clave], 10) || 0;
        const tope = nd.max > 0 ? nd.max : null;
        const lleno = tope !== null && act >= tope;
        return `<div class="pl-pg-fila">
          <span class="pl-pg-nom">${esc(nd.nombre)}</span>
          <b class="pl-pg-val">${fmtValorPg(nd, act)}</b>
          <span class="pl-pg-pts">${act}${tope !== null ? `/${tope}` : ""}</span>
          <div class="pl-pg-btns">
            <button type="button" class="secundario" data-pg-k="${nd.clave}" data-pg-sign="-1" title="${_tr(`Restar ${cenitPaso} (Mayús+clic: −10)`, `Subtract ${cenitPaso} (Shift+click: −10)`)}" aria-label="${_tr(`Quitar ${cenitPaso} a`, `Remove ${cenitPaso} from`)} ${esc(nd.nombre)}"${act <= 0 ? " disabled" : ""}>−</button>
            <button type="button" data-pg-k="${nd.clave}" data-pg-sign="1" title="${_tr(`Sumar ${cenitPaso} (Mayús+clic: +10)`, `Add ${cenitPaso} (Shift+click: +10)`)}" aria-label="${_tr(`Añadir ${cenitPaso} a`, `Add ${cenitPaso} to`)} ${esc(nd.nombre)}"${libres <= 0 || lleno ? " disabled" : ""}>+</button>
          </div>
        </div>`;
      }).join("");
      return `<section class="pl-pg-grupo"><h4>${esc(titulo)}</h4>${filas}</section>`;
    };
    const pasosHtml = [1, 5, 10].map((v) => `<button type="button" class="${cenitPaso === v ? "" : "secundario"}" data-pg-paso="${v}" aria-pressed="${cenitPaso === v}">×${v}</button>`).join("");
    const avisoNv = p.nivel < 70
      ? `<p class="pl-nota">${_tr("En el juego el Cénit se desbloquea al llegar a nivel 70 (puedes simularlo aquí igualmente).", "In the game Zenith unlocks at level 70 (you can still simulate it here).")}</p>` : "";
    $("pl-panel").innerHTML = `<div class="pl-prog-cab">
        <label class="pl-prog-nv">${_tr("Nivel de Cénit", "Zenith level")}
          <input class="numero" type="number" min="0" max="2000" value="${p.cenit_nivel}" data-pg-nivel>
        </label>
        <div class="pl-pg-pasos" role="group" aria-label="${_tr("Paso al sumar o restar puntos", "Step when adding or removing points")}"><span>${_tr("Paso", "Step")}</span>${pasosHtml}</div>
        <span class="pl-libres">${_tr("Libres", "Free")}: <b>${libres}</b> · ${_tr("Gastados", "Spent")}: <b>${gastados}</b></span>
        <div class="pl-prog-acc">
          <button type="button" class="secundario" data-pg-reset${gastados <= 0 ? " disabled" : ""}>${_tr("Restablecer", "Reset")}</button>
        </div>
      </div>
      ${avisoNv}
      <div class="pl-pg-cols">
        <div class="pl-pg-col">${bloqueCat("core", _tr("Núcleo", "Core"))}${bloqueCat("offense", _tr("Ataque", "Offense"))}</div>
        <div class="pl-pg-col">${bloqueCat("defense", _tr("Defensa", "Defense"))}${bloqueCat("utility", _tr("Utilidad", "Utility"))}</div>
      </div>`;
  }

  function textoCuboEntrada(ent, metaCubo) {
    if (!ent) return _tr("Vacío", "Empty");
    if (ent.b) {
      const t = talisman(ent.b);
      return `${_tr("Amuleto", "Charm")}: ${t ? t.nombre : ent.b}`;
    }
    if (ent.k) return `${textoLinea(ent.k, ent.v)} (T${ent.t ?? 5})`;
    return _tr("Sin definir", "Not set");
  }

  function entradaDefectoCubo(etapaNum) {
    const meta = cat.cubo || { etapas: [], pool_stats: [] };
    const info = meta.etapas?.[etapaNum - 1];
    if (info?.amuleto_rar) {
      const rarReq = info.amuleto_rar;
      const rarsOk = rarReq < 0 ? [4, 5] : [rarReq];
      const usados = new Set([...(p.talismanes || []), ...(p.cubo || []).map((x) => x?.b).filter(Boolean)]);
      const cand = (cat.talismanes || []).find((t) => rarsOk.includes(t.rareza) && !usados.has(t.id))
        || (cat.talismanes || []).find((t) => rarsOk.includes(t.rareza));
      return { b: cand?.id || "", r: cand?.rareza || rarsOk[0] };
    }
    const stat0 = meta.pool_stats?.[0] || { k: "int", p: "main" };
    const t0 = info?.tiers?.[0] ?? 5;
    const rango = info?.rangos?.[stat0.p]?.[String(t0)] || [1, 1];
    return { k: stat0.k, p: stat0.p, v: rango[1], t: t0 };
  }

  function ajustarNivelCubo(nuevoNivel) {
    const n = Math.max(0, Math.min(30, parseInt(nuevoNivel, 10) || 0));
    p.cubo = Array.isArray(p.cubo) ? p.cubo.slice(0, 30) : [];
    while (p.cubo.length < n) p.cubo.push(entradaDefectoCubo(p.cubo.length + 1));
    if (p.cubo.length > n) p.cubo = p.cubo.slice(0, n);
    cuboSel = Math.max(1, Math.min(30, cuboSel));
  }

  function pintarCubo() {
    const meta = cat.cubo || { niveles: 30, niveles_amuleto: { "10": 2, "20": 3, "30": -1 }, pool_stats: [], etapas: [] };
    p.cubo = Array.isArray(p.cubo) ? p.cubo : [];
    const nAct = p.cubo.length;
    cuboSel = Math.max(1, Math.min(meta.niveles || 30, cuboSel));

    const casillas = Array.from({ length: meta.niveles || 30 }, (_, idx) => {
      const nv = idx + 1;
      const info = meta.etapas?.[idx];
      const esAm = Boolean(info?.amuleto_rar);
      const ent = p.cubo[idx];
      const abierto = idx < nAct;
      const sig = idx === nAct;
      const badge = abierto
        ? (esAm ? "◆" : `T${ent?.t ?? 5}`)
        : (esAm ? "◇" : sig ? "+" : "");
      const cls = [
        "pl-cubo-celda",
        abierto ? "abierta" : "cerrada",
        esAm ? "amuleto" : "",
        nv === cuboSel ? "activa" : "",
        abierto && !esAm ? `t${ent?.t ?? 5}` : "",
      ].filter(Boolean).join(" ");
      const tit = abierto ? `${_tr("Nivel", "Level")} ${nv}: ${textoCuboEntrada(ent, meta)}` : _tr(`Nivel ${nv} (cerrado)`, `Level ${nv} (locked)`);
      return `<button type="button" class="${cls}" data-cubo-sel="${nv}" title="${esc(tit)}" aria-pressed="${nv === cuboSel}">
        <span class="pl-cubo-n">${nv}</span><b>${badge}</b></button>`;
    }).join("");

    const infoSel = meta.etapas?.[cuboSel - 1];
    const entSel = cuboSel <= nAct ? p.cubo[cuboSel - 1] : null;
    let editorHtml = "";
    if (!entSel) {
      const tiersTxt = infoSel?.amuleto_rar
        ? (infoSel.amuleto_rar < 0 ? _tr("Amuleto Mítico o Primigenio", "Mythic or Primal charm") : `${_tr("Amuleto", "Charm")} ${O().rarezas[infoSel.amuleto_rar] || ""}`)
        : `${_tr("Tiers posibles", "Possible tiers")}: ${(infoSel?.tiers || [5]).map((t) => `T${t}`).join(", ")} (${_tr("Nv. obj.", "iLvl")} ${infoSel?.il || 100})`;
      editorHtml = `<div class="pl-cubo-ed cerrado">
        <div>
          <h4>${_tr(`Nivel ${cuboSel} cerrado`, `Level ${cuboSel} locked`)}</h4>
          <p class="pl-nota">${esc(tiersTxt)}. ${_tr("Desbloquea hasta este nivel para configurarlo en la build.", "Unlock up to this level to set it up in the build.")}</p>
        </div>
        <button type="button" data-cubo-desb="${cuboSel}">${_tr(`Desbloquear hasta nivel ${cuboSel}`, `Unlock up to level ${cuboSel}`)}</button>
      </div>`;
    } else if (infoSel?.amuleto_rar) {
      const rarReq = infoSel.amuleto_rar;
      const rarsOk = rarReq < 0 ? [4, 5] : [rarReq];
      const listaTal = (cat.talismanes || []).filter((t) => rarsOk.includes(t.rareza));
      const actualB = entSel.b || "";
      const selTal = talisman(actualB);
      const repetido = actualB && ((p.talismanes || []).includes(actualB)
        || p.cubo.some((x, i) => i !== cuboSel - 1 && x?.b === actualB));
      editorHtml = `<div class="pl-cubo-ed">
        <div class="pl-cubo-ed-cab">
          <h4>${_tr("Nivel", "Level")} ${cuboSel} · ${_tr("Efecto de amuleto", "Charm effect")} (${rarReq < 0 ? _tr("Mítico / Primigenio", "Mythic / Primal") : O().rarezas[rarReq]})</h4>
          ${repetido ? `<span class="pl-error">${_tr("Repetido con otro talismán (solo cuenta una vez)", "Duplicate of another blessing (only counts once)")}</span>` : ""}
        </div>
        <div class="pl-cubo-ed-campos">
          <label class="pl-gen-ancho">${_tr("Amuleto", "Charm")}
            <select data-cubo-amuleto>
              <option value="">${_tr("Sin seleccionar", "None selected")}</option>
              ${listaTal.map((t) => `<option value="${esc(t.id)}"${t.id === actualB ? " selected" : ""}>${esc(t.nombre)} (${esc(O().rarezas[t.rareza])})</option>`).join("")}
            </select>
          </label>
        </div>
        ${selTal ? `<p class="pl-nota">${esc(selTal.descripcion)}</p>` : ""}
      </div>`;
    } else {
      const poolStats = meta.pool_stats || [];
      const itemAct = poolStats.find((x) => x.k === entSel.k) || poolStats[0];
      const pkAct = entSel.p || itemAct?.p || "main";
      const tiersOk = infoSel?.tiers || [5];
      const tierAct = tiersOk.includes(Number(entSel.t)) ? Number(entSel.t) : tiersOk[0];
      const rango = infoSel?.rangos?.[pkAct]?.[String(tierAct)] || [1, 1];
      const pctStat = Boolean(itemAct?.pct);
      const valMostrado = pctStat ? Math.round((Number(entSel.v) || 0) / 100) : (Number(entSel.v) || 0);
      const loMost = pctStat ? Math.round(rango[0] / 100) : rango[0];
      const hiMost = pctStat ? Math.round(rango[1] / 100) : rango[1];
      const sufU = pctStat ? " %" : "";
      editorHtml = `<div class="pl-cubo-ed">
        <div class="pl-cubo-ed-cab">
          <h4>${_tr(`Nivel ${cuboSel} de ${meta.niveles} · Estadística`, `Level ${cuboSel} of ${meta.niveles} · Stat`)} (iLvl ${infoSel?.il || 100})</h4>
          <span class="pl-nota">${_tr("Rango", "Range")} T${tierAct}: ${loMost === hiMost ? `${hiMost}${sufU}` : `${loMost}–${hiMost}${sufU}`}</span>
        </div>
        <div class="pl-cubo-ed-campos">
          <label>${_tr("Estadística", "Stat")}
            <select data-cubo-stat>
              ${poolStats.map((x) => `<option value="${esc(x.k)}" data-pk="${esc(x.p)}"${x.k === entSel.k ? " selected" : ""}>${esc(textoLinea(x.k, x.pct ? 100 : 1).replace(/\+?\d+[.,]?\d*\s*%?\s*/, ""))}</option>`).join("")}
            </select>
          </label>
          <label>Tier
            <select data-cubo-tier>
              ${tiersOk.map((t) => `<option value="${t}"${t === tierAct ? " selected" : ""}>T${t}${t === 0 ? ` · ${_tr("Mayor", "Highest")}` : ""}</option>`).join("")}
            </select>
          </label>
          <label>${_tr("Valor", "Value")}${sufU ? " (%)" : ""}
            <div class="pl-cubo-val-wrap">
              <input class="numero" type="number" value="${valMostrado}" data-cubo-val data-pct="${pctStat ? "1" : "0"}">
              <button type="button" class="secundario" data-cubo-max="${rango[1]}">${_tr("Máx", "Max")}</button>
            </div>
          </label>
        </div>
      </div>`;
    }

    const resumenLista = nAct
      ? `<details class="pl-gen-av pl-cubo-resumen"><summary>${_tr(`Resumen de los ${nAct} niveles activos`, `Summary of the ${nAct} active levels`)}</summary>
          <ul class="pl-cubo-lista">${p.cubo.map((e, i) => `<li><b>${_tr("Nv.", "Lv.")} ${i + 1}:</b> ${esc(textoCuboEntrada(e, meta))}</li>`).join("")}</ul>
        </details>` : "";

    $("pl-panel").innerHTML = `<div class="pl-prog-cab">
        <label class="pl-prog-nv">${_tr("Nivel del Cubo", "Cube level")}
          <div class="pl-cubo-nv-ctrl">
            <button type="button" class="secundario" data-cubo-nv-d="-1"${nAct <= 0 ? " disabled" : ""}>−</button>
            <input class="numero" type="number" min="0" max="60" value="${nAct}" data-cubo-nv>
            <button type="button" data-cubo-nv-d="1"${nAct >= 30 ? " disabled" : ""}>+</button>
          </div>
        </label>
        <div class="pl-prog-acc">
          <button type="button" class="secundario" data-cubo-vaciar${nAct <= 0 ? " disabled" : ""}>${_tr("Vaciar", "Clear")}</button>
        </div>
      </div>
      <div class="pl-cubo-grid" role="group" aria-label="${_tr("Niveles del Cubo del 1 al 30", "Cube levels 1 to 30")}">${casillas}</div>
      ${editorHtml}
      ${resumenLista}`;
  }

  function pintarPanel() {
    if (seccionCentral === "ascendencia") { pintarAscendencia(); return; }
    if (seccionCentral === "cenit") { pintarCenit(); return; }
    if (seccionCentral === "cubo") { pintarCubo(); return; }
    if (pestana < 1 || pestana > 4) pestana = 1;
    const i = pestana - 1, t = tablero(p.casillas_talento[i]);
    if (!t && !abierta(i)) {
      const have = tiene(i), need = REQ_CASILLA[i];
      const que = i === 1 ? _tr("puntos en el tablero de la casilla 1", "points in the slot 1 board") : _tr("puntos en total (sin contar esta casilla)", "points in total (not counting this slot)");
      $("pl-panel").innerHTML = `<div class="pl-cerrada"><span class="pl-candado" aria-hidden="true">🔒</span><h3>${_tr("Casilla cerrada", "Slot locked")}</h3>
        <p class="pl-cifra">${have} / ${need}</p><meter min="0" max="${need}" value="${have}" aria-label="${have} ${_tr("de", "of")} ${need} ${que}"></meter>
        <p class="pl-nota">${_tr(`Se abre cuando hayas gastado ${need} ${que}.`, `Unlocks once you have spent ${need} ${que}.`)}</p></div>
        <p class="pl-pie-tablero">${resumenTalentosHtml()}</p>`;
    } else if (!t || eligiendo) pintarEleccion(i);
    else pintarTablero(i, t);
  }

  // Elegir tablero: la casilla 1 lleva un tablero principal; la 2 a la 4, cualquier subtablero.
  function pintarEleccion(i) {
    const principal = i === 0;
    const grupos = cat.tableros.filter((t) => t.principal).map((m) => ({ m, subs: cat.tableros.filter((t) => !t.principal && t.constelacion === m.constelacion) }));
    const icono = (t) => normales(t).find((n) => n.notable)?.icono || t.nodos[0]?.icono;
    const tarjeta = (t) => {
      const ocupada = p.casillas_talento.includes(t.id) && p.casillas_talento[i] !== t.id;
      return `<button type="button" class="pl-tarjeta-tablero" data-tomar="${t.id}" style="--c:#${t.color}" ${ocupada ? 'disabled aria-describedby="pl-ocupada"' : ""}
        title="${esc(t.nodos.filter((n) => n.especial).map((n) => `${n.nombre}: ${n.descripcion}`).join("\n"))}">
        ${img(icono(t))}<b>${esc(t.nombre)}</b><small>${ocupada ? _tr("En otra casilla", "In another slot") : `${t.nodos.filter((n) => n.especial).length} ${_tr("nodos especiales", "special nodes")}`}</small></button>`;
    };
    $("pl-panel").innerHTML = `<p class="pl-nota">${principal ? _tr("Casilla 1: elige el tablero principal de una constelación. Da dos nodos especiales, a los 15 y a los 30 puntos.", "Slot 1: pick the main board of a constellation. It gives two special nodes, at 15 and 30 points.")
        : _tr(`Casilla ${i + 1}: elige cualquier subtablero de cualquier constelación. Cada uno da un nodo especial a los 15 puntos.`, `Slot ${i + 1}: pick any sub-board of any constellation. Each gives one special node at 15 points.`)}
        ${p.casillas_talento[i] ? _tr(" Cambiar de tablero devuelve sus puntos.", " Changing the board refunds its points.") : ""}</p>
      <span id="pl-ocupada" hidden>${_tr("Ya está en otra casilla", "Already in another slot")}</span>
      <div class="pl-eleccion${principal ? " principal" : ""}">${grupos.map(({ m, subs }) => `<div class="pl-constelacion" style="--c:#${m.color}">
        <h4>${esc(m.constelacion)}</h4>${principal ? tarjeta(m) : subs.map(tarjeta).join("")}</div>`).join("")}</div>
      <div class="pl-pie-tablero">${resumenTalentosHtml()}${eligiendo ? `<button type="button" class="secundario" data-cancelar>${_tr("Volver al tablero", "Back to the board")}</button>` : ""}</div>`;
  }

  function pintarTablero(i, t) {
    const pts = puntos(t), permitidos = especialesPermitidos(t), usados = especialesUsados(t);
    const marcas = t.principal ? [15, 30] : [15];
    const filas = t.puntos_por_fila.map((req, fila) => {
      const nodos = normales(t).filter((n) => n.fila === fila).sort((a, b) => a.columna - b.columna);
      const abiertaFila = antesDeFila(t, fila) >= req;
      const celda = (col) => nodos.find((n) => n.columna === col);
      const enlace = (a, b) => `<span class="pl-enlace${a && b && p.talentos[a.id] && p.talentos[b.id] ? " activo" : ""}" aria-hidden="true"></span>`;
      return `<div class="pl-fila${abiertaFila ? "" : " bloqueada"}" role="group" aria-label="${_tr(`Fila de ${req} puntos`, `${req}-point row`)}${abiertaFila ? "" : _tr(", cerrada", ", locked")}">
        <span class="pl-req${abiertaFila ? " ok" : ""}" aria-hidden="true">${req}</span>
        ${celda(0) ? nodo(celda(0)) : "<span></span>"}${enlace(celda(0), celda(1))}${celda(1) ? nodo(celda(1), true) : "<span></span>"}${enlace(celda(1), celda(2))}${celda(2) ? nodo(celda(2)) : "<span></span>"}
      </div>`;
    }).join("");
    $("pl-panel").innerHTML = `<div class="pl-tab-cab"><p class="pl-nota"><b style="color:#${t.color}">${esc(t.nombre)}</b>
        ${t.principal ? _tr("· Tablero principal: nodos especiales a los 15 y 30 puntos", "· Main board: special nodes at 15 and 30 points") : `(${esc(t.constelacion)}) · ${_tr("Subtablero: un nodo especial a los 15 puntos", "Sub-board: one special node at 15 points")}`}</p>
        <button type="button" class="secundario" data-cambiar>${_tr("Cambiar tablero", "Change board")}</button></div>
      <div class="pl-tablero-cuerpo">
        <div class="pl-filas">${filas}</div>
        <div class="pl-especiales" style="--c:#${t.color}">
          <h4>${_tr("Nodos especiales", "Special nodes")}</h4>
          <div class="pl-progreso" aria-hidden="true"><span style="width:${Math.min(100, (100 * pts) / marcas.at(-1))}%"></span>${marcas.map((m) => `<i class="${pts >= m ? "ok" : ""}" style="left:${(100 * m) / marcas.at(-1)}%">${m}</i>`).join("")}</div>
          <p class="pl-nota"><b>${_tr(`${usados} de ${marcas.length} ocupadas`, `${usados} of ${marcas.length} taken`)}</b> · ${_tr(`${pts} puntos en este tablero`, `${pts} points in this board`)}</p>
          ${t.nodos.filter((n) => n.especial).map((n) => {
            const activo = !!p.talentos[n.id], puede = activo || usados < permitidos;
            const estadoTxt = activo ? _tr("Activo", "Active") : usados < permitidos ? _tr("Clic para tomarlo", "Click to take it") : permitidos < marcas.length ? _tr(`Se abre con ${marcas[permitidos]} puntos`, `Unlocks at ${marcas[permitidos]} points`) : _tr("Casillas llenas", "Slots full");
            return `<button type="button" class="pl-especial${activo ? " abierto" : ""}" data-nodo="${n.id}" aria-pressed="${activo}" ${puede ? "" : 'aria-disabled="true"'}
              data-detalle="${esc(n.nombre)}|${esc(n.descripcion)}">${img(n.icono)}<span><b>${esc(n.nombre)}</b><small>${estadoTxt}</small></span></button>`;
          }).join("")}
          <p class="pl-detalle">${_tr("Pasa el ratón o el foco por un nodo para leerlo.", "Hover or focus a node to read it.")}</p>
        </div>
      </div>
      <p class="pl-pie-tablero">${resumenTalentosHtml()}
        <span class="pl-nota">${_tr("Clic aprende un rango; clic derecho, Mayús+clic o Retroceso lo devuelve.", "Click learns a rank; right-click, Shift+click or Backspace refunds it.")}</span></p>`;
  }
  const nodo = (n, centro = false) => {
    const r = p.talentos[n.id] || 0;
    const pips = Array.from({ length: n.rangos_max }, (_, k) => `<i class="${k < r ? "on" : ""}"></i>`).join("");
    return `<div class="pl-celda${centro ? " centro" : ""}"><button type="button" class="pl-nodo${n.notable ? " notable" : ""}${r ? " con-rango" : ""}" data-nodo="${n.id}"
      aria-label="${esc(n.nombre)}: ${_tr(`rango ${r} de ${n.rangos_max}`, `rank ${r} of ${n.rangos_max}`)}. ${esc(n.descripcion)}" data-detalle="${esc(n.nombre)} (${r}/${n.rangos_max})|${esc(n.descripcion)}">${img(n.icono)}</button>
      <span class="pl-pips" aria-hidden="true">${pips}</span>${n.notable ? `<span class="pl-nombre-notable">${esc(n.nombre)}</span>` : ""}</div>`;
  };
  function rango(id, delta) {
    const i = pestana - 1, t = tablero(p.casillas_talento[i]), n = t?.nodos.find((x) => x.id === id);
    if (!n) return;
    const antes = p.talentos[id] || 0;
    if (n.especial) {
      if (!antes && especialesUsados(t) >= especialesPermitidos(t)) { estado(especialesPermitidos(t) < (t.principal ? 2 : 1) ? _tr("Aún no tienes puntos para otro nodo especial en este tablero.", "Not enough points in this board for another special node yet.") : _tr("Ya tienes todos los nodos especiales de este tablero: quita uno para elegir otro.", "You already have every special node of this board: remove one to pick another.")); return; }
      if (antes) delete p.talentos[id]; else p.talentos[id] = 1;
    } else {
      const nuevo = Math.max(0, Math.min(n.rangos_max, antes + delta));
      if (nuevo === antes) return;
      if (delta > 0 && libres() <= 0) { estado(_tr(`No te quedan puntos: a nivel ${p.nivel} tienes ${p.nivel}.`, `No points left: at level ${p.nivel} you have ${p.nivel}.`)); return; }
      if (delta > 0 && antesDeFila(t, n.fila) < t.puntos_por_fila[n.fila]) { estado(_tr(`Esa fila pide ${t.puntos_por_fila[n.fila]} puntos en las filas de arriba.`, `That row needs ${t.puntos_por_fila[n.fila]} points in the rows above.`)); return; }
      if (nuevo) p.talentos[id] = nuevo; else delete p.talentos[id];
      const cerraria = [1, 2, 3].find((k) => p.casillas_talento[k] && !abierta(k));
      const motivo = !tableroValido(t) ? (especialesUsados(t) > especialesPermitidos(t) ? _tr("Ese punto sostiene un nodo especial: quítalo antes.", "That point supports a special node: remove it first.") : _tr("Ese punto lo necesita una fila de abajo.", "A row below needs that point."))
        : cerraria ? _tr(`Ese punto mantiene abierta la casilla ${cerraria + 1}: cambia antes su tablero.`, `That point keeps slot ${cerraria + 1} open: change its board first.`) : "";
      if (motivo) { if (antes) p.talentos[id] = antes; else delete p.talentos[id]; estado(motivo); return; }
    }
    pintarTalentos(); cambiar();
    $("pl-panel").querySelector(`[data-nodo="${id}"]`)?.focus();
  }
  $("pl-panel").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const i = pestana - 1;
    if (b.dataset.nodo) rango(b.dataset.nodo, e.shiftKey ? -1 : 1);
    else if (b.dataset.tomar) {
      if (p.casillas_talento[i]) quitarTablero(i);
      p.casillas_talento[i] = b.dataset.tomar; eligiendo = false; pintarTalentos(); cambiar();
    } else if (b.dataset.cambiar !== undefined) { eligiendo = true; pintarPanel(); }
    else if (b.dataset.cancelar !== undefined) { eligiendo = false; pintarPanel(); }
    else if (b.dataset.asc) { if (p.ascendencia !== b.dataset.asc) { p.ascendencia = b.dataset.asc; p.nodos_ascendencia = []; } pintarTalentos(); cambiar(); }
    else if (b.dataset.ascNodo) nodoAscendencia(b.dataset.ascNodo);
  });
  $("pl-panel").addEventListener("contextmenu", (e) => {
    const b = e.target.closest("[data-nodo], [data-asc-nodo]");
    if (!b) return;
    e.preventDefault();
    if (b.dataset.nodo) rango(b.dataset.nodo, -1);
    else if (p.nodos_ascendencia.includes(b.dataset.ascNodo)) nodoAscendencia(b.dataset.ascNodo);
  });
  $("pl-panel").addEventListener("keydown", (e) => {
    const b = e.target.closest("[data-nodo]");
    if (b && ["Backspace", "Delete", "-"].includes(e.key)) { e.preventDefault(); rango(b.dataset.nodo, -1); }
  });

  // ---------- ascendencia: núcleo gratis a nivel 10 y un punto a los 20, 30, 40, 55 y 70 ----------
  const NIVEL_ASC = 10;
  function pintarAscendencia() {
    const a = cat.ascendencias.find((x) => x.id === p.ascendencia);
    const total = NIVELES_ASC.filter((n) => p.nivel >= n).length, usados = p.nodos_ascendencia.length;
    const siguiente = NIVELES_ASC.find((n) => n > p.nivel);
    const elegir = `<div class="pl-asc-elegir" role="radiogroup" aria-label="${_tr("Ascendencia", "Ascendancy")}">${cat.ascendencias.map((x) => `<button type="button" role="radio" data-asc="${x.id}" aria-checked="${x.id === p.ascendencia}" style="--c:#${x.color}">${img(x.icono)}${esc(x.nombre)}</button>`).join("")}</div>`;
    if (!a) { $("pl-panel").innerHTML = `${elegir}<p class="pl-nota">${_tr(`Elige una ascendencia: se abre a nivel ${NIVEL_ASC}.`, `Pick an ascendancy: it unlocks at level ${NIVEL_ASC}.`)}</p>`; return; }
    const filas = [...new Set(a.nodos.map((n) => n.fila))].sort((x, y) => x - y);
    const ultima = filas.at(-1);
    const activo = (n) => n.fila === 0 || p.nodos_ascendencia.includes(n.id);
    const x = (n) => (n.fila === 0 ? 50 : n.columna === 0 ? 27 : 73), y = (n) => 45 + n.fila * 90;
    const lineas = a.nodos.flatMap((n) => a.nodos.filter((m) => m.fila === n.fila + 1).map((m) =>
      `<line x1="${x(n)}" y1="${y(n)}" x2="${x(m)}" y2="${y(m)}" class="${activo(n) && activo(m) ? "activa" : ""}" vector-effect="non-scaling-stroke"/>`)).join("");
    const nombresFila = ["", _tr("Nivel 1", "Tier 1"), _tr("Nivel 2", "Tier 2"), _tr("Nivel 3", "Tier 3"), _tr("Culminación", "Capstone")];
    $("pl-panel").innerHTML = `${elegir}
      <div class="pl-asc-cuerpo">
        <div class="pl-arbol" style="height:${(ultima + 1) * 90}px">
          <svg viewBox="0 0 100 ${(ultima + 1) * 90}" preserveAspectRatio="none" aria-hidden="true">${lineas}</svg>
          ${filas.filter((f) => f > 0).map((f) => `<span class="pl-arbol-fila" style="top:${y({ fila: f })}px">${nombresFila[f] || `${_tr("Nivel", "Tier")} ${f}`}</span>`).join("")}
          ${a.nodos.map((n) => `<button type="button" class="pl-asc-nodo${activo(n) ? " activo" : ""}${n.fila === 0 ? " raiz" : ""}" data-asc-nodo="${n.id}"
            style="left:${x(n)}%;top:${y(n)}px" aria-pressed="${activo(n)}" ${n.fila === 0 ? 'aria-disabled="true"' : ""}
            aria-label="${esc(n.nombre)}${n.fila === 0 ? _tr(" (núcleo, siempre activo)", " (core, always active)") : n.fila === ultima ? _tr(" (culminación: solo una)", " (capstone: only one)") : ""}: ${esc(n.descripcion)}"
            data-detalle="${esc(n.nombre)}|${esc(n.descripcion)}">${img(n.icono)}<span>${esc(n.nombre)}</span></button>`).join("")}
        </div>
        <div class="pl-especiales" style="--c:#${a.color}">
          <h4>${esc(a.nombre)}</h4>
          <p class="pl-nota">${esc(a.descripcion)}</p>
          <p class="pl-nota">${_tr("Puntos en el nivel", "Points at level")}</p>
          <div class="pl-hexes">${[NIVEL_ASC, ...NIVELES_ASC].map((n) => `<span class="${p.nivel >= n ? "ok" : ""}">${n}</span>`).join("")}</div>
          <p><b>${_tr(`Puestos: ${usados} de ${total} · Pendientes: ${Math.max(0, total - usados)}`, `Spent: ${usados} of ${total} · Unspent: ${Math.max(0, total - usados)}`)}</b></p>
          <p class="pl-nota">${siguiente ? _tr(`Siguiente punto en el nivel ${siguiente}.`, `Next point at level ${siguiente}.`) : _tr("Tienes todos los puntos.", "You have every point.")} ${_tr("El núcleo siempre está activo; cada nodo pide uno del nivel de arriba y en la culminación solo cabe uno.", "The core is always active; each node needs one from the tier above and the capstone holds only one.")}</p>
          <p class="pl-detalle">${_tr("Pasa el ratón o el foco por un nodo para leerlo.", "Hover or focus a node to read it.")}</p>
        </div>
      </div>`;
  }
  function nodoAscendencia(id) {
    const a = cat.ascendencias.find((x) => x.id === p.ascendencia), n = a?.nodos.find((x) => x.id === id);
    if (!n || n.fila === 0) return;
    const l = p.nodos_ascendencia, ultima = Math.max(...a.nodos.map((x) => x.fila));
    const enFila = (f) => a.nodos.filter((x) => x.fila === f && (f === 0 || l.includes(x.id)));
    if (l.includes(id)) {
      l.splice(l.indexOf(id), 1);
      // Los nodos que se quedan sin ninguno del nivel de arriba se van también.
      for (let f = 2; f <= ultima; f++) if (!enFila(f - 1).length) for (const x of enFila(f)) l.splice(l.indexOf(x.id), 1);
    } else {
      if (p.nivel < NIVEL_ASC) { estado(_tr(`La ascendencia se abre a nivel ${NIVEL_ASC}.`, `Ascendancy unlocks at level ${NIVEL_ASC}.`)); return; }
      if (!enFila(n.fila - 1).length) { estado(_tr("Ese nodo pide uno del nivel de arriba.", "That node needs one from the tier above.")); return; }
      const otro = n.fila === ultima ? enFila(ultima)[0] : null;
      if (otro) l.splice(l.indexOf(otro.id), 1); // culminación: solo una, se cambia
      else if (l.length >= NIVELES_ASC.filter((v) => p.nivel >= v).length) { estado(_tr("No te quedan puntos de ascendencia a este nivel.", "No ascendancy points left at this level.")); return; }
      l.push(id);
    }
    pintarTalentos(); cambiar();
    $("pl-panel").querySelector(`[data-asc-nodo="${id}"]`)?.focus();
  }

  // Detalle del nodo bajo el ratón o con el foco, en vez de tooltips que tapan.
  const detalle = (e) => {
    const b = e.target.closest("[data-detalle]");
    if (!b) return;
    const [nombre, texto] = b.dataset.detalle.split("|");
    const caja = $("pl-panel").querySelector(".pl-detalle");
    if (caja) caja.innerHTML = `<b>${esc(nombre)}</b> ${esc(texto)}`;
  };
  $("pl-panel").addEventListener("mouseover", detalle);
  $("pl-panel").addEventListener("focusin", detalle);

  // Interacciones de las pestañas Cénit y El Cubo dentro de #pl-panel.
  $("pl-panel").addEventListener("click", (e) => {
    const pasoBtn = e.target.closest("[data-pg-paso]");
    if (pasoBtn) {
      cenitPaso = parseInt(pasoBtn.dataset.pgPaso, 10) || 1;
      pintarCenit();
      return;
    }
    const pgBtn = e.target.closest("[data-pg-k]");
    if (pgBtn) {
      const k = pgBtn.dataset.pgK;
      const sign = parseInt(pgBtn.dataset.pgSign, 10) || 0;
      const paso = e.shiftKey ? 10 : cenitPaso;
      const d = sign * paso;
      const nd = (cat.cenit?.nodos || []).find((x) => x.clave === k);
      if (!nd) return;
      const act = parseInt(p.cenit[k], 10) || 0;
      const libres = Math.max(0, (parseInt(p.cenit_nivel, 10) || 0) - cenitGastados());
      let nuevo = act + d;
      if (d > 0) nuevo = act + Math.min(d, libres);
      if (nd.max > 0) nuevo = Math.min(nd.max, nuevo);
      nuevo = Math.max(0, nuevo);
      if (nuevo === 0) delete p.cenit[k]; else p.cenit[k] = nuevo;
      pintarTalentos(); cambiar();
      return;
    }
    if (e.target.closest("[data-pg-reset]")) {
      p.cenit = {};
      pintarTalentos(); cambiar();
      return;
    }
    const cuboSelBtn = e.target.closest("[data-cubo-sel]");
    if (cuboSelBtn) {
      cuboSel = parseInt(cuboSelBtn.dataset.cuboSel, 10) || 1;
      pintarCubo();
      return;
    }
    const cuboDesb = e.target.closest("[data-cubo-desb]");
    if (cuboDesb) {
      ajustarNivelCubo(parseInt(cuboDesb.dataset.cuboDesb, 10) || 1);
      pintarTalentos(); cambiar();
      return;
    }
    const cuboNvD = e.target.closest("[data-cubo-nv-d]");
    if (cuboNvD) {
      const nAct = (p.cubo || []).length;
      const nuevo = nAct + (parseInt(cuboNvD.dataset.cuboNvD, 10) || 0);
      ajustarNivelCubo(nuevo);
      if (nuevo > nAct) cuboSel = nuevo;
      pintarTalentos(); cambiar();
      return;
    }
    if (e.target.closest("[data-cubo-vaciar]")) {
      p.cubo = []; cuboSel = 1;
      pintarTalentos(); cambiar();
      return;
    }
    const cuboMax = e.target.closest("[data-cubo-max]");
    if (cuboMax && p.cubo[cuboSel - 1]) {
      p.cubo[cuboSel - 1].v = parseInt(cuboMax.dataset.cuboMax, 10) || 0;
      pintarTalentos(); cambiar();
      return;
    }
  });

  $("pl-panel").addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches("[data-pg-nivel]")) {
      p.cenit_nivel = Math.max(0, Math.min(2000, parseInt(t.value, 10) || 0));
      // Si se reduce el nivel por debajo de los puntos gastados, recortar desde el final.
      let exceso = cenitGastados() - p.cenit_nivel;
      if (exceso > 0) {
        for (const k of Object.keys(p.cenit).reverse()) {
          if (exceso <= 0) break;
          const v = parseInt(p.cenit[k], 10) || 0;
          const quitar = Math.min(v, exceso);
          if (v - quitar <= 0) delete p.cenit[k]; else p.cenit[k] = v - quitar;
          exceso -= quitar;
        }
      }
      pintarTalentos(); cambiar();
      return;
    }
    if (t.matches("[data-cubo-nv]")) {
      ajustarNivelCubo(t.value);
      pintarTalentos(); cambiar();
      return;
    }
    const ent = p.cubo?.[cuboSel - 1];
    if (!ent) return;
    if (t.matches("[data-cubo-amuleto]")) {
      const tal = talisman(t.value);
      ent.b = t.value || "";
      ent.r = tal ? tal.rareza : (cat.cubo?.etapas?.[cuboSel - 1]?.amuleto_rar || 2);
      pintarTalentos(); cambiar();
      return;
    }
    if (t.matches("[data-cubo-stat]") || t.matches("[data-cubo-tier]")) {
      const selStat = $("pl-panel").querySelector("[data-cubo-stat]");
      const selTier = $("pl-panel").querySelector("[data-cubo-tier]");
      const k = selStat.value;
      const pk = selStat.selectedOptions[0]?.dataset.pk || "main";
      const tier = parseInt(selTier.value, 10);
      const rango = cat.cubo?.etapas?.[cuboSel - 1]?.rangos?.[pk]?.[String(tier)] || [1, 1];
      ent.k = k; ent.p = pk; ent.t = tier; ent.v = rango[1];
      pintarTalentos(); cambiar();
      return;
    }
    if (t.matches("[data-cubo-val]")) {
      const nVal = Math.max(0, parseFloat(t.value) || 0);
      ent.v = t.dataset.pct === "1" ? Math.round(nVal * 100) : Math.round(nVal);
      pintarTalentos(); cambiar();
    }
  });

  // ---------- ficha ----------
  const nombreFuente = (f) => {
    const [tipo, id] = f.split(":");
    const n = { kon: () => kon(id)?.nombre, sigilo: () => sigilo(id)?.nombre, mascota: () => mascota(id)?.nombre, talisman: () => talisman(id)?.nombre,
      talento: () => cat.tableros.flatMap((t) => t.nodos).find((x) => x.id === id)?.nombre, ascendencia: () => cat.ascendencias.flatMap((a) => a.nodos).find((x) => x.id === id)?.nombre,
      cenit: () => `${_tr("Cénit", "Zenith")} · ${(cat.cenit?.nodos || []).find((x) => x.clave === id)?.nombre || id}`,
      cubo: () => (talisman(id) ? `${_tr("El Cubo", "The Cube")} · ${talisman(id).nombre}` : `${_tr("El Cubo", "The Cube")} (${_tr("Nv.", "Lv.")} ${id})`),
      equipo: () => NOMBRE_RANURA[id], engaste: () => `${_tr("Engastes de", "Sockets of")} ${NOMBRE_RANURA[id]}`, ajuste: () => _tr("Ajuste a la ficha del juego", "Calibration to the in-game sheet") }[tipo];
    return (n && n()) || f;
  };
  // Cifra de una opción: exacta (fórmula del juego) o con efectos estimados (≈), y aviso (?) si trae efectos sin calcular.
  function delta(d) {
    const v = d.total, estimada = Math.abs(d.total - d.exacto) >= 0.05;
    const texto = Math.abs(v) < 0.05 ? "±0" : `${v > 0 ? "+" : ""}${num(v, 1)}`;
    const ayuda = [estimada ? _tr(`Fórmula del juego: ${d.exacto > 0 ? "+" : ""}${num(d.exacto, 1)} %; el resto es estimado`, `Game formula: ${d.exacto > 0 ? "+" : ""}${num(d.exacto, 1)}%; the rest is estimated`) : _tr("Calculado con la fórmula del juego", "Calculated with the game formula"),
      d.supuesto ? supuesto().toLowerCase() : "", d.sin_calcular ? _tr("tiene efectos por probabilidad que no se pueden calcular", "has chance-based effects that cannot be calculated") : ""].filter(Boolean).join("; ");
    return `<span class="pl-delta ${v >= 0.05 ? "sube" : v <= -0.05 ? "baja" : ""}" title="${ayuda}"><span class="sr">${ayuda}. </span>${estimada ? "≈ " : ""}${texto} %${d.supuesto || d.sin_calcular ? `<sup aria-hidden="true">${d.supuesto ? "*" : ""}${d.sin_calcular ? "?" : ""}</sup>` : ""}</span>${deltaEhp(d.ehp)}`;
  }
  function deltaEhp(v) {
    if (v === undefined || Math.abs(v) < 0.05) return "";
    const ayuda = _tr(`EHP medio: ${v > 0 ? "+" : ""}${num(v, 1)} %`, `Average EHP: ${v > 0 ? "+" : ""}${num(v, 1)}%`);
    return `<span class="pl-delta pl-delta-ehp ${v > 0 ? "sube" : "baja"}" title="${ayuda}"><span class="sr">${ayuda}. </span>EHP ${v > 0 ? "+" : ""}${num(v, 1)} %</span>`;
  }
  const NOMBRE_DANO = { physical: _tr("Físico", "Physical"), fire: _tr("Fuego", "Fire"), cold: _tr("Frío", "Cold"), lightning: _tr("Rayo", "Lightning"), poison: _tr("Veneno", "Poison"), arcane: _tr("Arcano", "Arcane") };
  function pintarEhp() {
    const e = ultimo.ehp;
    if (!e) return;
    const entrada = $("pl-enemigo");
    if (entrada && document.activeElement !== entrada) { entrada.value = p.nivel_enemigo || ""; entrada.placeholder = String(e.nivel_enemigo); }
    $("pl-ehp-resumen").innerHTML = `<b>${numCorto(e.medio)}</b> <span>${_tr("de media", "on average")}</span> · <b>${numCorto(e.medio_grandes)}</b> <span>${_tr("contra élites y jefes", "vs. elites and bosses")}</span>`;
    $("pl-ehp-tabla").innerHTML = `<thead><tr><th scope="col">${_tr("Golpe", "Hit")}</th><th scope="col">${_tr("Mitigado", "Mitigated")}</th><th scope="col">EHP</th><th scope="col">${_tr("Élites y jefes", "Elites & bosses")}</th></tr></thead><tbody>${e.tipos.map((t) => {
      const ayuda = [`${t.tipo === "physical" ? _tr("Armadura", "Armor") : _tr("Res. mágica", "Magic res.")}: ${pct(t.defensa_bp)}`, `${_tr("Resistencia", "Resistance")}: ${pct(t.resistencia_bp)}`,
        `${_tr("Reducción de daño", "Damage reduction")}: ${pct(t.reduccion_bp)}`, `${_tr("Contra élites y jefes", "Vs. elites and bosses")}: ${pct(t.grandes_bp)}`,
        t.suelo ? _tr("Por debajo del 15 % entra el suelo de daño del juego: apilar más defensa rinde poco.", "Below 15% the game's damage floor kicks in: stacking more defense pays off little.") : ""].filter(Boolean).join("\n");
      return `<tr title="${esc(ayuda)}"><th scope="row">${esc(NOMBRE_DANO[t.tipo] || t.tipo)}</th><td>${pct(10000 - t.recibido_bp)}${t.suelo ? '<sup aria-hidden="true">†</sup>' : ""}</td><td>${numCorto(t.ehp)}</td><td>${numCorto(t.ehp_grandes)}</td></tr>`;
    }).join("")}</tbody>`;
    $("pl-ehp-nota").textContent = `${_tr("Esquiva", "Dodge")} ${pct(e.esquiva_bp)}. ${e.tipos.some((t) => t.suelo) ? _tr("† Llega al suelo de daño del juego (nunca se recibe menos del 7 %).", "† Reaches the game's damage floor (you never take less than 7%).") : ""} ${_tr("Sin escudos, barreras, curación ni pociones.", "Without shields, barriers, healing or potions.")}`;
  }
  const pct = (bp) => `${num(bp / 100, bp % 100 ? 1 : 0)} %`;
  function pintarFicha() {
    const f = ultimo.ficha;
    $("pl-dps").textContent = numCorto(ultimo.dps_real);
    $("pl-dps").title = Math.abs(ultimo.dps_real) >= 1e6 ? `${_tr("DPS real exacto:", "Exact real DPS:")} ${num(ultimo.dps_real)}` : "";
    const difFicha = Math.round(ultimo.dps_ficha) !== Math.round(ultimo.dps_real);
    $("pl-dps-ficha").textContent = difFicha ? `${_tr("La ficha del juego dice", "In-game sheet says")} ${numCorto(ultimo.dps_ficha)}` : "";
    $("pl-dps-ficha").title = difFicha && Math.abs(ultimo.dps_ficha) >= 1e6 ? `${_tr("Ficha del juego exacta:", "Exact in-game sheet:")} ${num(ultimo.dps_ficha)}` : "";
    const est = ultimo.dps_estimado, subida = ultimo.dps_real ? (100 * (est - ultimo.dps_real)) / ultimo.dps_real : 0;
    $("pl-estimado").innerHTML = Math.abs(subida) >= 0.05
      ? `${_tr("Con los efectos estimados:", "With estimated effects:")} <b>≈ ${numCorto(est)}</b> (${subida > 0 ? "+" : ""}${num(subida, 1)} %)${ultimo.supuestos.length ? `<sup title="${supuesto()}">*</sup>` : ""}` : _tr("No hay efectos que estimar.");
    $("pl-supuesto").textContent = ultimo.supuestos.length ? `* ${supuesto()}.` : "";
    $("pl-supuesto").title = $("pl-supuesto").textContent;
    const detalleEst = Object.entries(ultimo.estimado_por_fuente).map(([f, v]) => `${nombreFuente(f)}: ${v > 0 ? "+" : ""}${num(v, 1)} %`);
    if (Math.abs(subida) >= 0.05 && Math.abs(est) >= 1e6) detalleEst.unshift(`${_tr("DPS estimado exacto:", "Exact estimated DPS:")} ${num(est)}`);
    $("pl-estimado").title = detalleEst.join("\n");
    $("pl-sin-calcular").textContent = ultimo.sin_calcular.length
      ? `${_tr("Sin calcular (dependen de probabilidades, muertes o golpes):", "Not calculated (depend on procs, kills or hits):")} ${ultimo.sin_calcular.map(nombreFuente).join(", ")}.` : "";
    $("pl-sin-calcular").title = $("pl-sin-calcular").textContent;
    const filas = [
      [_tr("Daño"), `${num(f.dmg_min)}–${num(f.dmg_max)}`, ["wdmg", "dmg_flat", "dmg_bp"]], [ATRIBUTO[O().principal] || _tr("Atributo"), num(f.primary), [O().principal, "primary_bp"]],
      [_tr("Crítico"), `${pct(f.crit_bp)} · ${pct(f.critdmg_bp)}`, ["crit_bp", "critdmg_bp"]], [_tr("Ataques por segundo"), num(f.aspd / 10000, 2), ["wspd", "aspd_bp"]],
      [_tr("Reutilización"), pct(f.cdr_bp), ["cdr_bp"]], [_tr("Fuego · frío · rayo"), `${pct(f.dmg_fire_bp)} · ${pct(f.dmg_cold_bp)} · ${pct(f.dmg_lightning_bp)}`, ["dmg_fire_bp", "dmg_cold_bp", "dmg_lightning_bp"]],
      [_tr("Golpe · Poder · Arte"), `${pct(f.basic_bp)} · ${pct(f.strong_bp)} · ${pct(f.special_bp)}`, ["basic_bp", "strong_bp", "special_bp"]],
      [_tr("Contra élites"), pct(f.boss_bp), ["boss_bp"]], [_tr("Vida"), num(f.max_hp), ["hp", "hp_bp"]], [_tr("Recurso"), `${num(f.max_mana)} (+${num(f.mana_regen)}/s)`, ["mana", "manaregen"]],
      [_tr("Armadura · res. mágica"), `${num(f.armor)} · ${num(f.mres)}`, ["armor", "armor_bp", "str", "mres", "mres_bp", "int"]],
      [_tr("Espinas · vida por golpe"), `${num(f.thorns)} · ${num(f.loh)}`, ["thorns", "thorns_bp", "armor_thorns_bp", "loh"]],
      [_tr("Reducción de daño"), pct(f.dr_bp), ["dr_bp"]], [_tr("Experiencia · oro · hallazgo"), `${pct(f.xp_bp)} · ${pct(f.gf_bp)} · ${pct(f.mf_bp)}`, ["xp_bp", "gf_bp", "mf_bp"]],
    ];
    const origen = (claves) => claves.flatMap((c) => Object.entries(ultimo.fuentes[c] || {}).map(([o, v]) => `${nombreFuente(o)}: ${v > 0 ? "+" : ""}${c.endsWith("_bp") ? num(v / 100, 1) + " %" : v}`)).join("\n");
    $("pl-stats").innerHTML = filas.map(([n, v, c]) => `<div title="${esc(origen(c))}"><dt>${n}</dt><dd>${v}</dd></div>`).join("");
    const total = ultimo.habilidades.reduce((s, h) => s + h.dano * h.usos, 0) || 1;
    $("pl-reparto").innerHTML = ultimo.habilidades.map((h) => {
      const parte = (100 * h.dano * h.usos) / total, hab = habilidad(h.id);
      return `<div class="pl-barra-dano"><span class="pl-icono mini">${img(hab?.icono)}</span><span>${esc(hab?.nombre || h.id)}</span><meter min="0" max="100" value="${parte.toFixed(1)}" aria-label="${esc(hab?.nombre || h.id)}: ${num(parte)} % ${_tr("del daño", "of damage")}"></meter><b>${num(parte)} %</b></div>`;
    }).join("");
    $("pl-estados").textContent = ultimo.estados.length ? `${_tr("Aplicas:", "Applied:")} ${ultimo.estados.map((e) => ESTADOS[e] || e).join(", ")}.` : _tr("No aplicas estados.");
    pintarEhp();
    pintarHabilidades();
  }

  // ---------- ficha del juego ----------
  const FICHA_JUEGO = [["primary", _tr("Atributo principal", "Primary attribute"), false], ["max_hp", _tr("Vida", "Life"), false], ["max_mana", _tr("Recurso máximo", "Max resource"), false], ["mana_regen", _tr("Recurso por segundo", "Resource per second"), false],
    ["crit_bp", _tr("Prob. de crítico", "Crit chance"), true], ["critdmg_bp", _tr("Daño crítico", "Crit damage"), true], ["aspd_bp", _tr("Velocidad de ataque", "Attack speed"), true], ["cdr_bp", _tr("Reducción de reutilización", "Cooldown reduction"), true],
    ["mcr_bp", _tr("Reducción de coste", "Cost reduction"), true], ["dmg_bp", _tr("Daño", "Damage"), true], ["dmg_fire_bp", _tr("Daño de fuego", "Fire damage"), true], ["dmg_cold_bp", _tr("Daño de frío", "Cold damage"), true],
    ["dmg_lightning_bp", _tr("Daño de rayo", "Lightning damage"), true], ["basic_bp", _tr("Daño de Golpe", "Strike damage"), true], ["strong_bp", _tr("Daño de Poder", "Power damage"), true], ["special_bp", _tr("Daño de Arte", "Art damage"), true],
    ["dot_bp", _tr("Daño con el tiempo", "Damage over time"), true], ["boss_bp", _tr("Contra élites y jefes", "Vs. elites and bosses"), true], ["vs_healthy_bp", _tr("Contra ilesos", "Vs. healthy"), true], ["vs_injured_bp", _tr("Contra heridos", "Vs. injured"), true],
    ["vs_burn_bp", _tr("Contra quemados", "Vs. burning"), true], ["vs_distant_bp", _tr("Contra lejanos", "Vs. distant"), true], ["xp_bp", _tr("Experiencia", "Experience"), true], ["gf_bp", _tr("Oro encontrado", "Gold find"), true], ["mf_bp", _tr("Hallazgo mágico", "Magic find"), true]];
  function abrirCalibrar() {
    p.ficha_juego ||= {};
    const POR_PAGINA = 9;
    let pagina = 0;
    abrirDialogo(_tr("Ajustar a la ficha del juego", "Calibrate to the in-game sheet"), (caja) => {
      const dibujar = () => {
        const total = Math.ceil(FICHA_JUEGO.length / POR_PAGINA);
        caja.innerHTML = `<p class="pl-nota">${_tr("Copia los totales de la ficha de detalle del juego. Lo que no expliquen el equipo, los talentos y lo demás que has puesto se suma como ajuste; deja en blanco lo que no quieras fijar.", "Copy the totals from the game's detailed sheet. Whatever your gear, talents and the rest do not explain is added as a calibration; leave blank what you do not want to pin.")}</p>
          <div class="pl-calibrar">${FICHA_JUEGO.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA).map(([k, n, esPct]) => {
            const v = p.ficha_juego[k];
            return `<label><span>${n}</span><input class="numero" type="number" step="any" data-ficha="${k}" value="${v === undefined ? "" : esPct ? v / 100 : v}" placeholder="${ultimo ? (esPct ? num(ultimo.ficha[k] / 100, 1) : num(ultimo.ficha[k])) : ""}"></label>`;
          }).join("")}</div>
          <nav class="paginador" aria-label="${_tr("Páginas", "Pages")}"><button type="button" data-p="-1"${pagina === 0 ? " disabled" : ""}>${_tr("Anterior", "Previous")}</button><span>${_tr(`Página ${pagina + 1} de ${total}`, `Page ${pagina + 1} of ${total}`)}</span><button type="button" data-p="1"${pagina === total - 1 ? " disabled" : ""}>${_tr("Siguiente", "Next")}</button></nav>`;
      };
      caja.onclick = (e) => { const b = e.target.closest("[data-p]"); if (b) { pagina += Number(b.dataset.p); dibujar(); } };
      caja.onchange = (e) => {
        const k = e.target.dataset.ficha;
        if (!k) return;
        const esPct = FICHA_JUEGO.find((f) => f[0] === k)[2], texto = e.target.value.replace(",", ".").trim();
        if (texto === "") delete p.ficha_juego[k]; else p.ficha_juego[k] = Math.round((parseFloat(texto) || 0) * (esPct ? 100 : 1));
        p.ajuste = [];
        cambiar();
      };
      dibujar();
    });
  }

  // ---------- builds: nueva, duplicar, código y enlaces ----------
  const codificar = (d) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(d))));
  const decodificar = (c) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(c.trim()), (x) => x.charCodeAt(0))));
  async function crear(nombre, datos) {
    try {
      location.href = await crearBuild(nombre, datos);
    } catch {
      estado(_tr("No se pudo crear la build.", "Could not create the build."));
    }
  }
  const nombreBuild = () => $("pl-nombre").value.trim() || _tr("Build nueva", "New build");
  async function copiarTexto(texto, aviso) {
    try { await navigator.clipboard.writeText(texto); estado(aviso); }
    catch { abrirDialogo(_tr("Copia el enlace", "Copy the link"), (caja) => { caja.innerHTML = `<label class="pl-campo-largo"><textarea rows="3" readonly>${esc(texto)}</textarea></label>`; caja.querySelector("textarea").select(); }); }
  }
  function abrirNuevaBuild() {
    abrirDialogo(_tr("Nueva build"), (caja) => {
      caja.innerHTML = `<div class="pl-nueva">
          <label>${_tr("Nombre", "Name")} <input type="text" maxlength="80" data-nombre value="${esc(_tr("Build nueva", "New build"))}"></label>
          <label>${_tr("Clase")} <select data-clase>${Object.entries(clasesNombre).map(([k, v]) => `<option value="${esc(k)}"${k === p.clase ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
        </div>
        <div class="pl-pie"><button type="button" data-crear>${_tr("Crear build")}</button></div>`;
      caja.onclick = (ev) => {
        if (ev.target.dataset.crear === undefined) return;
        const clase = caja.querySelector("[data-clase]").value;
        crear(caja.querySelector("[data-nombre]").value, { nivel: 1, clase, equipo: {}, talentos: {}, habilidades: [0, 1, 2, 3].map(() => ({ id: "", nivel: 1 })) });
      };
    });
  }
  async function abrirExportarImagen(nombre) {
    if (!cat || !ultimo || typeof window.exportarBuildImagen !== "function") {
      estado(_tr("Espera un momento a que termine de cargar la ficha para exportar la imagen.", "Wait a moment for the sheet to load before exporting the image."));
      return;
    }
    estado(_tr("Generando póster de la build…", "Generating the build poster…"));
    let canvas;
    try {
      canvas = await window.exportarBuildImagen({
        personaje: p,
        nombre,
        cat,
        ultimo,
        arte,
        clases: clasesNombre,
      });
    } catch {
      estado(_tr("No se pudo generar la imagen de la build.", "Could not generate the build image."));
      return;
    }
    const urlPng = canvas.toDataURL("image/png");
    const slug = (nombre || "build")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "") || "build";
    estado(_tr("Póster listo para descargar o copiar."));

    abrirDialogo(_tr("Exportar build como imagen"), (caja) => {
      const soportaCopiarImg = Boolean(navigator.clipboard?.write && typeof window.ClipboardItem !== "undefined");
      caja.innerHTML = `<div class="pl-poster-previa"><img src="${urlPng}" alt="${_tr("Póster de la build", "Build poster")} ${esc(nombre)}"></div>
        <div class="pl-pie">
          <button type="button" data-descargar>${_tr("Descargar PNG")}</button>
          ${soportaCopiarImg ? `<button type="button" class="secundario" data-copiar-img>${_tr("Copiar imagen", "Copy image")}</button>` : ""}
        </div>
        <p class="pl-nota" role="status" data-aviso-img>${_tr("Resolución 1920 × 1080 px · Lista para compartir en Discord o WhatsApp.", "1920 × 1080 px · Ready to share on Discord or WhatsApp.")}</p>`;
      caja.onclick = async (ev) => {
        if (ev.target.dataset.descargar !== undefined) {
          const a = document.createElement("a");
          a.href = urlPng;
          a.download = `${slug}.png`;
          a.click();
          caja.querySelector("[data-aviso-img]").textContent = _tr(`Descargada como ${slug}.png.`, `Downloaded as ${slug}.png.`);
        } else if (ev.target.dataset.copiarImg !== undefined) {
          const aviso = caja.querySelector("[data-aviso-img]");
          try {
            const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
            await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
            aviso.textContent = _tr("Imagen copiada al portapapeles: pégala directamente con Ctrl+V.", "Image copied to the clipboard: paste it with Ctrl+V.");
          } catch {
            aviso.textContent = _tr("El navegador no permitió copiar la imagen (usa «Descargar PNG»).", "The browser blocked copying the image (use «Download PNG»).");
          }
        }
      };
    }, null, true);
  }

  raiz.querySelector(".pl-acciones").addEventListener("click", async (e) => {
    const accion = e.target.closest("[data-accion]")?.dataset.accion;
    const nombre = nombreBuild();
    if (accion === "nueva") abrirNuevaBuild();
    else if (accion === "duplicar") crear(`${nombre} (${_tr("copia", "copy")})`, p);
    else if (accion === "imagen") abrirExportarImagen(nombre);
    else if (accion === "compartir") copiarTexto(`${location.origin}/b/${idBuild}`, _tr("Enlace copiado: quien lo abra verá la build sin poder cambiarla.", "Link copied: whoever opens it sees the build but cannot change it."));
    else if (accion === "editar") copiarTexto(`${location.origin}/b/${idBuild}#token=${token}`, _tr("Enlace de edición copiado: guárdalo, es la única forma de editar la build desde otro navegador.", "Edit link copied: keep it, it is the only way to edit the build from another browser."));
    else if (accion === "copiar") {
      const codigo = codificar(p);
      try { await navigator.clipboard.writeText(codigo); estado(_tr("Código copiado: pégalo en «Cargar código» para recuperar esta build.", "Code copied: paste it into «Load code» to restore this build.")); }
      catch { abrirDialogo(_tr("Código de la build", "Build code"), (caja) => { caja.innerHTML = `<label class="pl-campo-largo">${_tr("Cópialo", "Copy it")} <textarea rows="6" readonly>${esc(codigo)}</textarea></label>`; caja.querySelector("textarea").select(); }); }
    } else if (accion === "pegar") {
      abrirDialogo(_tr("Cargar código", "Load code"), (caja) => {
        caja.innerHTML = `<label class="pl-campo-largo">${_tr("Pega el código de una build", "Paste a build code")} <textarea rows="6"></textarea></label>
          <p class="pl-nota">${_tr("Se cargará en una build nueva: la actual no cambia.", "It will load into a new build: the current one does not change.")}</p><div class="pl-pie"><button type="button" data-cargar>${_tr("Cargar en una build nueva", "Load into a new build")}</button></div><p class="pl-nota" role="alert" data-error></p>`;
        caja.onclick = (ev) => {
          if (ev.target.dataset.cargar === undefined) return;
          try { crear(_tr("Build cargada", "Loaded build"), decodificar(caja.querySelector("textarea").value)); }
          catch { caja.querySelector("[data-error]").textContent = _tr("Ese código no es de una build: cópialo entero, sin espacios de más.", "That is not a build code: copy all of it, without extra spaces."); }
        };
      });
    } else if (accion === "borrar") {
      abrirDialogo(_tr("Borrar build", "Delete build"), (caja) => {
        caja.innerHTML = `<p>${_tr(`¿Borrar «${esc(nombre)}»? No se puede deshacer; si quieres conservarla, copia antes su código.`, `Delete «${esc(nombre)}»? This cannot be undone; copy its code first if you want to keep it.`)}</p>
          <div class="pl-pie"><button type="button" class="secundario" data-cancelar>${_tr("Cancelar")}</button><button type="button" class="peligro" data-borrar>${_tr("Borrar build", "Delete build")}</button></div>`;
        caja.onclick = async (ev) => {
          if (ev.target.dataset.cancelar !== undefined) dialogo.close();
          if (ev.target.dataset.borrar === undefined) return;
          clearTimeout(tGuardado);
          const r = await fetch(`/api/builds/${idBuild}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
          if (r.ok) { borrarToken(idBuild); location.href = "/"; } else { dialogo.close(); estado(_tr("No se pudo borrar la build.", "Could not delete the build.")); }
        };
      });
    }
  });
  raiz.querySelector("[data-accion=calibrar]").addEventListener("click", abrirCalibrar);
  $("pl-nombre").addEventListener("change", () => { $("pl-nombre").value = nombreBuild(); document.title = `${nombreBuild()} · Dungekon`; guardar({ nombre: nombreBuild() }); });
  $("pl-enemigo")?.addEventListener("change", (e) => {
    const v = parseInt(e.target.value, 10);
    if (Number.isInteger(v) && v >= 1) p.nivel_enemigo = Math.min(100000, v); else delete p.nivel_enemigo;
    cambiar();
  });
  raiz.addEventListener("click", (e) => { const b = e.target.closest("[data-ranura]"); if (b) abrirObjeto(b.dataset.ranura); });
  // Sin enlace de edición la build se puede tocar, pero no se guarda: se ofrece duplicarla.
  raiz.classList.toggle("solo-lectura", !token);
  raiz.querySelectorAll("[data-requiere-token]").forEach((b) => { b.hidden = !token; });
  raiz.querySelectorAll("[data-sin-token]").forEach((b) => { b.hidden = Boolean(token); });
  if (token) guardarToken(idBuild, token, nombreBuild(), p.clase);

  // ---------- arranque ----------
  const pedir = (url) => fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); });
  Promise.all([motor.cargar(parche), pedir(`/api/catalogo/${parche}/${encodeURIComponent(p.clase)}/${window.DK_LANG || "es"}.json`)]).then(([, c]) => {
    cat = c;
    prepararCasillas();
    pintarRanuras(); pintarMascota(); pintarTalismanes(); pintarHabilidades(); pintarAuras(); pintarConsumibles(); pintarTalentos();
    estado(token ? _tr("Los cambios se guardan solos.", "Changes save automatically.") : _tr("Solo lectura: puedes probar cambios, pero no se guardan. Duplica la build para tener tu copia.", "Read only: you can try changes, but they are not saved. Duplicate the build to keep your own copy."));
    calcular();
  }).catch((error) => {
    console.error(error);
    estado(_tr("No se pudieron cargar los datos del juego. Recarga la página.", "Could not load the game data. Reload the page."));
  });
})();