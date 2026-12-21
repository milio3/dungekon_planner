// Exportador de build a imagen PNG horizontal tipo póster (1920×1080) en Canvas 2D.
// Se ejecuta 100 % en el navegador sin dependencias externas ni carga para el servidor.
(() => {
  const ANCHO = 1920;
  const ALTO = 1080;

  const COLORES = {
    fondo: "#0a0f1f",
    fondo2: "#0f172e",
    panel: "#121b36",
    panel2: "#172243",
    marco: "#8a6a2c",
    marcoSuave: "rgba(138, 106, 44, 0.42)",
    oro: "#e2bd62",
    oroSuave: "#b8975a",
    texto: "#ece6f7",
    tenue: "#9aa3c7",
    linea: "#243156",
    bien: "#74e0a2",
    hielo: "#86d6ff",
    fuego: "#ff8a50",
    rayo: "#c6a8ff",
    kon: "#ff4fd8",
  };

  // Paleta oficial de rarezas (misma que UITheme.RARITY y --rar-* en estilo.css).
  const COLOR_RAREZA = {
    0: "#5fd35f",
    1: "#5b9bff",
    2: "#ffe04a",
    3: "#ff8a2b",
    4: "#35e6d4",
    5: "#ffdb9a",
    kon: "#ff4fd8",
  };

  const COLOR_GEMA = {
    ruby: "#ff5a5a",
    sapphire: "#5b9bff",
    emerald: "#4fd17a",
    topaz: "#ffd34a",
    diamond: "#e8f0ff",
    amethyst: "#c08cff",
  };

  const _tr = (es, en) => (window.dkT ? window.dkT(es, en) : es);
  const _loc = () => window.DK_LOCALE || "es-ES";

  const RANURAS_ORDEN = [
    ["helm", _tr("Yelmo")],
    ["shoulders", _tr("Hombros")],
    ["chest", _tr("Pecho")],
    ["gloves", _tr("Guantes")],
    ["pants", _tr("Pantalones")],
    ["boots", _tr("Botas")],
    ["necklace", _tr("Collar")],
    ["ring", _tr("Anillo 1")],
    ["ring2", _tr("Anillo 2")],
    ["belt", _tr("Cinturón")],
    ["weapon", _tr("Arma")],
  ];

  const NOMBRE_TIPO = { basic: _tr("Principal"), strong: _tr("Poder"), special: _tr("Arte") };
  const ATRIBUTO_CLASE = { int: _tr("Inteligencia"), str: _tr("Fuerza"), dex: _tr("Destreza") };

  const num = (v, dec = 0) =>
    Number(v || 0).toLocaleString(_loc(), { minimumFractionDigits: dec, maximumFractionDigits: dec });

  const pct = (bp, dec = 1) => `${num((Number(bp) || 0) / 100, dec)} %`;

  function cargarImagen(src) {
    if (!src) return Promise.resolve(null);
    return new Promise((resolve) => {
      const im = new Image();
      im.crossOrigin = "anonymous";
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }

  function rectRedondeado(ctx, x, y, w, h, r = 8) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function panel(ctx, x, y, w, h, borde = COLORES.marcoSuave, relleno = null, radio = 10) {
    rectRedondeado(ctx, x, y, w, h, radio);
    if (relleno) {
      ctx.fillStyle = relleno;
    } else {
      const g = ctx.createLinearGradient(x, y, x, y + h);
      g.addColorStop(0, COLORES.panel2);
      g.addColorStop(1, COLORES.panel);
      ctx.fillStyle = g;
    }
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = borde;
    ctx.stroke();
  }

  function truncar(ctx, texto, maxAncho) {
    const s = String(texto ?? "");
    if (!s || ctx.measureText(s).width <= maxAncho) return s;
    let out = s;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxAncho) {
      out = out.slice(0, -1);
    }
    return `${out}…`;
  }

  function tituloSeccion(ctx, texto, x, y, ancho) {
    ctx.font = '700 15px "Cinzel", Georgia, serif';
    ctx.fillStyle = COLORES.oro;
    ctx.fillText(texto.toUpperCase(), x, y);
    ctx.strokeStyle = COLORES.marcoSuave;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 6);
    ctx.lineTo(x + ancho, y + 6);
    ctx.stroke();
  }

  function dibujarIcono(ctx, im, x, y, tam, borde = COLORES.marcoSuave) {
    rectRedondeado(ctx, x, y, tam, tam, 6);
    ctx.fillStyle = COLORES.fondo;
    ctx.fill();
    if (im) {
      ctx.save();
      rectRedondeado(ctx, x + 1, y + 1, tam - 2, tam - 2, 5);
      ctx.clip();
      ctx.drawImage(im, x + 1, y + 1, tam - 2, tam - 2);
      ctx.restore();
    }
    rectRedondeado(ctx, x, y, tam, tam, 6);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = borde;
    ctx.stroke();
  }

  function formatearStat(clave, valor, mapaStats, plantillasObj) {
    const v = Number(valor) || 0;
    const esPct = clave.endsWith("_bp");
    const cifra = clave === "wspd"
      ? num(v / 100, 2)
      : esPct
        ? num(v / 100, v % 100 ? 1 : 0)
        : num(v);
    const raw = plantillasObj?.[clave] || mapaStats?.[clave]?.plantilla || "";
    if (!raw) {
      return esPct ? `+${cifra}% ${clave.replace(/_bp$/, "")}` : `+${cifra} ${clave}`;
    }
    return String(raw)
      .replace(/%%/g, "%")
      .replace("%s", cifra)
      .replace(/\s+/g, " ")
      .trim();
  }

  function rutaIcono(ruta) {
    if (!ruta) return "";
    if (ruta.startsWith("/") || ruta.startsWith("http")) return ruta;
    return `/iconos/${ruta}`;
  }

  async function renderizarPosterBuild({ personaje, nombre, cat, ultimo, arte, clases }) {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    const p = personaje || {};
    const f = ultimo?.ficha || {};
    const mapaStats = Object.fromEntries((cat?.estadisticas || []).map((s) => [s.clave, s]));
    const plantillasObj = cat?.objetos?.plantillas || {};
    const mapaHabs = Object.fromEntries((cat?.habilidades || []).map((h) => [h.id, h]));
    const mapaApoyos = Object.fromEntries((cat?.apoyos || []).map((a) => [a.id, a]));
    const mapaSigilos = Object.fromEntries((cat?.sigilos || []).map((s) => [s.id, s]));
    const mapaKon = Object.fromEntries((cat?.kon || []).map((k) => [k.id, k]));
    const mapaGemas = Object.fromEntries((cat?.objetos?.gemas || []).map((g) => [g.id, g]));
    const mapaTalis = Object.fromEntries((cat?.talismanes || []).map((t) => [t.id, t]));
    const mapaMascotas = Object.fromEntries((cat?.mascotas || []).map((m) => [m.id, m]));
    const mapaAsc = Object.fromEntries((cat?.ascendencias || []).map((a) => [a.id, a]));
    const mapaTableros = Object.fromEntries((cat?.tableros || []).map((t) => [t.id, t]));

    // Recolectar todas las imágenes a cargar en paralelo
    const rutas = new Map();
    const pedir = (clave, ruta) => {
      const r = rutaIcono(ruta);
      if (r && !rutas.has(clave)) rutas.set(clave, r);
    };

    const retratoUrl = arte?.retrato || `/img/retratos/${p.clase || "mage"}.jpg`;
    pedir("retrato", retratoUrl);

    for (const h of p.habilidades || []) {
      const hd = mapaHabs[h.id];
      if (hd?.icono) pedir(`hab:${h.id}`, hd.icono);
      const ap = mapaApoyos[h.apoyo];
      if (ap?.icono) pedir(`ap:${h.apoyo}`, ap.icono);
    }

    for (const [ranura] of RANURAS_ORDEN) {
      const obj = p.equipo?.[ranura] || {};
      const baseSlot = ranura.replace(/2$/, "");
      let ic = "";
      if (obj.kon && mapaKon[obj.kon]?.icono) ic = mapaKon[obj.kon].icono;
      else if (obj.arte) ic = obj.arte;
      else if (ranura === "weapon") ic = Object.values(arte?.armas || {}).find((l) => l.length)?.[0] || "";
      else ic = arte?.equipo?.[baseSlot]?.[0] || "";
      if (ic) pedir(`eq:${ranura}`, ic);
    }

    if (p.mascota && mapaMascotas[p.mascota]?.icono) {
      pedir(`pet:${p.mascota}`, mapaMascotas[p.mascota].icono);
    }
    for (const tid of p.talismanes || []) {
      if (mapaTalis[tid]?.icono) pedir(`tal:${tid}`, mapaTalis[tid].icono);
    }
    const ascDef = mapaAsc[p.ascendencia];
    if (ascDef?.icono) pedir(`asc:${p.ascendencia}`, ascDef.icono);
    for (const nd of ascDef?.nodos || []) {
      if (nd.icono) pedir(`ascn:${nd.id}`, nd.icono);
    }

    const entradas = [...rutas.entries()];
    const cargadas = await Promise.all(entradas.map(([, src]) => cargarImagen(src)));
    const imgs = Object.fromEntries(entradas.map(([k], i) => [k, cargadas[i]]));

    // Crear lienzo Full HD horizontal
    const canvas = document.createElement("canvas");
    canvas.width = ANCHO;
    canvas.height = ALTO;
    const ctx = canvas.getContext("2d");

    // Fondo atmosférico estilo grimorio
    const bg = ctx.createLinearGradient(0, 0, ANCHO, ALTO);
    bg.addColorStop(0, "#0b1228");
    bg.addColorStop(0.5, COLORES.fondo);
    bg.addColorStop(1, "#120f24");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, ANCHO, ALTO);

    // Resplandor radial superior
    const radTop = ctx.createRadialGradient(ANCHO * 0.5, -80, 20, ANCHO * 0.5, -80, 950);
    radTop.addColorStop(0, "rgba(42, 66, 138, 0.34)");
    radTop.addColorStop(1, "rgba(10, 15, 31, 0)");
    ctx.fillStyle = radTop;
    ctx.fillRect(0, 0, ANCHO, ALTO);

    // Marco exterior sutil
    rectRedondeado(ctx, 12, 12, ANCHO - 24, ALTO - 24, 14);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = COLORES.marcoSuave;
    ctx.stroke();

    // ================= 1. CABECERA (y: 26..118) =================
    panel(ctx, 26, 24, ANCHO - 52, 92, COLORES.marco, null, 12);

    dibujarIcono(ctx, imgs.retrato, 42, 34, 72, COLORES.oro);

    const nombreClase = clases?.[p.clase] || p.clase || _tr("Héroe", "Hero");
    const subParts = [nombreClase, `${_tr("Nivel")} ${p.nivel || 1}`];
    if (p.cenit_nivel > 0) subParts.push(`${_tr("Cénit")} ${p.cenit_nivel}`);
    if ((p.cubo || []).length > 0) subParts.push(`${_tr("Cubo nv", "Cube lv")} ${p.cubo.length}`);
    if (ascDef?.nombre) subParts.push(ascDef.nombre);

    ctx.textBaseline = "alphabetic";
    ctx.font = '700 30px "Cinzel", Georgia, serif';
    ctx.fillStyle = COLORES.oro;
    ctx.fillText(truncar(ctx, nombre || _tr("Build sin nombre", "Untitled build"), 960), 130, 66);

    ctx.font = '400 18px "Alegreya Sans", system-ui, sans-serif';
    ctx.fillStyle = COLORES.tenue;
    ctx.fillText(subParts.join("  ·  "), 130, 96);

    // Bloque DPS derecha cabecera
    const dpsReal = ultimo?.dps_real || 0;
    const dpsEst = ultimo?.dps_estimado || dpsReal;
    const hayEst = dpsReal > 0 && Math.abs(dpsEst - dpsReal) / dpsReal >= 0.005;

    ctx.textAlign = "right";
    ctx.font = '700 13px "Cinzel", Georgia, serif';
    ctx.fillStyle = COLORES.tenue;
    ctx.fillText(_tr("DPS REAL"), ANCHO - 46, 48);

    ctx.font = '700 32px "Cinzel", Georgia, serif';
    ctx.fillStyle = COLORES.oro;
    ctx.fillText(num(dpsReal), ANCHO - 46, 82);

    ctx.font = '700 15px "Alegreya Sans", system-ui, sans-serif';
    ctx.fillStyle = hayEst ? COLORES.bien : COLORES.tenue;
    const subDps = hayEst
      ? `${_tr("Estimado", "Estimated")} ≈ ${num(dpsEst)}  ·  ${_tr("Dungekon Grimorio", "Dungekon Grimoire")}`
      : `${_tr("Dungekon Grimorio", "Dungekon Grimoire")}  ·  ${new Date().toLocaleDateString(_loc())}`;
    ctx.fillText(subDps, ANCHO - 46, 104);
    ctx.textAlign = "left";

    // ================= 2. COLUMNA IZQUIERDA (x: 26..518, w: 492) =================
    const xIzq = 26;
    const wIzq = 492;

    // 2A. Habilidades (y: 132..282)
    panel(ctx, xIzq, 132, wIzq, 152);
    tituloSeccion(ctx, _tr("Habilidades"), xIzq + 16, 156, wIzq - 32);
    const habs = p.habilidades || [];
    const colHabW = (wIzq - 32 - 24) / 4;
    for (let i = 0; i < 4; i++) {
      const h = habs[i] || {};
      const hd = mapaHabs[h.id];
      const ap = mapaApoyos[h.apoyo];
      const hx = xIzq + 16 + i * (colHabW + 8);
      const hy = 172;
      const tipoLbl = NOMBRE_TIPO[i === 0 ? "basic" : i === 1 ? "strong" : "special"];

      dibujarIcono(ctx, imgs[`hab:${h.id}`], hx + (colHabW - 50) / 2, hy, 50, i === 1 ? COLORES.oro : COLORES.marcoSuave);

      // Nivel en esquina del icono
      if (h.id) {
        ctx.fillStyle = "rgba(10, 15, 31, 0.88)";
        rectRedondeado(ctx, hx + (colHabW - 50) / 2 + 24, hy + 32, 26, 18, 4);
        ctx.fill();
        ctx.font = '700 12px "Alegreya Sans", sans-serif';
        ctx.fillStyle = COLORES.oro;
        ctx.textAlign = "center";
        ctx.fillText(String(h.nivel || 1), hx + (colHabW - 50) / 2 + 37, hy + 45);
      }

      ctx.textAlign = "center";
      ctx.font = '700 11px "Cinzel", serif';
      ctx.fillStyle = COLORES.tenue;
      ctx.fillText(tipoLbl.toUpperCase(), hx + colHabW / 2, hy + 64);

      ctx.font = '700 13px "Alegreya Sans", sans-serif';
      ctx.fillStyle = COLORES.texto;
      ctx.fillText(truncar(ctx, hd?.nombre || _tr("Vacía"), colHabW + 4), hx + colHabW / 2, hy + 81);

      if (ap) {
        ctx.font = '400 11px "Alegreya Sans", sans-serif';
        ctx.fillStyle = COLORES.hielo;
        const apCorto = ap.nombre.includes(":") ? ap.nombre.split(":").slice(1).join(":").trim() : ap.nombre;
        ctx.fillText(truncar(ctx, `+ ${apCorto} (${h.nivel_apoyo || 1})`, colHabW + 4), hx + colHabW / 2, hy + 97);
      }
      ctx.textAlign = "left";
    }

    // 2B. Estadísticas clave (y: 298..672)
    panel(ctx, xIzq, 298, wIzq, 376);
    tituloSeccion(ctx, _tr("Estadísticas clave"), xIzq + 16, 322, wIzq - 32);

    const primLbl = ATRIBUTO_CLASE[cat?.objetos?.principal] || _tr("Principal");
    const statsFilas = [
      [_tr("Golpe", "Damage"), `${num(f.dmg_min)}–${num(f.dmg_max)}`],
      [primLbl, num(f.primary)],
      [_tr("Crítico"), `${pct(f.crit_bp, 0)} / ${pct(f.critdmg_bp, 0)}`],
      [_tr("Ataques/s", "Atk/s"), num((f.aspd || 0) / 10000, 2)],
      ["CDR · MCR", `${pct(f.cdr_bp, 0)} · ${pct(f.mcr_bp, 0)}`],
      [_tr("Vel. mov."), pct(f.move_bp, 0)],
      [_tr("Fuego · Frío"), `${pct(f.dmg_fire_bp, 0)} · ${pct(f.dmg_cold_bp, 0)}`],
      [_tr("Rayo · Ven."), `${pct(f.dmg_lightning_bp, 0)} · ${pct(f.dmg_poison_bp, 0)}`],
      [_tr("Golpe · Poder"), `${pct(f.basic_bp, 0)} · ${pct(f.strong_bp, 0)}`],
      [_tr("Arte · DoT"), `${pct(f.special_bp, 0)} · ${pct(f.dot_bp, 0)}`],
      [_tr("Vs. élites"), pct(f.boss_bp, 0)],
      [_tr("Vs. lejanos"), pct(f.vs_distant_bp, 0)],
      [_tr("Vida máx."), num(f.max_hp)],
      [_tr("Recurso"), `${num(f.max_mana)} (+${num(f.mana_regen)}/s)`],
      [_tr("Armad. · R.Mág"), `${num(f.armor)} · ${num(f.mres)}`],
      [_tr("Red. daño"), pct(f.dr_bp, 0)],
    ];

    const stColW = (wIzq - 44) / 2;
    statsFilas.forEach(([lbl, val], idx) => {
      const col = idx % 2;
      const fila = Math.floor(idx / 2);
      const sx = xIzq + 16 + col * (stColW + 12);
      const sy = 344 + fila * 40;
      rectRedondeado(ctx, sx, sy, stColW, 33, 6);
      ctx.fillStyle = "rgba(10, 15, 31, 0.52)";
      ctx.fill();
      ctx.font = '400 13px "Alegreya Sans", sans-serif';
      ctx.fillStyle = COLORES.tenue;
      ctx.fillText(lbl, sx + 9, sy + 21);
      ctx.font = '700 14px "Alegreya Sans", sans-serif';
      ctx.fillStyle = COLORES.texto;
      ctx.textAlign = "right";
      ctx.fillText(truncar(ctx, val, stColW - 96), sx + stColW - 9, sy + 21);
      ctx.textAlign = "left";
    });

    // 2C. Mascota y Talismanes (y: 688..914)
    panel(ctx, xIzq, 688, wIzq, 226);
    tituloSeccion(ctx, _tr("Mascota y Talismanes"), xIzq + 16, 712, wIzq - 32);

    const petDef = mapaMascotas[p.mascota];
    dibujarIcono(ctx, imgs[`pet:${p.mascota}`], xIzq + 16, 728, 46, petDef ? COLOR_RAREZA[petDef.rareza ?? 2] : COLORES.linea);
    ctx.font = '700 15px "Alegreya Sans", sans-serif';
    ctx.fillStyle = COLORES.texto;
    ctx.fillText(truncar(ctx, petDef?.nombre || _tr("Sin mascota"), wIzq / 2 - 80), xIzq + 72, 748);
    ctx.font = '700 14px "Alegreya Sans", sans-serif';
    ctx.fillStyle = COLORES.oro;
    const estrellasTxt = petDef ? "★".repeat(Math.max(1, Math.min(5, p.estrellas_mascota || 1))) : "";
    ctx.fillText(estrellasTxt, xIzq + 72, 768);

    // Consumibles (el elixir activo) y, en el Doomcaller, sus auras oscuras: a la derecha de la mascota.
    const xCons = xIzq + wIzq / 2;
    const elixirDef = (cat?.consumibles?.elixires || []).find((e) => e.id === p.elixir);
    const nombresAuras = (p.auras || []).filter(Boolean)
      .map((a) => ((cat?.auras?.auras || []).find((x) => x.id === a)?.nombre || a).replace(/ Aura$/, ""));
    ctx.font = '400 13px "Alegreya Sans", sans-serif';
    ctx.fillStyle = COLORES.texto;
    ctx.fillText(truncar(ctx, `${_tr("Elixir", "Elixir")}: ${elixirDef ? elixirDef.nombre : _tr("ninguno", "none")}`, wIzq / 2 - 16), xCons, 748);
    if (nombresAuras.length) {
      ctx.fillStyle = COLORES.oroSuave;
      ctx.fillText(truncar(ctx, `${_tr("Auras oscuras", "Dark Auras")}: ${nombresAuras.join(", ")}`, wIzq / 2 - 16), xCons, 768);
    }

    const talW = (wIzq - 44) / 2;
    for (let i = 0; i < 4; i++) {
      const tid = p.talismanes?.[i];
      const tdef = mapaTalis[tid];
      const tx = xIzq + 16 + (i % 2) * (talW + 12);
      const ty = 788 + Math.floor(i / 2) * 58;
      rectRedondeado(ctx, tx, ty, talW, 50, 7);
      ctx.fillStyle = "rgba(10, 15, 31, 0.55)";
      ctx.fill();
      ctx.strokeStyle = tdef ? COLOR_RAREZA[tdef.rareza ?? 2] : COLORES.linea;
      ctx.lineWidth = 1;
      ctx.stroke();
      dibujarIcono(ctx, imgs[`tal:${tid}`], tx + 7, ty + 7, 36, COLORES.linea);
      ctx.font = '700 13px "Alegreya Sans", sans-serif';
      ctx.fillStyle = tdef ? COLORES.texto : COLORES.tenue;
      ctx.fillText(truncar(ctx, tdef?.nombre || `${_tr("Talismán")} ${i + 1} ${_tr("vacío", "empty")}`, talW - 54), tx + 50, ty + 30);
    }

    // 2D. Cénit y El Cubo (y: 928..1054)
    panel(ctx, xIzq, 928, wIzq, 126);
    tituloSeccion(ctx, _tr("Cénit y El Cubo"), xIzq + 16, 952, wIzq - 32);

    const nodosCenit = Object.fromEntries((cat?.cenit?.nodos || []).map((n) => [n.clave, n]));
    const cenitActivos = Object.entries(p.cenit || {})
      .filter(([, pts]) => Number(pts) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .map(([k, pts]) => `${nodosCenit[k]?.nombre || k}: ${pts}`);
    ctx.font = '700 13px "Alegreya Sans", sans-serif';
    ctx.fillStyle = COLORES.oroSuave;
    ctx.fillText(`${_tr("Cénit")} (${_tr("nv", "lv")} ${p.cenit_nivel || 0}):`, xIzq + 16, 978);
    ctx.font = '400 13px "Alegreya Sans", sans-serif';
    ctx.fillStyle = COLORES.texto;
    ctx.fillText(
      truncar(ctx, cenitActivos.length ? cenitActivos.join(" · ") : _tr("Sin puntos asignados"), wIzq - 135),
      xIzq + 118,
      978
    );

    const cuboAmuletos = (p.cubo || []).filter((e) => e && e.b).map((e) => mapaTalis[e.b]?.nombre || e.b);
    const cuboStats = (p.cubo || []).filter((e) => e && e.k && e.v).length;
    ctx.font = '700 13px "Alegreya Sans", sans-serif';
    ctx.fillStyle = COLORES.oroSuave;
    ctx.fillText(`${_tr("El Cubo")} (${(p.cubo || []).length}/30):`, xIzq + 16, 1006);
    ctx.font = '400 13px "Alegreya Sans", sans-serif';
    ctx.fillStyle = COLORES.texto;
    const cuboResumen = (p.cubo || []).length
      ? `${cuboStats} stats` + (cuboAmuletos.length ? ` · ${_tr("Amuletos:", "Charms:")} ${cuboAmuletos.join(", ")}` : "")
      : _tr("Sin niveles desbloqueados");
    ctx.fillText(truncar(ctx, cuboResumen, wIzq - 135), xIzq + 118, 1006);

    const estadosTxt = (ultimo?.estados || []).length
      ? `${_tr("Estados aplicados:", "Applied statuses:")} ${ultimo.estados.join(", ")}`
      : _tr("Estados aplicados: ninguno", "Applied statuses: none");
    ctx.font = '400 12px "Alegreya Sans", sans-serif';
    ctx.fillStyle = COLORES.tenue;
    ctx.fillText(truncar(ctx, estadosTxt, wIzq - 32), xIzq + 16, 1034);

    // ================= 3. COLUMNA CENTRAL: EQUIPO (x: 534..1386, w: 852) =================
    const xCen = 534;
    const wCen = 852;
    panel(ctx, xCen, 132, wCen, 922);
    tituloSeccion(ctx, _tr("Equipo completo (11 ranuras)"), xCen + 18, 156, wCen - 36);

    const cardW = (wCen - 48) / 2;
    const cardH = 136;
    const gapX = 12;
    const gapY = 10;

    RANURAS_ORDEN.forEach(([ranura, etiqueta], idx) => {
      // Misma disposición por columnas que el juego y el planificador:
      // izquierda = armadura (6), derecha = joyería + cinturón + arma (5) y debajo el reparto del daño.
      const col = idx < 6 ? 0 : 1;
      const fila = idx < 6 ? idx : idx - 6;
      const cx = xCen + 18 + col * (cardW + gapX);
      const cy = 172 + fila * (cardH + gapY);

      const obj = p.equipo?.[ranura] || {};
      const sigDef = obj.sigilo ? mapaSigilos[obj.sigilo] : null;
      const konDef = obj.kon ? mapaKon[obj.kon] : null;
      const prefs = (obj.prefijos || []).filter((e) => e && e[0] && e[1]);
      const sufs = (obj.sufijos || []).filter((e) => e && e[0] && e[1]);
      const lineasKon = konDef?.lineas || [];
      const esVacio = !konDef && !sigDef && !prefs.length && !sufs.length && !(obj.lineas || []).length && !(obj.engastes || []).filter(Boolean).length && !obj.base?.wdmg;
      const rarObj = obj.rareza ?? 2;
      const rarezaMostrar = esVacio ? "x" : konDef ? "kon" : rarObj === 2 && sigDef ? sigDef.tier : rarObj;
      const colorBorde = esVacio ? COLORES.linea : COLOR_RAREZA[rarezaMostrar] || COLORES.marcoSuave;

      panel(ctx, cx, cy, cardW, cardH, colorBorde, "rgba(10, 15, 31, 0.62)", 8);
      dibujarIcono(ctx, imgs[`eq:${ranura}`], cx + 10, cy + 10, 46, colorBorde);

      // Nombre, mejora e iLvl (en inglés prioriza el nombre del Sigilo/KON traducido al idioma activo)
      const mejoraTxt = obj.mejora > 0 ? ` +${obj.mejora}` : "";
      const ilvlTxt = obj.nivel_objeto ? `iLvl ${obj.nivel_objeto}` : "";
      const esEn = window.DK_LANG === "en";
      const tituloPieza = konDef
        ? konDef.nombre
        : sigDef && esEn
          ? `${sigDef.nombre}${mejoraTxt}`
          : obj.nombre && !(esEn && /^(helm|shoulders|chest|gloves|pants|boots|necklace|ring2?|belt|weapon|Yelmo|Hombros|Pecho|Guantes|Pantalones|Botas|Collar|Anillo|Cinturón|Arma)(\s+\+\d+)?$/i.test(obj.nombre.trim()))
            ? obj.nombre
            : `${etiqueta}${mejoraTxt}`;

      ctx.font = '700 14px "Alegreya Sans", sans-serif';
      ctx.fillStyle = colorBorde;
      ctx.fillText(truncar(ctx, tituloPieza, cardW - 140), cx + 64, cy + 25);

      ctx.textAlign = "right";
      ctx.font = '700 12px "Alegreya Sans", sans-serif';
      ctx.fillStyle = COLORES.tenue;
      ctx.fillText(`${etiqueta}${ilvlTxt ? ` · ${ilvlTxt}` : ""}`, cx + cardW - 10, cy + 25);
      ctx.textAlign = "left";

      // Línea de Sigilo / KON + Gemas
      const badgeTxt = konDef
        ? "KON"
        : sigDef
          ? `${_tr("Sigilo")} T${sigDef.tier}: ${sigDef.nombre}`
          : _tr("Sin sigilo");
      ctx.font = '700 12px "Alegreya Sans", sans-serif';
      ctx.fillStyle = konDef ? COLORES.kon : sigDef ? COLORES.oro : COLORES.tenue;
      ctx.fillText(truncar(ctx, badgeTxt, cardW - 140), cx + 64, cy + 44);

      // Gemas (bolitas de color + tier)
      const engastes = (obj.engastes || []).filter(Boolean);
      if (engastes.length) {
        let gx = cx + cardW - 12;
        for (let gIdx = engastes.length - 1; gIdx >= 0; gIdx--) {
          const gd = mapaGemas[engastes[gIdx]];
          const colG = COLOR_GEMA[gd?.tipo] || "#ffffff";
          ctx.beginPath();
          ctx.arc(gx - 5, cy + 41, 5, 0, Math.PI * 2);
          ctx.fillStyle = colG;
          ctx.fill();
          ctx.strokeStyle = "#0a0f1f";
          ctx.lineWidth = 1;
          ctx.stroke();
          gx -= 14;
        }
      }

      // Afijos (prefijos a la izquierda, sufijos a la derecha)
      const afW = (cardW - 26) / 2;

      ctx.font = '400 12px "Alegreya Sans", sans-serif';
      if (konDef && lineasKon.length) {
        lineasKon.slice(0, 4).forEach((ln, li) => {
          ctx.fillStyle = COLORES.texto;
          ctx.fillText(truncar(ctx, ln, cardW - 22), cx + 10, cy + 72 + li * 16);
        });
      } else if (prefs.length || sufs.length) {
        prefs.slice(0, 4).forEach(([k, v], li) => {
          ctx.fillStyle = COLORES.texto;
          ctx.fillText(truncar(ctx, `• ${formatearStat(k, v, mapaStats, plantillasObj)}`, afW), cx + 10, cy + 72 + li * 16);
        });
        sufs.slice(0, 4).forEach(([k, v], li) => {
          ctx.fillStyle = COLORES.tenue;
          ctx.fillText(truncar(ctx, `• ${formatearStat(k, v, mapaStats, plantillasObj)}`, afW), cx + 14 + afW, cy + 72 + li * 16);
        });
      } else if ((obj.lineas || []).length) {
        obj.lineas.slice(0, 4).forEach(([k, v], li) => {
          ctx.fillStyle = COLORES.texto;
          ctx.fillText(truncar(ctx, `• ${formatearStat(k, v, mapaStats, plantillasObj)}`, cardW - 22), cx + 10, cy + 72 + li * 16);
        });
      } else {
        ctx.fillStyle = COLORES.tenue;
        ctx.fillText(_tr("Ranura vacía"), cx + 10, cy + 84);
      }
    });

    // Hueco 12 (inferior derecho de la rejilla de equipo): Reparto de daño por habilidad
    const rx = xCen + 18 + (cardW + gapX);
    const ry = 172 + 5 * (cardH + gapY);
    panel(ctx, rx, ry, cardW, cardH, COLORES.marcoSuave, "rgba(10, 15, 31, 0.62)", 8);
    ctx.font = '700 13px "Cinzel", serif';
    ctx.fillStyle = COLORES.oro;
    ctx.fillText(_tr("REPARTO DEL DAÑO (FICHA)"), rx + 12, ry + 24);

    const habRes = ultimo?.habilidades || [];
    const totalDano = habRes.reduce((s, h) => s + (h.dano || 0) * (h.usos || 0), 0) || 1;
    habRes.slice(0, 4).forEach((h, hi) => {
      const parte = (100 * (h.dano || 0) * (h.usos || 0)) / totalDano;
      const hy = ry + 40 + hi * 23;
      const nombreH = mapaHabs[h.id]?.nombre || h.id;
      ctx.font = '400 12px "Alegreya Sans", sans-serif';
      ctx.fillStyle = COLORES.texto;
      ctx.fillText(truncar(ctx, nombreH, 138), rx + 12, hy + 11);

      const barX = rx + 156;
      const barW = cardW - 224;
      rectRedondeado(ctx, barX, hy + 2, barW, 10, 5);
      ctx.fillStyle = COLORES.linea;
      ctx.fill();
      if (parte > 0.5) {
        rectRedondeado(ctx, barX, hy + 2, Math.max(8, (barW * Math.min(100, parte)) / 100), 10, 5);
        ctx.fillStyle = hi === 1 ? COLORES.oro : COLORES.hielo;
        ctx.fill();
      }
      ctx.textAlign = "right";
      ctx.font = '700 12px "Alegreya Sans", sans-serif';
      ctx.fillStyle = COLORES.oro;
      ctx.fillText(`${num(parte, 1)} %`, rx + cardW - 12, hy + 11);
      ctx.textAlign = "left";
    });

    // ================= 4. COLUMNA DERECHA: ASCENDENCIA Y CONSTELACIONES (x: 1402..1894, w: 492) =================
    const xDer = 1402;
    const wDer = 492;

    // 4A. Ascendencia (y: 132..326)
    panel(ctx, xDer, 132, wDer, 194);
    tituloSeccion(ctx, _tr("Ascendencia"), xDer + 16, 156, wDer - 32);

    if (ascDef) {
      const colAsc = ascDef.color ? `#${ascDef.color}` : COLORES.oro;
      dibujarIcono(ctx, imgs[`asc:${p.ascendencia}`], xDer + 16, 170, 42, colAsc);
      ctx.font = '700 17px "Cinzel", serif';
      ctx.fillStyle = colAsc;
      ctx.fillText(truncar(ctx, ascDef.nombre, wDer - 86), xDer + 68, 190);
      ctx.font = '400 12px "Alegreya Sans", sans-serif';
      ctx.fillStyle = COLORES.tenue;
      ctx.fillText(truncar(ctx, ascDef.descripcion || "", wDer - 86), xDer + 68, 208);

      const activosAsc = new Set([ascDef.nodos?.[0]?.id, ...(p.nodos_ascendencia || [])].filter(Boolean));
      const listaNodosAsc = (ascDef.nodos || []).filter((n) => activosAsc.has(n.id));
      const ascW = (wDer - 44) / 2;
      listaNodosAsc.slice(0, 6).forEach((nd, ni) => {
        const ax = xDer + 16 + (ni % 2) * (ascW + 12);
        const ay = 224 + Math.floor(ni / 2) * 32;
        rectRedondeado(ctx, ax, ay, ascW, 26, 5);
        ctx.fillStyle = "rgba(10, 15, 31, 0.55)";
        ctx.fill();
        dibujarIcono(ctx, imgs[`ascn:${nd.id}`], ax + 3, ay + 3, 20, colAsc);
        ctx.font = '700 12px "Alegreya Sans", sans-serif';
        ctx.fillStyle = COLORES.texto;
        ctx.fillText(truncar(ctx, nd.nombre, ascW - 34), ax + 28, ay + 17);
      });
    } else {
      ctx.font = '400 14px "Alegreya Sans", sans-serif';
      ctx.fillStyle = COLORES.tenue;
      ctx.fillText(_tr("Sin ascendencia seleccionada", "No ascendancy selected"), xDer + 16, 198);
    }

    // 4B. Constelaciones / Talentos (y: 340..1054)
    panel(ctx, xDer, 340, wDer, 714);
    tituloSeccion(ctx, _tr("Constelaciones (4 tableros)"), xDer + 16, 364, wDer - 32);

    const casillas = p.casillas_talento || [];
    const talCardH = 158;
    for (let i = 0; i < 4; i++) {
      const tbId = casillas[i];
      const tb = mapaTableros[tbId];
      const ty = 380 + i * (talCardH + 12);
      const colTb = tb?.color ? `#${tb.color}` : COLORES.marcoSuave;

      panel(ctx, xDer + 16, ty, wDer - 32, talCardH, colTb, "rgba(10, 15, 31, 0.58)", 8);

      if (!tb) {
        ctx.font = '400 14px "Alegreya Sans", sans-serif';
        ctx.fillStyle = COLORES.tenue;
        ctx.fillText(i === 0 ? _tr("Tablero principal vacío", "Main board empty") : `${_tr("Subtablero", "Sub-board")} ${i} ${_tr("vacío", "empty")}`, xDer + 30, ty + 34);
        continue;
      }

      const nodosTb = tb.nodos || [];
      const normalesActivos = nodosTb.filter((n) => !n.especial && Number(p.talentos?.[n.id] || 0) > 0);
      const especialesActivos = nodosTb.filter((n) => n.especial && Number(p.talentos?.[n.id] || 0) > 0);
      const ptsTb = normalesActivos.reduce((s, n) => s + Number(p.talentos[n.id] || 0), 0);

      // Cabecera del tablero
      ctx.font = '700 15px "Cinzel", serif';
      ctx.fillStyle = colTb;
      const prefTb = i === 0 ? "★ " : "";
      ctx.fillText(truncar(ctx, `${prefTb}${tb.nombre}`, wDer - 140), xDer + 28, ty + 24);

      ctx.textAlign = "right";
      ctx.font = '700 13px "Alegreya Sans", sans-serif';
      ctx.fillStyle = COLORES.oro;
      ctx.fillText(`${ptsTb} pts`, xDer + wDer - 28, ty + 24);
      ctx.textAlign = "left";

      // Especiales activos
      const espTxt = especialesActivos.length
        ? `${_tr("Especial:", "Special:")} ${especialesActivos.map((n) => n.nombre).join(" · ")}`
        : _tr("Especial: ninguno", "Special: none");
      ctx.font = '700 12px "Alegreya Sans", sans-serif';
      ctx.fillStyle = especialesActivos.length ? COLORES.oro : COLORES.tenue;
      ctx.fillText(truncar(ctx, espTxt, wDer - 56), xDer + 28, ty + 45);

      // Lista de nodos normales asignados (agrupados por nombre si se repiten, en 2 columnas)
      const agrupados = new Map();
      for (const n of normalesActivos) {
        const r = Number(p.talentos[n.id] || 0);
        const prev = agrupados.get(n.nombre) || { pts: 0, notable: false };
        agrupados.set(n.nombre, { pts: prev.pts + r, notable: prev.notable || Boolean(n.notable) });
      }
      const filasNodos = [...agrupados.entries()].sort((a, b) => Number(b[1].notable) - Number(a[1].notable) || b[1].pts - a[1].pts);
      const nColW = (wDer - 68) / 2;
      filasNodos.slice(0, 10).forEach(([nomN, info], ni) => {
        const nx = xDer + 28 + (ni % 2) * (nColW + 12);
        const ny = ty + 68 + Math.floor(ni / 2) * 18;
        ctx.font = info.notable ? '700 12px "Alegreya Sans", sans-serif' : '400 12px "Alegreya Sans", sans-serif';
        ctx.fillStyle = info.notable ? COLORES.hielo : COLORES.texto;
        const marca = info.notable ? "◆ " : "• ";
        ctx.fillText(truncar(ctx, `${marca}${nomN} (${info.pts})`, nColW), nx, ny);
      });
    }

    return canvas;
  }

  window.exportarBuildImagen = renderizarPosterBuild;
})();
