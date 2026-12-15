// ==UserScript==
// @name         Winterwunderland Overlay
// @namespace    https://github.com/GadgetScript/Winterwunderland-Userscript
// @version      2.12.0
// @description  Winterlandschaft für jede Website: Schneefall mit Verwehungen, Eiszapfen, Tannen mit Lichterketten, Schneemänner, Weihnachtsmann-Schlitten, Tiere und Countdown-Schilder. ESC blendet aus, STRG + Maus ist ein Schneeschieber.
// @author       Daniel
// @homepageURL  https://github.com/GadgetScript/Winterwunderland-Userscript
// @updateURL    https://raw.githubusercontent.com/GadgetScript/Winterwunderland-Userscript/main/winterwunderland.user.js
// @downloadURL  https://raw.githubusercontent.com/GadgetScript/Winterwunderland-Userscript/main/winterwunderland.user.js
// @match        *://*/*
// @run-at       document-start
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// ==/UserScript==

(function () {
  'use strict';

  const NACHRICHT = '__winterwunderland';

  // Liefert das Element, das wirklich fokussiert ist (auch innerhalb von Shadow DOM)
  function echtesZiel(e) {
    const pfad = typeof e.composedPath === 'function' ? e.composedPath() : null;
    return (pfad && pfad[0]) || e.target;
  }
  // ESC wird nur ignoriert, wenn gerade Text in einem Feld steht (dort leert ESC oft das Feld)
  function escBlockiert(t) {
    if (!t || !t.tagName) return false;
    if (t.isContentEditable) return true;
    if (/^(INPUT|TEXTAREA)$/.test(t.tagName)) return !!t.value;
    return false;
  }
  // Tasten erkennen, mit e.code als Rückfall (manche Seiten/Layouts liefern abweichende e.key)
  const istEsc = (e) => e.key === 'Escape' || e.key === 'Esc' || e.code === 'Escape';
  const istStrg = (e) => e.key === 'Control' || e.code === 'ControlLeft' || e.code === 'ControlRight';
  // Läuft auf dieser Seite gerade ein Video, bei dem der Schnee stören würde?
  function videoLaeuft() {
    if (document.fullscreenElement || document.webkitFullscreenElement) return true;
    for (const v of document.getElementsByTagName('video')) {
      if (v.paused || v.ended || v.readyState < 3) continue;
      if (v.muted && v.loop) continue;              // dekorative Hintergrundvideos ignorieren
      const r = v.getBoundingClientRect();
      if (r.width < 200 || r.height < 150) continue;
      if (r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) continue;
      return true;
    }
    return false;
  }
  function rahmenVersatz(quelle) {
    for (const f of document.querySelectorAll('iframe, frame')) {
      if (f.contentWindow === quelle) {
        const r = f.getBoundingClientRect();
        return { x: r.left + f.clientLeft, y: r.top + f.clientTop };
      }
    }
    return null;
  }

  // In eingebetteten Frames (Videos, Chats, Werbung ...) landen Tastendrücke und
  // Mausbewegungen nicht im Hauptfenster. Dort leitet das Skript sie nur nach oben weiter.
  if (window.top !== window.self) {
    let mx = -1, my = -1, strgGesendet = false;
    const senden = (daten) => { try { window.parent.postMessage(Object.assign({ [NACHRICHT]: 1 }, daten), '*'); } catch (_) { /* ignorieren */ } };
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (istEsc(e)) senden({ typ: 'esc', blockiert: escBlockiert(echtesZiel(e)) });
      else if (istStrg(e)) senden({ typ: 'strgAn', x: mx, y: my, altgr: e.getModifierState && e.getModifierState('AltGraph') });
      else senden({ typ: 'taste' });
    }, true);
    window.addEventListener('keyup', (e) => { if (istStrg(e)) senden({ typ: 'strgAus' }); }, true);
    window.addEventListener('mousemove', (e) => {
      mx = e.clientX;
      my = e.clientY;
      if (e.ctrlKey || strgGesendet) senden({ typ: 'maus', x: mx, y: my, strg: e.ctrlKey });
      strgGesendet = e.ctrlKey;
    }, { capture: true, passive: true });
    window.addEventListener('message', (ev) => {
      const d = ev.data;
      if (!d || d[NACHRICHT] !== 1 || ev.source === window.parent) return;
      const v = rahmenVersatz(ev.source);
      const weiter = Object.assign({}, d);
      if (typeof d.x === 'number' && d.x >= 0) {
        if (!v) { delete weiter.x; delete weiter.y; } else { weiter.x = d.x + v.x; weiter.y = d.y + v.y; }
      }
      senden(weiter);
    });
    // Videos in eingebetteten Playern (YouTube, Vimeo ...) melden
    const rahmenId = Math.random().toString(36).slice(2);
    let videoVorher = false;
    setInterval(() => {
      const aktiv = videoLaeuft();
      if (aktiv || videoVorher) senden({ typ: 'video', aktiv, id: rahmenId });
      videoVorher = aktiv;
    }, 1000);
    return;
  }
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  /* =====================================================================
   *  EINSTELLUNGEN
   * ===================================================================== */
  const CONFIG = {
    maxDPR: 2,                 // Renderauflösung (2 = scharf auf HiDPI, 1 = sparsamer)
    leistung: {
      maxFPS: 60,              // Bildrate begrenzen (spart auf 120/144-Hz-Monitoren viel Leistung)
      autoQualitaet: true,     // bei Ruckeln automatisch Auflösung, Flockenzahl und Bildrate senken
    },
    zIndex: 2147483646,

    flocken: {
      dichteHinten: 0.00008,   // kleine, ferne Flocken (Unschärfe-Ebene)
      dichteMitte: 0.00005,    // mittlere Flocken, teils Kristalle
      dichteVorne: 0.000012,   // große, rotierende Schneekristalle
      maxGesamt: 650,
    },

    wind: {
      staerke: 1,              // Multiplikator für den Grundwind
      boeenAbstand: [18, 40],  // Sekunden zwischen Böen
      boeenStaerke: [30, 75],  // px/s
    },

    tannen: {
      aktiv: true,
      proSeite: [1, 2],        // Anzahl Tannen je Bildschirmrand
      lichter: true,
      lametta: true,
      schneeRutschen: true,    // ab und zu rutscht Schnee von den Ästen
    },

    rodeln: {
      aktiv: true,
      ersterNach: 45,
      intervall: [60, 120],
      fahrten: [2, 4],         // Abfahrten pro Besuch
      mindestBoden: 8,
      groesse: [1.5, 1.7],     // Größe der Kinder (1 = klein, 1.6 = passend zu den Schneemännern)
      singen: {
        aktiv: true,           // Kinder singen an einer Tanne „O Tannenbaum“
        anteil: 0.33,          // Anteil der Besuche mit Singen (0 bis 1)
        strophen: [1, 2],      // zufällig 1 oder 2 Strophen
        schief: 0.4,           // Chance, dass ein Kind einmal schief singt
        danachRodeln: 0.5,     // Chance, dass sie nach dem Lied noch rodeln
      },
      schlacht: {
        aktiv: true,           // Kinder liefern sich eine Schneeballschlacht mit einem Schneemann
        anteil: 0.33,          // Anteil der Besuche mit Schlacht (braucht einen fertigen Schneemann)
        wuerfe: [6, 10],       // Würfe der Kinder, danach kommt der große Schneeball
      },
    },

    pinguin: {
      aktiv: true,
      ersterNach: 150,         // seltener Gast
      intervall: [240, 480],
    },

    schild: {
      aktiv: true,
      seite: 'links',          // Seite des Heiligabend-Schilds, das Silvester-Schild steht gegenüber
      abMonat: 11,             // ab diesem Monat zählt das Schild bis Heiligabend (11 = November)
      silvesterAb: 25,         // ab diesem Tag im Dezember erscheint das Silvester-Schild
    },

    rotkehlchen: {
      aktiv: true,
      max: 2,                  // gleichzeitig sichtbare Vögel
      ersterNach: 15,
      intervall: [25, 50],
    },

    hase: {
      aktiv: true,
      ersterNach: 20,
      intervall: [40, 80],
      max: 2,                  // höchstens so viele Hasen gleichzeitig
      paarChance: 0.35,        // Chance, dass kurz nach einem Hasen ein zweiter kommt
      schneehase: true,        // jeder zweite Hase hat weißes Winterfell
    },

    boden: {
      aktiv: true,
      spalte: 2,               // Auflösung der Schneedecke in px
      zielHoehe: 38,           // mittlere Höhe, bei der das Wachstum abflacht
      maxVerwehung: 80,        // maximale Höhe einer Verwehung
      wachstum: 1,             // Multiplikator für die Wachstumsgeschwindigkeit
      grundZuwachs: 0.07,      // px/s, simuliert den Schnee der fernen Flocken
      boeschung: 1.1,          // maximale Steigung (Höhe pro Spalte), höher = steilere Wechten
    },

    eiszapfen: {
      aktiv: true,
      maxLaenge: 62,
      wachstumsDauer: 150,     // Sekunden bis ein Zapfen ausgewachsen ist
      tropfen: false, // Eiszapfen tropfen (standardmäßig aus)
      tropfenAbstand: [30, 80], // Sekunden zwischen zwei Tropfen je Zapfen
      maxTropfen: 3,           // höchstens so viele Tropfen gleichzeitig
      abbrechen: true,
    },

    schlitten: {
      aktiv: true,
      ersterNach: 12,          // Sekunden nach dem Laden
      intervall: [60, 100],    // Sekunden zwischen zwei Überflügen
      geschenke: [1, 3],       // min/max verlorene Geschenke pro Flug
    },

    geschenk: { sinkDauer: 35 },

    schneemann: {
      aktiv: true,
      max: 5,
      ersterNach: 30,
      intervall: [35, 60],
      mindestBoden: 6,         // mittlere Schneehöhe, ab der gebaut wird
    },

    schneeball: {
      aktiv: true,
      intervall: [25, 45],     // Sekunden zwischen zwei Schlachten
      wuerfe: [5, 10],         // Würfe pro Schlacht
    },

    schieber: {
      aktiv: true,
      breite: 46,
      cursorAusblenden: true,  // Mauszeiger verstecken, solange STRG gehalten wird
    },

    esc: {
      aktiv: true,
      modus: 'einfach',        // 'einfach' oder 'doppelt' (zweimal ESC innerhalb 0,45 s)
      merken: 'seite',         // 'seite' = pro Website merken, 'global' = für alle Seiten, 'nie' = nicht merken
    },

    scrollWind: {
      aktiv: true,
      staerke: 1,              // wie stark Scrollen die Flocken mitreißt
      bodenAufwirbeln: true,   // kräftiges Scrollen wirbelt auch Schnee vom Boden auf
    },

    videoPause: {
      aktiv: true,             // Schnee ausblenden, solange ein Video läuft oder etwas im Vollbild ist
      nachlauf: 1.5,           // Sekunden nach Videoende, bis der Schnee zurückkommt
    },

    menue: {
      aktiv: true,             // Radialmenü oben rechts (beim Darüberfahren sichtbar, mit der Maus verschiebbar)
      ruhe: 0.12,              // Deckkraft des Menüknopfs, solange die Maus nicht darauf ist
      vorspulen: 60,           // so viel schneller wächst der Boden, solange die Vorspultaste gehalten wird
    },

    sturm: {
      aktiv: true,             // Schneesturm über das Menü
      dauer: 20,               // Sekunden
      wind: 110,               // px/s zusätzlicher Wind
      dichte: 0.00009,         // zusätzliche Flocken pro px²
    },

    nacht: {
      aktiv: true,             // Tag/Nacht über das Menü umschaltbar (wird gemerkt)
      himmel: 0.55,            // Deckkraft des Nachthimmels am oberen Rand
      mond: 0.55,              // Deckkraft des Mondes
      abdunkeln: 0.25,         // wie stark die Szene nachts bläulich abgedunkelt wird
      polarlicht: true,
      sternschnuppen: true,
    },

    sprechblasen: true,
  };

  /* =====================================================================
   *  HILFSFUNKTIONEN
   * ===================================================================== */
  const gmGet = typeof GM_getValue === 'function' ? GM_getValue : (k, d) => d;
  const gmSet = typeof GM_setValue === 'function' ? GM_setValue : () => {};
  const gmMenu = typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : () => {};

  const TAU = Math.PI * 2;
  const rnd = (a, b) => Math.random() * (b - a) + a;
  const rndInt = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  function easeOutBounce(x) {
    const n1 = 7.5625, d1 = 2.75;
    if (x < 1 / d1) return n1 * x * x;
    if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
    if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
    return n1 * (x -= 2.625 / d1) * x + 0.984375;
  }
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    return c;
  }
  function rr(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function stern(g, x, y, r) {
    g.beginPath();
    g.moveTo(x, y - r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.quadraticCurveTo(x, y, x, y + r);
    g.quadraticCurveTo(x, y, x - r, y);
    g.quadraticCurveTo(x, y, x, y - r);
    g.fill();
  }

  /* =====================================================================
   *  ZUSTAND
   * ===================================================================== */
  let canvas = null, ctx = null, W = 0, H = 0, dpr = 1;
  let rafId = null, letzteZeit = null, simZeit = 0;
  let laeuft = false;      // Overlay global aktiv (Tampermonkey-Menü)
  let sichtbar = true;     // per ESC umschaltbar (wird gemerkt)
  let videoPause = false;  // automatisch, solange ein Video läuft
  let resizeTimer = null, wachTimer = null;

  /* =====================================================================
   *  SPRITES (vorgerenderte Schneeflocken)
   * ===================================================================== */
  const SPR = { weich: null, kristalle: [] };

  function spritesErzeugen() {
    if (SPR.weich) return;
    const s = 64;
    const c = makeCanvas(s, s), g = c.getContext('2d');
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.42, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.66, 'rgba(232,241,255,0.5)');
    gr.addColorStop(0.84, 'rgba(70,95,130,0.16)');
    gr.addColorStop(1, 'rgba(70,95,130,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
    SPR.weich = c;
    for (let i = 0; i < 10; i++) SPR.kristalle.push(kristallErzeugen(128, i));
  }

  // Erzeugt einen sechsstrahligen Schneekristall (Dendrit, Farn, Sternplatte, Sektorplatte)
  function kristallErzeugen(s, v) {
    const c = makeCanvas(s, s), g = c.getContext('2d');
    const R = s * 0.4;
    const typ = v % 4;
    g.translate(s / 2, s / 2);
    g.lineCap = 'round';
    g.lineJoin = 'round';

    const aeste = [];
    const anzahl = typ === 1 ? 6 : rndInt(2, 4);
    for (let k = 0; k < anzahl; k++) {
      aeste.push({ pos: typ === 1 ? 0.2 + k * 0.12 : rnd(0.22, 0.82), len: rnd(0.16, 0.4), w: rnd(52, 64) * Math.PI / 180 });
    }
    aeste.sort((a, b) => a.pos - b.pos);
    aeste.forEach((a) => { a.len *= 1.2 - a.pos * 0.8; });
    const spitzePlatte = typ === 2 || Math.random() < 0.25;

    const plattenPfad = (r) => {
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3 - Math.PI / 2;
        if (k === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
    };

    const armPfad = () => {
      g.beginPath();
      for (let arm = 0; arm < 6; arm++) {
        g.save();
        g.rotate(arm * Math.PI / 3);
        g.moveTo(0, 0);
        g.lineTo(0, -R);
        for (const a of aeste) {
          const y = -R * a.pos, l = R * a.len;
          for (const sg of [-1, 1]) {
            g.moveTo(0, y);
            g.lineTo(sg * Math.sin(a.w) * l, y - Math.cos(a.w) * l);
            if (typ === 1 && l > R * 0.12) {
              // feine Seitenäste (Farn)
              const mx = sg * Math.sin(a.w) * l * 0.55, my = y - Math.cos(a.w) * l * 0.55;
              g.moveTo(mx, my);
              g.lineTo(mx + sg * l * 0.18, my - l * 0.22);
            }
          }
        }
        g.restore();
      }
    };

    const flaechen = () => {
      g.fillStyle = 'rgba(235,245,255,0.28)';
      if (typ === 3) { plattenPfad(R * 0.72); g.fill(); }
      if (typ === 2 || typ === 3) { plattenPfad(R * 0.26); g.fill(); }
      if (spitzePlatte) {
        for (let arm = 0; arm < 6; arm++) {
          g.save();
          g.rotate(arm * Math.PI / 3);
          g.translate(0, -R * 0.92);
          plattenPfad(R * 0.11);
          g.fill();
          g.restore();
        }
      }
    };

    // 1. dunkler Rand, damit Kristalle auch auf weißen Seiten sichtbar sind
    g.save();
    g.shadowColor = 'rgba(15,35,70,0.6)';
    g.shadowBlur = s * 0.045;
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = s * 0.034;
    flaechen();
    armPfad();
    g.stroke();
    g.restore();
    // 2. bläuliches Leuchten
    g.save();
    g.shadowColor = 'rgba(185,215,255,0.95)';
    g.shadowBlur = s * 0.06;
    g.strokeStyle = 'rgba(245,250,255,0.95)';
    g.lineWidth = s * 0.022;
    armPfad();
    g.stroke();
    g.restore();
    // 3. heller Kern
    g.strokeStyle = '#ffffff';
    g.lineWidth = s * 0.011;
    armPfad();
    g.stroke();
    if (typ === 2 || typ === 3) {
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = s * 0.008;
      plattenPfad(R * 0.26);
      g.stroke();
    }
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(0, 0, s * 0.02, 0, TAU);
    g.fill();
    return c;
  }

  /* =====================================================================
   *  WIND
   * ===================================================================== */
  const WIND = { aktuell: 0, boeAnteil: 0, boeen: [], naechsteBoe: rnd(8, 15) };

  function windBasis() {
    return 13 * Math.sin(simZeit * 0.027) + 6 * Math.sin(simZeit * 0.071 + 1.3) + 4;
  }
  function windUpdate(dt) {
    WIND.naechsteBoe -= dt;
    if (WIND.naechsteBoe <= 0) {
      const b = Math.sign(windBasis()) || 1;
      const richtung = Math.random() < 0.75 ? b : -b;
      WIND.boeen.push({ start: simZeit, dauer: rnd(7, 12), staerke: richtung * rnd(CONFIG.wind.boeenStaerke[0], CONFIG.wind.boeenStaerke[1]) });
      WIND.naechsteBoe = rnd(CONFIG.wind.boeenAbstand[0], CONFIG.wind.boeenAbstand[1]);
    }
    let boe = 0;
    WIND.boeen = WIND.boeen.filter((b) => {
      const t = (simZeit - b.start) / b.dauer;
      if (t > 1) return false;
      boe += b.staerke * Math.pow(Math.sin(Math.PI * t), 2);
      return true;
    });
    WIND.boeAnteil = boe;
    WIND.aktuell = (windBasis() + boe + STURM.wind * STURM.anteil) * CONFIG.wind.staerke;
  }

  /* =====================================================================
   *  SCHNEEDECKE MIT VERWEHUNGEN
   * ===================================================================== */
  const B = {
    cw: 2, n: 0,
    h: new Float32Array(0),       // Schneehöhe pro Spalte
    profil: new Float32Array(0),  // großräumiges Verwehungsprofil
    hind: new Uint8Array(0),      // Hindernisse (Schneemänner)
    ys: new Float32Array(0),
    mittel: 0, cache: null, cctx: null, cacheH: 0, cacheTimer: 0,
    windWeg: 0, phasen: null, profilTimer: 0, glitzer: [],
  };
  const KERN = [[0, 1], [-1, 0.7], [1, 0.7], [-2, 0.4], [2, 0.4], [-3, 0.15], [3, 0.15]];
  const KERN_SUMME = 3.5;

  function bodenInit() {
    B.cw = CONFIG.boden.spalte;
    const n = Math.ceil(W / B.cw) + 2;
    const alt = B.h;
    B.h = new Float32Array(n);
    if (alt.length) for (let i = 0; i < n; i++) B.h[i] = alt[Math.min(i, alt.length - 1)];
    B.n = n;
    B.profil = new Float32Array(n);
    B.hind = new Uint8Array(n);
    B.ys = new Float32Array(n);
    if (!B.phasen) {
      B.phasen = { l1: rnd(520, 820), l2: rnd(230, 360), l3: rnd(110, 170), p1: rnd(0, TAU), p2: rnd(0, TAU), p3: rnd(0, TAU) };
    }
    B.cacheH = Math.ceil(CONFIG.boden.maxVerwehung * 1.5 + 24);
    // Die weiche Schneedecke braucht keine HiDPI-Auflösung: 1x spart bis zu 75 % Pixel
    B.dpr = Math.min(dpr, 1);
    B.cache = makeCanvas(W * B.dpr, B.cacheH * B.dpr);
    B.cctx = B.cache.getContext('2d');
    B.gez = new Float32Array(n).fill(-1);
    profilBerechnen();
    B.glitzer = [];
    for (let i = 0; i < Math.round(W / 28); i++) B.glitzer.push({ x: rnd(0, W), ph: rnd(0, TAU), sp: rnd(1.5, 4), dy: rnd(1, 7) });
    B.cacheTimer = 0;
  }

  function profilBerechnen() {
    const P = B.phasen, s = B.windWeg * 0.1;
    const dir = WIND.aktuell >= 0 ? 1 : -1;
    for (let i = 0; i < B.n; i++) {
      const x = i * B.cw;
      const p = 0.5 * Math.sin((x - s) * TAU / P.l1 + P.p1)
              + 0.3 * Math.sin((x - s * 0.7) * TAU / P.l2 + P.p2)
              + 0.2 * Math.sin((x - s * 0.4) * TAU / P.l3 + P.p3);
      let f = clamp(1 + 0.95 * p, 0.12, 2.4);
      const randAbstand = dir > 0 ? W - x : x;            // Schnee staut sich am Rand in Windrichtung
      if (randAbstand < 150) f *= 1 + 1.1 * (1 - randAbstand / 150);
      B.profil[i] = f;
    }
  }

  function hoeheBei(x) {
    if (!B.n) return 0;
    const f = x / B.cw;
    const i = clamp(Math.floor(f), 0, B.n - 1), j = Math.min(B.n - 1, i + 1);
    return lerp(B.h[i], B.h[j], clamp(f - i, 0, 1));
  }
  function oberflaecheY(x) { return H - hoeheBei(x); }

  function ablegen(i, menge) {
    if (!(menge > 0)) return;
    const max = CONFIG.boden.maxVerwehung * 1.5;
    for (const [d, f] of KERN) {
      const j = i + d;
      if (j >= 0 && j < B.n) B.h[j] = Math.min(max, B.h[j] + menge * f);
    }
  }

  function imWindschatten(i, dir) {
    for (let k = 1; k <= 16; k++) {
      const j = i - dir * k;
      if (j < 0 || j >= B.n) return false;
      if (B.hind[j]) return true;
    }
    return false;
  }

  // Eine Flocke landet: Sie wird vom Wind über die Oberfläche geweht (Saltation)
  // und bleibt bevorzugt hinter Kanten (Lee) oder vor Hindernissen liegen.
  function landung(x, menge) {
    if (!B.n || !CONFIG.boden.aktiv) return;
    let i = clamp(Math.round(x / B.cw), 0, B.n - 1);
    const w = WIND.aktuell, dir = w >= 0 ? 1 : -1;
    let hops = Math.floor(Math.abs(w) / 20 * rnd(0.3, 1.7));
    if (imWindschatten(i, dir)) hops = 0;
    while (hops-- > 0) {
      const j = i + dir * 2;
      if (j < 1 || j > B.n - 2 || B.hind[j]) break;
      const d = B.h[j] - B.h[i];
      if (d < -0.5) { i = j; break; }
      if (d > 0.6 && Math.random() < 0.55) break;
      i = j;
    }
    const ziel = CONFIG.boden.zielHoehe;
    const global = B.mittel > ziel ? clamp(1 - (B.mittel - ziel) / (ziel * 0.4), 0.03, 1) : 1;
    const lokal = clamp(1 - B.h[i] / CONFIG.boden.maxVerwehung, 0, 1);
    ablegen(i, menge * CONFIG.boden.wachstum * global * (0.25 + 0.75 * lokal) * B.profil[i]);
  }

  function bodenUpdate(dt) {
    if (!CONFIG.boden.aktiv || !B.n) return;
    B.windWeg += WIND.aktuell * dt;
    B.profilTimer -= dt;
    if (B.profilTimer <= 0) { profilBerechnen(); B.profilTimer = 0.5; }

    B.hind.fill(0);
    for (const sm of SM) {
      if (sm.bauZeit < 4) continue;
      const r = 18 * sm.s;
      const a = Math.max(0, Math.floor((sm.x - r) / B.cw)), e = Math.min(B.n - 1, Math.ceil((sm.x + r) / B.cw));
      for (let i = a; i <= e; i++) B.hind[i] = 1;
    }

    const ziel = CONFIG.boden.zielHoehe, maxV = CONFIG.boden.maxVerwehung;
    const global = B.mittel > ziel ? clamp(1 - (B.mittel - ziel) / (ziel * 0.4), 0, 1) : 1;
    // Vorspultaste gehalten: deutlich schneller. Sonst folgt der Zuwachs dem Schneefall (aus = kein Zuwachs, Sturm = mehr)
    const faktor = VORSPUL.an ? CONFIG.menue.vorspulen : SCHNEEFALL.anteil * (1 + 3 * STURM.anteil);
    const zu = CONFIG.boden.grundZuwachs * CONFIG.boden.wachstum * dt * global * faktor;
    let summe = 0;
    for (let i = 0; i < B.n; i++) {
      if (zu > 0) B.h[i] += zu * B.profil[i] * clamp(1 - B.h[i] / maxV, 0, 1);
      summe += B.h[i];
    }
    B.mittel = summe / B.n;

    windErosion(dt);
    entspannen();
    glaetten();
  }

  // leichte Diffusion: entfernt kleine Zacken, große Verwehungen bleiben erhalten
  function glaetten() {
    const h = B.h, n = B.n, D = 0.05;
    let vorher = h[0];
    for (let i = 1; i < n - 1; i++) {
      const akt = h[i];
      h[i] = akt + D * (vorher + h[i + 1] - 2 * akt);
      vorher = akt;
    }
  }

  // Böen tragen Schnee von Kuppen und Luvhängen ab und lagern ihn im Lee wieder ab
  function windErosion(dt) {
    const g = Math.abs(WIND.boeAnteil) / 70;
    if (g < 0.4) return;
    const dir = WIND.aktuell >= 0 ? 1 : -1;
    const anzahl = Math.floor(B.n * 0.3 * g * dt) + (Math.random() < 0.3 ? 1 : 0);
    for (let k = 0; k < anzahl; k++) {
      const i = rndInt(3, B.n - 4);
      if (B.h[i] < 2.5) continue;
      const luv = B.h[i] - B.h[i - dir * 2];
      if (luv < -0.2) continue;
      const e = Math.min(B.h[i] * 0.1, rnd(0.3, 1) * g);
      B.h[i] -= e;
      partikel({
        typ: 'staub', x: i * B.cw, y: H - B.h[i] - 1,
        vx: WIND.aktuell * rnd(0.6, 0.9), vy: -rnd(8, 25) * g,
        r: rnd(0.7, 1.4), life: rnd(1, 2.2), masse: e / KERN_SUMME * 2.2,
      });
    }
  }

  function entspannen() {
    const maxD = CONFIG.boden.boeschung * B.cw, h = B.h, n = B.n;
    for (let i = 0; i < n - 1; i++) {
      const d = h[i] - h[i + 1];
      if (d > maxD) { const t = (d - maxD) * 0.3; h[i] -= t; h[i + 1] += t; }
      else if (d < -maxD) { const t = (-d - maxD) * 0.3; h[i + 1] -= t; h[i] += t; }
    }
    for (let i = n - 2; i >= 0; i--) {
      const d = h[i] - h[i + 1];
      if (d > maxD) { const t = (d - maxD) * 0.3; h[i] -= t; h[i + 1] += t; }
      else if (d < -maxD) { const t = (-d - maxD) * 0.3; h[i + 1] -= t; h[i] += t; }
    }
  }

  function bodenCacheZeichnen() {
    const g = B.cctx, ch = B.cacheH, h = B.h, n = B.n, cw = B.cw, ys = B.ys;
    B.gez.set(h);
    g.setTransform(B.dpr, 0, 0, B.dpr, 0, 0);
    g.clearRect(0, 0, W, ch);
    let max = 0;
    for (let i = 0; i < n; i++) {
      const hs = h[Math.max(0, i - 1)] * 0.25 + h[i] * 0.5 + h[Math.min(n - 1, i + 1)] * 0.25;
      ys[i] = ch - hs;
      if (hs > max) max = hs;
    }
    if (max < 0.4) return;

    const pfad = () => {
      g.beginPath();
      g.moveTo(-2, ch + 2);
      g.lineTo(-2, ys[0]);
      for (let i = 0; i < n; i++) g.lineTo(i * cw, ys[i]);
      g.lineTo(W + 2, ys[n - 1]);
      g.lineTo(W + 2, ch + 2);
      g.closePath();
    };

    // dunkler Saum über der Kante (ersetzt den teuren Schattenblur)
    const kante = () => {
      g.beginPath();
      g.moveTo(-2, ys[0]);
      for (let i = 0; i < n; i++) g.lineTo(i * cw, ys[i]);
      g.lineTo(W + 2, ys[n - 1]);
    };
    kante();
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(15,35,70,0.07)';
    g.lineWidth = 9;
    g.stroke();
    g.strokeStyle = 'rgba(15,35,70,0.13)';
    g.lineWidth = 4;
    g.stroke();
    pfad();
    const gr = g.createLinearGradient(0, ch - CONFIG.boden.maxVerwehung, 0, ch);
    gr.addColorStop(0, '#fcfdff');
    gr.addColorStop(0.55, '#eef4fb');
    gr.addColorStop(1, '#d2dfee');
    g.fillStyle = gr;
    g.fill();

    // Licht von oben links: Leehänge bläulich, Luvhänge hell
    g.save();
    pfad();
    g.clip();
    // benachbarte Spalten mit gleicher Helligkeit werden zu einem Rechteck zusammengefasst
    const sp = 5;
    const streifen = (farbe, alphaFn, tiefe) => {
      g.fillStyle = farbe;
      let start = -1, stufe = 0, oben = 0;
      const abschliessen = (ende) => {
        if (start >= 0 && stufe > 0) {
          g.globalAlpha = stufe / 20;
          g.fillRect(start * cw - 0.3, oben, (ende - start) * cw + 0.6, tiefe + 6);
        }
      };
      for (let i = sp; i < n - sp; i++) {
        const st = Math.round(alphaFn((ys[i + sp] - ys[i - sp]) / (2 * sp * cw)) * 20);
        if (st !== stufe) { abschliessen(i); start = i; stufe = st; oben = ys[i]; }
        else if (ys[i] < oben) oben = ys[i];
      }
      abschliessen(n - sp);
    };
    streifen('rgb(118,148,200)', (s) => (s > 0.03 ? Math.min(0.3, (s - 0.03) * 0.45) : 0), 30);
    streifen('#ffffff', (s) => (s < -0.03 ? Math.min(0.6, (-s - 0.03) * 0.8) : 0), 14);
    g.restore();

    // Oberkante
    g.beginPath();
    g.moveTo(0, ys[0] + 2.5);
    for (let i = 1; i < n; i++) g.lineTo(i * cw, ys[i] + 2.5);
    g.strokeStyle = 'rgba(180,202,230,0.45)';
    g.lineWidth = 1;
    g.stroke();
    g.beginPath();
    g.moveTo(0, ys[0]);
    for (let i = 1; i < n; i++) g.lineTo(i * cw, ys[i]);
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 1.4;
    g.stroke();
  }

  function bodenRender(dt) {
    if (!CONFIG.boden.aktiv || !B.cache) return;
    B.cacheTimer -= dt;
    if (B.cacheTimer <= 0) {
      B.cacheTimer = SCH.aktiv ? 0 : 0.1;
      // nur neu zeichnen, wenn sich die Schneedecke sichtbar verändert hat
      const schwelle = SCH.aktiv ? 0.05 : 0.25;
      let geaendert = false;
      for (let i = 0; i < B.n; i++) if (Math.abs(B.h[i] - B.gez[i]) > schwelle) { geaendert = true; break; }
      if (geaendert) bodenCacheZeichnen();
    }
    ctx.drawImage(B.cache, 0, H - B.cacheH, W, B.cacheH);

    // Glitzern
    ctx.fillStyle = '#ffffff';
    for (const gl of B.glitzer) {
      const hh = hoeheBei(gl.x);
      if (hh < 4) continue;
      const v = Math.sin(simZeit * gl.sp + gl.ph);
      if (v < 0.82) continue;
      ctx.globalAlpha = (v - 0.82) / 0.18;
      stern(ctx, gl.x, H - hh + Math.min(gl.dy, hh * 0.6), 2.4);
      if (v > 0.995) { gl.x = rnd(0, W); gl.dy = rnd(1, 7); }
    }
    ctx.globalAlpha = 1;
  }

  /* =====================================================================
   *  EISZAPFEN
   * ===================================================================== */
  const E = {
    zapfen: [], kante: new Float32Array(0), kStep: 4, cache: null, cctx: null, cacheH: 0,
    dirty: true, timer: 0, tropfen: [], fallend: [], bruchTimer: rnd(70, 130), glanz: null, glanzTimer: 1,
  };

  function eisInit() {
    if (!CONFIG.eiszapfen.aktiv) return;
    E.cacheH = Math.ceil(CONFIG.eiszapfen.maxLaenge + 24);
    E.cache = makeCanvas(W * dpr, E.cacheH * dpr);
    E.cctx = E.cache.getContext('2d');
    E.rand = makeCanvas(W * dpr, 24 * dpr);
    E.randDirty = true;
    const nK = Math.ceil(W / E.kStep) + 2;
    E.kante = new Float32Array(nK);
    const ph = [rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)];
    for (let k = 0; k < nK; k++) {
      const x = k * E.kStep;
      E.kante[k] = 7 + 2.2 * Math.sin(x / 37 + ph[0]) + 1.6 * Math.sin(x / 13 + ph[1]) + 1.3 * Math.sin(x / 71 + ph[2]) + rnd(-0.35, 0.35);
    }
    E.zapfen = [];
    E.tropfen = [];
    let x = rnd(6, 18);
    while (x < W - 4) {
      const ziel = 5 + (CONFIG.eiszapfen.maxLaenge - 5) * Math.pow(Math.random(), 1.9);
      E.zapfen.push({ x, ziel, laenge: ziel * rnd(0.08, 0.3), breite: rnd(3, 6) + ziel * 0.07, tempo: rnd(0.6, 1.4), seed: rnd(0, 100), tropfT: rnd(8, CONFIG.eiszapfen.tropfenAbstand[1]) });
      x += rnd(9, 34);
    }
    E.dirty = true;
  }

  function kanteBei(x) {
    if (!E.kante.length) return 0;
    return E.kante[clamp(Math.round(x / E.kStep), 0, E.kante.length - 1)];
  }

  function zapfenPfad(g, x, top, L, b, seed) {
    const m = Math.max(4, Math.ceil(L / 3));
    g.beginPath();
    for (let j = 0; j <= m; j++) {
      const t = j / m;
      const hw = b / 2 * Math.pow(1 - t, 0.8) * (1 + 0.13 * Math.sin(t * 17 + seed));
      const xo = Math.sin(t * 3 + seed) * 0.7 * t;
      if (j === 0) g.moveTo(x - hw + xo, top + L * t); else g.lineTo(x - hw + xo, top + L * t);
    }
    for (let j = m; j >= 0; j--) {
      const t = j / m;
      const hw = b / 2 * Math.pow(1 - t, 0.8) * (1 + 0.11 * Math.sin(t * 13 + seed + 1.7));
      const xo = Math.sin(t * 3 + seed) * 0.7 * t;
      g.lineTo(x + hw + xo, top + L * t);
    }
    g.closePath();
  }

  function zapfenFuellen(g, x, top, L, b, seed) {
    zapfenPfad(g, x, top, L, b, seed);
    const gr = g.createLinearGradient(x - b / 2, 0, x + b / 2, 0);
    gr.addColorStop(0, 'rgba(150,195,235,0.7)');
    gr.addColorStop(0.35, 'rgba(232,246,255,0.93)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.97)');
    gr.addColorStop(1, 'rgba(130,178,225,0.65)');
    g.fillStyle = gr;
    g.fill();
    g.strokeStyle = 'rgba(70,120,175,0.5)';
    g.lineWidth = 0.7;
    g.stroke();
    if (L > 6) {
      g.beginPath();
      g.moveTo(x - b * 0.13, top + 1);
      g.lineTo(x - b * 0.04, top + L * 0.7);
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = Math.max(0.7, b * 0.12);
      g.stroke();
    }
  }

  function eisCacheZeichnen() {
    const g = E.cctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, E.cacheH);
    for (const z of E.zapfen) {
      z.gezeichnet = z.laenge;
      if (z.laenge < 0.6) continue;
      zapfenFuellen(g, z.x, kanteBei(z.x) - 3, z.laenge + 3, z.breite, z.seed);
    }
  }

  // Die Schneekante ändert sich nie und wird nur einmal gezeichnet
  function eisRandZeichnen() {
    const g = E.rand.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, 24);
    g.beginPath();
    g.moveTo(-2, -2);
    for (let k = 0; k < E.kante.length; k++) g.lineTo(k * E.kStep, E.kante[k]);
    g.lineTo(W + 2, E.kante[E.kante.length - 1]);
    g.lineTo(W + 2, -2);
    g.closePath();
    const gr = g.createLinearGradient(0, 0, 0, 12);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(1, '#e8f0f9');
    g.save();
    g.shadowColor = 'rgba(15,35,70,0.38)';
    g.shadowBlur = 6;
    g.shadowOffsetY = 1;
    g.fillStyle = gr;
    g.fill();
    g.restore();
    g.beginPath();
    for (let k = 0; k < E.kante.length; k++) {
      if (k === 0) g.moveTo(0, E.kante[0] - 0.8); else g.lineTo(k * E.kStep, E.kante[k] - 0.8);
    }
    g.strokeStyle = 'rgba(165,192,225,0.75)';
    g.lineWidth = 1.1;
    g.stroke();
  }

  function zapfenAbbrechen(z, vx = rnd(-20, 20), vy = 0, vrot = rnd(-2.5, 2.5)) {
    if (z.laenge < 4) return false;
    E.fallend.push({ x: z.x, y: kanteBei(z.x), L: z.laenge, b: z.breite, seed: z.seed, rot: 0, vrot, vx, vy });
    z.laenge = 1.5;
    E.dirty = true;
    return true;
  }

  function eisUpdate(dt) {
    if (!CONFIG.eiszapfen.aktiv) return;
    let geaendert = false;
    const dauer = CONFIG.eiszapfen.wachstumsDauer;
    for (const z of E.zapfen) {
      if (z.laenge < z.ziel) {
        z.laenge = Math.min(z.ziel, z.laenge + z.ziel / dauer * z.tempo * dt);
        geaendert = true;
      }
      // nur längere Zapfen tropfen, und nie zu viele auf einmal
      if (CONFIG.eiszapfen.tropfen && z.laenge > 22) {
        z.tropfT -= dt;
        if (z.tropfT <= 0) {
          if (E.tropfen.length < CONFIG.eiszapfen.maxTropfen) {
            E.tropfen.push({ z, r: 0, zustand: 'wachsen', x: z.x, y: 0, vy: 0 });
            z.tropfT = rnd(CONFIG.eiszapfen.tropfenAbstand[0], CONFIG.eiszapfen.tropfenAbstand[1]);
          } else {
            z.tropfT = rnd(2, 6);
          }
        }
      }
    }
    E.timer -= dt;
    if (geaendert && E.timer <= 0) {
      E.timer = 1;
      // erst neu zeichnen, wenn ein Zapfen um mindestens einen halben Pixel gewachsen ist
      for (const z of E.zapfen) if (z.laenge - (z.gezeichnet || 0) >= 0.5) { E.dirty = true; break; }
    }

    for (let i = E.tropfen.length - 1; i >= 0; i--) {
      const t = E.tropfen[i];
      if (t.zustand === 'wachsen') {
        if (t.z.laenge < 10) { E.tropfen.splice(i, 1); continue; }
        t.r += dt * 1.5;
        t.x = t.z.x;
        t.y = kanteBei(t.z.x) + t.z.laenge + t.r * 0.7;
        if (t.r >= 2.1) t.zustand = 'fallen';
      } else {
        t.vy += 900 * dt;
        t.y += t.vy * dt;
        t.x += WIND.aktuell * 0.04 * dt;
        const oy = oberflaecheY(t.x);
        if (t.y >= oy - 1) {
          for (let k = 0; k < 5; k++) partikel({ typ: 'wasser', x: t.x, y: oy - 1, vx: rnd(-60, 60), vy: -rnd(60, 150), r: rnd(0.6, 1.3), life: 0.5, masse: 0 });
          E.tropfen.splice(i, 1);
        }
      }
    }

    if (CONFIG.eiszapfen.abbrechen) {
      E.bruchTimer -= dt;
      if (E.bruchTimer <= 0) {
        E.bruchTimer = rnd(70, 140);
        const lange = E.zapfen.filter((z) => z.laenge > 25);
        if (lange.length) {
          zapfenAbbrechen(pick(lange));
        }
      }
    }
    for (let i = E.fallend.length - 1; i >= 0; i--) {
      const f = E.fallend[i];
      f.vy += 800 * dt;
      f.y += f.vy * dt;
      f.x += f.vx * dt;
      f.rot += f.vrot * dt;
      const unten = f.y + f.L * 0.5 + Math.abs(Math.cos(f.rot)) * f.L * 0.5;
      const oy = oberflaecheY(f.x);
      if (unten >= oy) {
        for (let k = 0; k < 12; k++) partikel({ typ: 'splitter', x: f.x, y: oy - 2, vx: rnd(-140, 140), vy: -rnd(80, 260), r: rnd(1.5, 3.5), rot: rnd(0, TAU), vrot: rnd(-12, 12), life: rnd(0.6, 1.1), masse: 0 });
        puff(f.x, oy, 6, 0.8);
        E.fallend.splice(i, 1);
      }
    }

    E.glanzTimer -= dt;
    if (E.glanzTimer <= 0) {
      E.glanzTimer = rnd(0.4, 1.2);
      const k = E.zapfen.filter((z) => z.laenge > 10);
      if (k.length) {
        const z = pick(k);
        E.glanz = { z, t: 0, pos: rnd(0.15, 0.7) };
      }
    }
    if (E.glanz) { E.glanz.t += dt; if (E.glanz.t > 0.6) E.glanz = null; }
  }

  function eisRender() {
    if (!CONFIG.eiszapfen.aktiv || !E.cache) return;
    if (E.dirty) { eisCacheZeichnen(); E.dirty = false; }
    if (E.randDirty) { eisRandZeichnen(); E.randDirty = false; }
    ctx.drawImage(E.cache, 0, 0, W, E.cacheH);
    ctx.drawImage(E.rand, 0, 0, W, 24);

    if (E.glanz) {
      const z = E.glanz.z, a = Math.sin(E.glanz.t / 0.6 * Math.PI);
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffffff';
      stern(ctx, z.x - z.breite * 0.1, kanteBei(z.x) + z.laenge * E.glanz.pos, 4.5);
      ctx.globalAlpha = 1;
    }
    for (const t of E.tropfen) {
      ctx.fillStyle = 'rgba(160,205,250,0.9)';
      ctx.strokeStyle = 'rgba(60,110,170,0.55)';
      ctx.lineWidth = 0.6;
      const streck = t.zustand === 'fallen' ? Math.min(3, 1 + t.vy / 250) : 1;
      ctx.beginPath();
      ctx.ellipse(t.x, t.y, t.r * 0.8, t.r * streck, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.25, 0, TAU);
      ctx.fill();
    }
    for (const f of E.fallend) {
      ctx.save();
      ctx.translate(f.x, f.y + f.L / 2);
      ctx.rotate(f.rot);
      zapfenFuellen(ctx, 0, -f.L / 2, f.L, f.b, f.seed);
      ctx.restore();
    }
  }

  /* =====================================================================
   *  PARTIKEL
   * ===================================================================== */
  const P = [];
  function partikel(o) {
    o.t = 0;
    P.push(o);
    if (P.length > 1800) P.splice(0, P.length - 1600);
  }
  function puff(x, y, n, st = 1, vx0 = 0, masse = 0) {
    for (let i = 0; i < n; i++) {
      partikel({ typ: 'klumpen', x: x + rnd(-4, 4), y: y - rnd(0, 3), vx: vx0 + rnd(-90, 90) * st, vy: -rnd(40, 180) * st, r: rnd(1, 2.6), life: rnd(0.5, 1.2), masse });
    }
  }
  function partikelUpdate(dt) {
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.t += dt;
      let weg = p.t >= p.life;
      if (!weg) {
        switch (p.typ) {
          case 'klumpen': p.vy += 650 * dt; p.vx *= Math.exp(-1.2 * dt); break;
          case 'staub': p.vx += (WIND.aktuell * 0.9 - p.vx) * Math.min(1, dt * 1.2); p.vy += (25 - p.vy) * dt * 1.5; break;
          case 'funke': p.vy += 15 * dt; p.vx *= Math.exp(-0.8 * dt); break;
          case 'note': p.vx *= Math.exp(-1.5 * dt); break;
          case 'splitter': p.vy += 700 * dt; p.rot += p.vrot * dt; break;
          case 'wasser': p.vy += 700 * dt; break;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.typ !== 'funke' && p.typ !== 'note' && p.vy > 0 && p.t > 0.05 && p.y >= oberflaecheY(p.x)) {
          if (p.masse > 0 && p.x >= 0 && p.x < W) ablegen(Math.round(p.x / B.cw), p.masse);
          weg = true;
        }
        if (p.y > H + 30 || p.x < -80 || p.x > W + 80) weg = true;
      } else if (p.masse > 0 && p.x >= 0 && p.x < W) {
        ablegen(Math.round(p.x / B.cw), p.masse);
      }
      if (weg) { P[i] = P[P.length - 1]; P.pop(); }
    }
  }
  function partikelZeichnen(nurFunken) {
    for (const p of P) {
      if ((p.typ === 'funke') !== nurFunken) continue;
      const a = 1 - p.t / p.life;
      if (p.typ === 'klumpen') {
        ctx.globalAlpha = Math.min(1, a * 1.6) * 0.95;
        const d = p.r * 3.2;
        ctx.drawImage(SPR.weich, p.x - d / 2, p.y - d / 2, d, d);
      } else if (p.typ === 'staub') {
        ctx.globalAlpha = Math.min(1, a * 2) * 0.4;
        const d = p.r * 3.2;
        ctx.drawImage(SPR.weich, p.x - d / 2, p.y - d / 2, d, d);
      } else if (p.typ === 'funke') {
        const flackern = 0.6 + 0.4 * Math.sin(p.t * 28 + p.ph);
        const g = p.r * (5 + 3 * a);
        ctx.globalAlpha = a * 0.8 * flackern;
        ctx.drawImage(gluehSprite('#ffb703'), p.x - g, p.y - g, g * 2, g * 2);
        ctx.globalAlpha = Math.min(1, a * 1.4) * flackern;
        ctx.fillStyle = p.farbe;
        stern(ctx, p.x, p.y, p.r * (0.9 + a * 0.9));
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.35, 0, TAU);
        ctx.fill();
      } else if (p.typ === 'note') {
        ctx.globalAlpha = Math.min(1, a * 2);
        ctx.fillStyle = p.farbe || '#b23a2a';
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.textBaseline = 'middle';
        if (p.schief) {
          // schief gesungen: Note kippt und wackelt
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(0.6 + Math.sin(p.t * 14) * 0.35);
          ctx.font = '600 14px system-ui, sans-serif';
          ctx.fillText(p.text, 0, 0);
          ctx.restore();
        } else ctx.fillText(p.text, p.x, p.y);
      } else if (p.typ === 'splitter') {
        ctx.globalAlpha = Math.min(1, a * 2);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(0, -p.r);
        ctx.lineTo(p.r * 0.5, p.r * 0.7);
        ctx.lineTo(-p.r * 0.45, p.r * 0.5);
        ctx.closePath();
        ctx.fillStyle = 'rgba(215,238,255,0.95)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(70,120,175,0.6)';
        ctx.lineWidth = 0.5;
        ctx.stroke();
        ctx.restore();
      } else if (p.typ === 'wasser') {
        ctx.globalAlpha = a;
        ctx.fillStyle = 'rgba(140,195,250,0.9)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /* =====================================================================
   *  SPRECHBLASEN
   * ===================================================================== */
  const BL = [];
  function blase(text, anker, dauer = 1.9) {
    if (!CONFIG.sprechblasen || BL.length > 6) return;
    BL.push({ text, anker, t: 0, dauer, pos: null });
  }
  function blasenUpdate(dt) {
    for (let i = BL.length - 1; i >= 0; i--) {
      BL[i].t += dt;
      if (BL[i].t > BL[i].dauer) BL.splice(i, 1);
    }
  }
  function blasenZeichnen() {
    ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = 'middle';
    for (const b of BL) {
      const p = b.anker();
      if (p) b.pos = p;
      if (!b.pos) continue;
      const tw = ctx.measureText(b.text).width;
      const w = tw + 14, h = 21;
      const x = clamp(b.pos.x - w / 2, 4, W - w - 4);
      const y = Math.max(4, b.pos.y - h - 10);
      const ein = clamp(b.t / 0.15, 0, 1), aus = clamp((b.dauer - b.t) / 0.3, 0, 1);
      const tx = clamp(b.pos.x, x + 10, x + w - 10);
      ctx.save();
      ctx.globalAlpha = Math.min(ein, aus);
      const sc = 0.7 + 0.3 * easeOutBack(ein);
      ctx.translate(tx, y + h);
      ctx.scale(sc, sc);
      ctx.translate(-tx, -(y + h));
      ctx.shadowColor = 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = 4;
      rr(ctx, x, y, w, h, 9);
      ctx.fillStyle = 'rgba(255,255,255,0.97)';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(30,50,80,0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(tx - 5, y + h - 0.5);
      ctx.lineTo(tx, y + h + 7);
      ctx.lineTo(tx + 5, y + h - 0.5);
      ctx.fillStyle = 'rgba(255,255,255,0.97)';
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(tx - 4.4, y + h - 1.6, 8.8, 1.8);
      ctx.fillStyle = '#1d2b3a';
      ctx.fillText(b.text, x + 7, y + h / 2 + 0.5);
      ctx.restore();
    }
  }

  /* =====================================================================
   *  SCHNEEFLOCKEN
   * ===================================================================== */
  const EBENEN = {
    hinten: { groesse: [0.8, 1.8], tempo: [16, 32], alpha: [0.3, 0.6], wind: 0.5, sway: [3, 6], landet: false, kristall: 0, masse: 0 },
    mitte:  { groesse: [1.8, 3.6], tempo: [34, 62], alpha: [0.7, 0.95], wind: 0.8, sway: [5, 11], landet: true, kristall: 0.3, masse: 1.4 },
    vorne:  { groesse: [6, 13], tempo: [50, 82], alpha: [0.85, 1], wind: 1, sway: [8, 16], landet: true, kristall: 1, masse: 2.8 },
  };
  // Sturmflocken: zusätzliche Ebene, nur während eines Schneesturms
  EBENEN.sturm = { groesse: [1.4, 3.2], tempo: [70, 120], alpha: [0.6, 0.9], wind: 1.3, sway: [4, 9], landet: true, kristall: 0.15, masse: 1.2 };
  const FL = { hinten: [], mitte: [], vorne: [], sturm: [] };
  const FL_ZIEL = { hinten: 0, mitte: 0, vorne: 0, sturm: 0 };      // gewünschte Anzahl je Ebene
  const FL_NACHSCHUB = { hinten: 0, mitte: 0, vorne: 0, sturm: 0 };
  const FL_NAMEN = ['hinten', 'mitte', 'vorne', 'sturm'];
  const SCHNEEFALL = { an: true, anteil: 1 };

  function neueFlocke(ebene, oben) {
    const e = EBENEN[ebene];
    const r = rnd(e.groesse[0], e.groesse[1]);
    const t = (r - e.groesse[0]) / (e.groesse[1] - e.groesse[0]);
    const kristall = Math.random() < e.kristall;
    const f = {
      e, r, kristall,
      x: rnd(-20, W + 20), y: oben ? rnd(-70, -10) : rnd(-10, H),
      vy: lerp(e.tempo[0], e.tempo[1], t * 0.6 + Math.random() * 0.4),
      vx: WIND.aktuell * e.wind,
      windAnteil: rnd(0.8, 1.1),
      traegheit: rnd(0.5, 1.1),   // wie schnell die Flocke auf Windänderungen reagiert
      sway: rnd(e.sway[0], e.sway[1]), swayF: rnd(0.7, 1.5), phase: rnd(0, TAU),
      alpha: rnd(e.alpha[0], e.alpha[1]),
      rot: rnd(0, TAU), vrot: rnd(-0.7, 0.7), tumble: rnd(0, TAU), vtumble: rnd(0.25, 0.8),
      sprite: kristall ? pick(SPR.kristalle) : null,
      schubX: 0, schubY: 0,
    };
    // Sturmflocken wehen zum Teil von der Seite herein
    if (ebene === 'sturm' && oben && Math.random() < 0.6) {
      f.x = WIND.aktuell > 0 ? rnd(-30, -5) : W + rnd(5, 30);
      f.y = rnd(-10, H * 0.8);
    }
    return f;
  }
  // Ersetzt eine gelandete oder verschwundene Flocke durch eine neue von oben.
  // Sind mehr unterwegs als gewünscht (Schneefall aus, Sturm vorbei), entfällt sie einfach. true = entfernt
  function flockeErsetzen(arr, i, name, ziel) {
    if (arr.length > ziel) { arr[i] = arr[arr.length - 1]; arr.pop(); return true; }
    arr[i] = neueFlocke(name, true);
    return false;
  }
  function flockenAnpassen() {
    const A = W * H, F = CONFIG.flocken;
    const ziele = { hinten: A * F.dichteHinten, mitte: A * F.dichteMitte, vorne: A * F.dichteVorne };
    const summe = ziele.hinten + ziele.mitte + ziele.vorne;
    const k = (summe > F.maxGesamt ? F.maxGesamt / summe : 1) * (QUALI.stufe >= 2 ? 0.6 : 1);
    for (const name of Object.keys(ziele)) {
      const ziel = Math.round(ziele[name] * k), arr = FL[name];
      FL_ZIEL[name] = ziel;
      if (SCHNEEFALL.an) while (arr.length < ziel) arr.push(neueFlocke(name, false));
      if (arr.length > ziel) arr.length = ziel;
    }
  }
  function flockenUpdate(dt) {
    const dampf = Math.exp(-2.5 * dt);
    for (const name of FL_NAMEN) {
      const arr = FL[name];
      const ziel = SCHNEEFALL.an || name === 'sturm' ? FL_ZIEL[name] : 0;
      // Nachschub von oben (nach dem Einschalten des Schneefalls oder im Sturm), gleichmäßig verteilt
      if (arr.length < ziel) {
        FL_NACHSCHUB[name] += ziel * dt / (name === 'sturm' ? 3 : 6);
        while (FL_NACHSCHUB[name] >= 1 && arr.length < ziel) { arr.push(neueFlocke(name, true)); FL_NACHSCHUB[name]--; }
      } else FL_NACHSCHUB[name] = 0;
      for (let i = 0; i < arr.length; i++) {
        const f = arr[i];
        f.phase += f.swayF * dt;
        f.schubX *= dampf;
        f.schubY *= dampf;
        // Trägheit: die Flocke nähert sich dem Wind langsam an, statt ihm sofort zu folgen
        f.vx += (WIND.aktuell * f.e.wind * f.windAnteil - f.vx) * (1 - Math.exp(-f.traegheit * dt));
        // Pendeln: seitlich hin und her, in den Umkehrpunkten fällt die Flocke etwas schneller
        const pendel = Math.sin(f.phase);
        f.x += (f.vx + pendel * f.sway + f.schubX) * dt;
        f.y += (f.vy * (1 + 0.12 * Math.cos(2 * f.phase)) + f.schubY) * dt;
        f.rot += f.vrot * dt;
        f.tumble += f.vtumble * dt;
        if (f.x > W + 30) f.x -= W + 60;
        else if (f.x < -30) f.x += W + 60;
        if (f.y < -90) f.y = -90;
        if (f.e.landet && f.x >= 0 && f.x < W) {
          if (SM.length && smFaengtFlocke(f)) { if (flockeErsetzen(arr, i, name, ziel)) i--; continue; }
          if (f.y + f.r * 0.4 >= oberflaecheY(f.x)) {
            landung(f.x, f.e.masse * (f.r / f.e.groesse[1]));
            if (flockeErsetzen(arr, i, name, ziel)) i--;
            continue;
          }
        }
        if (f.y - f.r > H && flockeErsetzen(arr, i, name, ziel)) i--;
      }
    }
  }
  function flockenZeichnen(arr) {
    for (const f of arr) {
      ctx.globalAlpha = f.alpha;
      if (f.kristall) {
        const k = 0.62 + 0.38 * Math.abs(Math.cos(f.tumble));  // leichtes Taumeln
        const c = Math.cos(f.rot), s = Math.sin(f.rot);
        ctx.setTransform(c * k * dpr, s * k * dpr, -s * dpr, c * dpr, f.x * dpr, f.y * dpr);
        const d = f.r * 2.5;
        ctx.drawImage(f.sprite, -d / 2, -d / 2, d, d);
      } else {
        const d = f.r * 3.2;
        ctx.drawImage(SPR.weich, f.x - d / 2, f.y - d / 2, d, d);
      }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
  }

  /* =====================================================================
   *  GESCHENKE
   * ===================================================================== */
  const GESCHENKE = [];
  const GESCHENK_FARBEN = [
    ['#c8102e', '#ffd700'], ['#1b7f3b', '#ffffff'], ['#1e4fa3', '#f2c14e'],
    ['#7b2cbf', '#f7f7f7'], ['#e36414', '#2a9d8f'], ['#f4f1de', '#c8102e'], ['#0f766e', '#fca5a5'],
  ];
  function geschenkErzeugen(x, y, vx, vy) {
    const [farbe, band] = pick(GESCHENK_FARBEN);
    GESCHENKE.push({ x, y, vx, vy, w: rnd(16, 24), h: rnd(13, 19), rot: rnd(-0.3, 0.3), vrot: rnd(-4, 4), farbe, band, zustand: 'fallen', tiefe: 0, zielRot: 0 });
  }
  function geschenkeUpdate(dt) {
    for (let i = GESCHENKE.length - 1; i >= 0; i--) {
      const g = GESCHENKE[i];
      if (g.zustand === 'fallen') {
        g.vy = Math.min(420, g.vy + 620 * dt);
        g.vx *= Math.exp(-0.7 * dt);
        g.x += (g.vx + WIND.aktuell * 0.15) * dt;
        g.y += g.vy * dt;
        g.rot += g.vrot * dt;
        if (g.x < -40 || g.x > W + 40 || g.y > H + 40) { GESCHENKE.splice(i, 1); continue; }
        const oy = oberflaecheY(g.x);
        if (g.vy > 0 && g.y + g.h / 2 >= oy) {
          g.zustand = 'sinken';
          g.tiefe = g.h * 0.22;
          g.zielRot = clamp(Math.atan2(hoeheBei(g.x - 8) - hoeheBei(g.x + 8), 16), -0.4, 0.4);
          puff(g.x, oy, 16, 1.1, g.vx * 0.2);
          const a = Math.round((g.x - g.w / 2) / B.cw), e = Math.round((g.x + g.w / 2) / B.cw);
          for (let j = a; j <= e; j++) if (j >= 0 && j < B.n) B.h[j] = Math.max(0, B.h[j] - 2);
          ablegen(a - 4, 0.8);
          ablegen(e + 4, 0.8);
        }
      } else {
        g.tiefe += (g.h + 8) / CONFIG.geschenk.sinkDauer * dt;
        g.y = oberflaecheY(g.x) - g.h / 2 + g.tiefe;
        g.rot = lerp(g.rot, g.zielRot, 1 - Math.exp(-3 * dt));
        if (g.tiefe > g.h + 8) GESCHENKE.splice(i, 1);
      }
    }
  }
  function geschenkZeichnen(g) {
    const w = g.w, h = g.h;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.rot);
    ctx.fillStyle = g.farbe;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    const gr = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    gr.addColorStop(0, 'rgba(255,255,255,0.28)');
    gr.addColorStop(1, 'rgba(0,0,0,0.2)');
    ctx.fillStyle = gr;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    // Deckel
    ctx.fillStyle = g.farbe;
    ctx.fillRect(-w / 2 - 1.5, -h / 2 - 3.5, w + 3, 4.5);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(-w / 2 - 1.5, -h / 2 - 3.5, w + 3, 1.5);
    // Band
    ctx.fillStyle = g.band;
    ctx.fillRect(-1.7, -h / 2 - 3.5, 3.4, h + 3.5);
    ctx.fillRect(-w / 2, -1.5, w, 3);
    // Schleife
    ctx.strokeStyle = g.band;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(-4, -h / 2 - 6, 4, 2.5, -0.5, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(4, -h / 2 - 6, 4, 2.5, 0.5, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = g.band;
    ctx.beginPath();
    ctx.arc(0, -h / 2 - 4.5, 1.8, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }

  /* =====================================================================
   *  WEIHNACHTSMANN-SCHLITTEN
   * ===================================================================== */
  const SL = { aktiv: null, naechster: CONFIG.schlitten.ersterNach };
  const RENTIERE = 4, R_ABSTAND = 50, SCHLITTEN_VERSATZ = 78;

  function obereZone() {
    return CONFIG.eiszapfen.aktiv ? CONFIG.eiszapfen.maxLaenge + 30 : 24;
  }
  function schlittenStart() {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const s = rnd(0.85, 1.1);
    const oben = obereZone();
    const y0 = clamp(oben + 30 + rnd(0, H * 0.2), oben + 30, Math.max(oben + 30, H * 0.45));
    const anzahl = rndInt(CONFIG.schlitten.geschenke[0], CONFIG.schlitten.geschenke[1]);
    const abwuerfe = [];
    for (let i = 0; i < anzahl; i++) abwuerfe.push(rnd(W * 0.12, W * 0.88));
    abwuerfe.sort((a, b) => (dir > 0 ? a - b : b - a));
    SL.aktiv = {
      dir, s, tempo: rnd(170, 230), y0, amp: rnd(10, 22), freq: rnd(0.5, 0.9), steig: rnd(-6, 6),
      t: 0, startX: dir > 0 ? -90 : W + 90, abwuerfe, funken: 0, hoho: false, spur: [],
    };
  }
  function schlittenPos(a, versatz) {
    const tt = a.t - versatz / a.tempo;
    const x = a.startX + a.dir * a.tempo * tt;
    const y = a.y0 + a.amp * Math.sin(tt * a.freq * Math.PI) + a.steig * tt;
    const dy = a.amp * a.freq * Math.PI * Math.cos(tt * a.freq * Math.PI) + a.steig;
    return { x, y, winkel: Math.atan2(dy, a.tempo) * 0.8 };
  }
  function lokalZuWelt(p, s, dir, lx, ly) {
    const c = Math.cos(p.winkel), sn = Math.sin(p.winkel);
    return { x: p.x + dir * s * (lx * c - ly * sn), y: p.y + s * (lx * sn + ly * c) };
  }
  function schlittenUpdate(dt) {
    if (!CONFIG.schlitten.aktiv) return;
    if (!SL.aktiv) {
      SL.naechster -= dt;
      if (SL.naechster <= 0) schlittenStart();
      return;
    }
    const a = SL.aktiv;
    a.t += dt;
    const sp = schlittenPos(a, (RENTIERE - 1) * R_ABSTAND * a.s + SCHLITTEN_VERSATZ * a.s);
    while (a.abwuerfe.length && (a.dir > 0 ? sp.x >= a.abwuerfe[0] : sp.x <= a.abwuerfe[0])) {
      a.abwuerfe.shift();
      const sack = lokalZuWelt(sp, a.s, a.dir, -28, -30);
      geschenkErzeugen(sack.x, sack.y, a.dir * a.tempo * 0.55, -50);
      if (!a.hoho) {
        a.hoho = true;
        blase(pick(['Ho ho ho!', 'Frohe Weihnachten!', 'Ups, ein Geschenk!']), () => {
          if (!SL.aktiv) return null;
          const p = schlittenPos(SL.aktiv, (RENTIERE - 1) * R_ABSTAND * SL.aktiv.s + SCHLITTEN_VERSATZ * SL.aktiv.s);
          return lokalZuWelt(p, SL.aktiv.s, SL.aktiv.dir, -9, -52);
        }, 2.2);
      }
    }
    a.funken += dt * 130;
    while (a.funken > 1) {
      a.funken -= 1;
      const k = lokalZuWelt(sp, a.s, a.dir, rnd(-44, -28), rnd(8, 18));
      const gross = Math.random() < 0.1;
      partikel({
        typ: 'funke', x: k.x, y: k.y, vx: -a.dir * rnd(10, 55), vy: rnd(-18, 22),
        r: gross ? rnd(3.8, 5.5) : rnd(1.4, 3.4), life: rnd(1.3, 2.7), ph: rnd(0, TAU),
        farbe: pick(['#ffd166', '#ffc23d', '#ffe08a', '#fff4c2', '#ffb703', '#ffffff']), masse: 0,
      });
    }
    const heck = lokalZuWelt(sp, a.s, a.dir, -40, 14);
    a.spur.push({ x: heck.x, y: heck.y });
    if (a.spur.length > 50) a.spur.shift();
    if ((a.dir > 0 && sp.x > W + 140) || (a.dir < 0 && sp.x < -140)) {
      SL.aktiv = null;
      SL.naechster = rnd(CONFIG.schlitten.intervall[0], CONFIG.schlitten.intervall[1]);
    }
  }

  function rentierZeichnen(p, dir, s, ph, rudolph) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(dir * s, s);
    ctx.rotate(p.winkel);
    ctx.translate(0, Math.sin(ph * 2) * 1.2);
    ctx.lineCap = 'round';

    const bein = (hx, hy, a, knick, farbe) => {
      const kx = hx + Math.sin(a) * 8.5, ky = hy + Math.cos(a) * 8.5;
      const a2 = a + knick;
      const fx = kx + Math.sin(a2) * 8, fy = ky + Math.cos(a2) * 8;
      ctx.strokeStyle = farbe;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(kx, ky);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      ctx.strokeStyle = '#2b1a0e';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.sin(a2) * 1.8, fy + Math.cos(a2) * 1.8);
      ctx.stroke();
    };
    // ferne Beine
    bein(10, 3, 0.9 + 0.5 * Math.sin(ph + 0.5), -1.1, '#5a3a1c');
    bein(-11, 3, -0.8 + 0.5 * Math.sin(ph + Math.PI + 0.5), 1.0, '#5a3a1c');
    // Schwanz
    ctx.fillStyle = '#f3ead9';
    ctx.beginPath();
    ctx.ellipse(-16.5, -3.5, 2.8, 1.9, 0.5, 0, TAU);
    ctx.fill();
    // Körper
    const gr = ctx.createLinearGradient(0, -8, 0, 8);
    gr.addColorStop(0, '#a06e3d');
    gr.addColorStop(1, '#6a4320');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 7.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(232,208,172,0.55)';
    ctx.beginPath();
    ctx.ellipse(2, 3.8, 11, 3, 0, 0, TAU);
    ctx.fill();
    // nahe Beine
    bein(11, 3, 0.9 + 0.5 * Math.sin(ph), -1.1, '#7a4e26');
    bein(-10, 3, -0.8 + 0.5 * Math.sin(ph + Math.PI), 1.0, '#7a4e26');
    // Hals und Kopf
    ctx.fillStyle = '#87592d';
    ctx.beginPath();
    ctx.moveTo(9, -4);
    ctx.quadraticCurveTo(15, -9, 18, -15);
    ctx.lineTo(23, -13);
    ctx.quadraticCurveTo(18, -6, 14, 1);
    ctx.closePath();
    ctx.fill();
    // Geweih (hinten)
    ctx.strokeStyle = '#bfa47c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(22.5, -19.5); ctx.quadraticCurveTo(21, -27, 17, -32);
    ctx.moveTo(20.6, -26); ctx.lineTo(24.5, -30);
    ctx.moveTo(18.8, -29.5); ctx.lineTo(19.5, -35);
    ctx.stroke();
    ctx.fillStyle = '#8a5a2c';
    ctx.beginPath();
    ctx.ellipse(23, -16, 6.5, 4.2, -0.35, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#a87447';
    ctx.beginPath();
    ctx.ellipse(28.5, -14.2, 3.4, 2.6, -0.2, 0, TAU);
    ctx.fill();
    // Geweih (vorne)
    ctx.strokeStyle = '#dcc49c';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(20.5, -20); ctx.quadraticCurveTo(18, -28, 13, -33);
    ctx.moveTo(18.2, -26.5); ctx.lineTo(22.5, -31);
    ctx.moveTo(15.8, -30.2); ctx.lineTo(16, -36);
    ctx.moveTo(13, -33); ctx.lineTo(9.5, -34.5);
    ctx.stroke();
    // Ohr, Auge
    ctx.fillStyle = '#7a4e26';
    ctx.beginPath();
    ctx.ellipse(19.5, -19.5, 3, 1.4, -0.9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(23.6, -17.6, 0.95, 0, TAU);
    ctx.fill();
    // Nase
    if (rudolph) {
      const puls = 0.75 + 0.25 * Math.sin(simZeit * 6);
      const gl = ctx.createRadialGradient(31.3, -14.6, 0, 31.3, -14.6, 13);
      gl.addColorStop(0, `rgba(255,60,60,${0.65 * puls})`);
      gl.addColorStop(1, 'rgba(255,60,60,0)');
      ctx.fillStyle = gl;
      ctx.beginPath();
      ctx.arc(31.3, -14.6, 13, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = rudolph ? '#ff2a2a' : '#2b1a0e';
    ctx.beginPath();
    ctx.arc(31.3, -14.6, rudolph ? 2.2 : 1.4, 0, TAU);
    ctx.fill();
    // Geschirr
    ctx.strokeStyle = '#b5121b';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(12, -7.5);
    ctx.lineTo(15.5, -1);
    ctx.moveTo(-3, -7.3);
    ctx.lineTo(-3, 7);
    ctx.stroke();
    ctx.fillStyle = '#f2c14e';
    ctx.beginPath();
    ctx.arc(15.3, 0, 1.7, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function schlittenKoerperZeichnen(p, dir, s) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(dir * s, s);
    ctx.rotate(p.winkel);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Sack mit Geschenken
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(-36, -45, 8, 8);
    ctx.fillStyle = '#ffd700';
    ctx.fillRect(-32.8, -45, 1.6, 8);
    ctx.fillStyle = '#1b7f3b';
    ctx.save(); ctx.translate(-23, -42); ctx.rotate(0.3); ctx.fillRect(-4, -4, 8, 7); ctx.restore();
    const sg = ctx.createLinearGradient(-40, -36, -16, -8);
    sg.addColorStop(0, '#9c6b45');
    sg.addColorStop(1, '#5e3c22');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(-36, -8);
    ctx.quadraticCurveTo(-44, -26, -32, -36);
    ctx.quadraticCurveTo(-25, -41, -19, -35);
    ctx.quadraticCurveTo(-12, -24, -16, -8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d4a373';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-33, -33);
    ctx.quadraticCurveTo(-26, -30, -21, -34);
    ctx.stroke();

    // Weihnachtsmann
    ctx.fillStyle = '#c1121f';
    rr(ctx, -20, -30, 18, 22, 7);
    ctx.fill();
    ctx.fillStyle = '#1d1d1d';
    ctx.fillRect(-20, -18, 18, 3);
    ctx.strokeStyle = '#f2c14e';
    ctx.lineWidth = 1;
    ctx.strokeRect(-12.5, -18.5, 4, 4);
    ctx.strokeStyle = '#a50e1a';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(-7, -25);
    ctx.quadraticCurveTo(0, -24, 7, -20);
    ctx.stroke();
    ctx.fillStyle = '#1b4332';
    ctx.beginPath();
    ctx.arc(8.5, -20, 2.5, 0, TAU);
    ctx.fill();
    // Kopf
    ctx.fillStyle = '#f6c9a8';
    ctx.beginPath();
    ctx.arc(-9, -36, 6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(150,155,175,0.5)';
    ctx.lineWidth = 0.6;
    for (const [bx, by, br] of [[-9, -31, 5], [-5, -32, 4], [-13, -32, 4], [-9, -27.5, 3.6], [-6, -28.5, 3], [-12, -28.5, 3]]) {
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(-5.8, -34, 3.2, 1.4, 0.1, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e07a5f';
    ctx.beginPath();
    ctx.arc(-3.6, -35.6, 1.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(-5.8, -38, 0.85, 0, TAU);
    ctx.fill();
    // Mütze
    const flap = Math.sin(simZeit * 8) * 1.5;
    ctx.fillStyle = '#c1121f';
    ctx.beginPath();
    ctx.moveTo(-16, -40);
    ctx.lineTo(-2, -41);
    ctx.quadraticCurveTo(-7, -50, -14, -51);
    ctx.quadraticCurveTo(-20 + flap, -50, -23 + flap, -44);
    ctx.quadraticCurveTo(-19, -46, -16, -40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    rr(ctx, -17, -43, 16, 4, 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-23 + flap, -44, 2.6, 0, TAU);
    ctx.fill();

    // Kufen
    ctx.strokeStyle = '#d4a017';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-42, 15);
    ctx.lineTo(26, 15);
    ctx.quadraticCurveTo(42, 15, 42, 5);
    ctx.arc(37.5, 5, 4.5, 0, -Math.PI * 1.2, true);
    ctx.moveTo(-24, 15); ctx.lineTo(-24, 8);
    ctx.moveTo(12, 15); ctx.lineTo(12, 8);
    ctx.stroke();
    // Schlittenkasten
    const kg = ctx.createLinearGradient(0, -18, 0, 10);
    kg.addColorStop(0, '#e63946');
    kg.addColorStop(1, '#8d0801');
    ctx.fillStyle = kg;
    ctx.beginPath();
    ctx.moveTo(-36, 9);
    ctx.lineTo(-39, -12);
    ctx.quadraticCurveTo(-37, -19, -29, -16);
    ctx.lineTo(-6, -8);
    ctx.lineTo(16, -8);
    ctx.quadraticCurveTo(31, -8, 31, 0);
    ctx.quadraticCurveTo(31, 9, 18, 9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#f4c430';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-28, 1);
    ctx.quadraticCurveTo(-20, -6, -12, 1);
    ctx.quadraticCurveTo(-6, 6, 0, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-28, 1, 2.4, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function schlittenZeichnen() {
    const a = SL.aktiv;
    if (!a) return;
    const s = a.s, dir = a.dir;
    const rp = [];
    for (let k = 0; k < RENTIERE; k++) rp.push(schlittenPos(a, k * R_ABSTAND * s));
    const sp = schlittenPos(a, (RENTIERE - 1) * R_ABSTAND * s + SCHLITTEN_VERSATZ * s);

    // Zügel
    const punkte = [lokalZuWelt(sp, s, dir, 9, -20)];
    for (let k = RENTIERE - 1; k >= 0; k--) punkte.push(lokalZuWelt(rp[k], s, dir, 14, -4));
    ctx.strokeStyle = 'rgba(201,162,39,0.95)';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(punkte[0].x, punkte[0].y);
    for (let k = 1; k < punkte.length; k++) {
      const p0 = punkte[k - 1], p1 = punkte[k];
      ctx.quadraticCurveTo((p0.x + p1.x) / 2, (p0.y + p1.y) / 2 + 5 * s, p1.x, p1.y);
    }
    ctx.stroke();
    const zug = [lokalZuWelt(sp, s, dir, 31, -1)];
    for (let k = RENTIERE - 1; k >= 0; k--) zug.push(lokalZuWelt(rp[k], s, dir, -12, 1));
    ctx.strokeStyle = 'rgba(110,60,20,0.85)';
    ctx.lineWidth = 1 * s;
    ctx.beginPath();
    for (let k = 0; k < zug.length - 1; k++) {
      const p0 = zug[k], p1 = zug[k + 1];
      const vorne = lokalZuWelt(rp[RENTIERE - 1 - k], s, dir, 12, 1);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      if (k < zug.length - 1) ctx.lineTo(vorne.x, vorne.y);
    }
    ctx.stroke();

    // leuchtendes Sternenband hinter dem Schlitten
    if (a.spur.length > 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(255,185,40,0.95)';
      ctx.shadowBlur = 12;
      const n = a.spur.length;
      for (let k = 1; k < n; k++) {
        const t = k / n;
        ctx.strokeStyle = `rgba(255,${Math.round(190 + 50 * t)},${Math.round(70 + 120 * t)},${0.6 * t})`;
        ctx.lineWidth = 1 + 5 * t;
        ctx.beginPath();
        ctx.moveTo(a.spur[k - 1].x, a.spur[k - 1].y);
        ctx.lineTo(a.spur[k].x, a.spur[k].y);
        ctx.stroke();
      }
      ctx.restore();
    }
    schlittenKoerperZeichnen(sp, dir, s);
    for (let k = RENTIERE - 1; k >= 0; k--) rentierZeichnen(rp[k], dir, s, a.t * 9 + k * 0.8, k === 0);
  }

  /* =====================================================================
   *  SCHNEEMÄNNER
   * ===================================================================== */
  const SM = [];
  let smNaechster = CONFIG.schneemann.ersterNach;
  const R1 = 22, R2 = 16, R3 = 12;
  const Y_BASIS = -R1 + 4, Y_MITTE = Y_BASIS - R1 - R2 + 7, Y_KOPF = Y_MITTE - R2 - R3 + 6;
  const BAU = { basis: [0, 4], mitte: [4, 1.5], kopf: [5.6, 1.3], augen: [7, 0.35], nase: [7.4, 0.35], mund: [7.8, 0.4], knoepfe: [8.2, 0.4], arme: [8.6, 0.6], schal: [9.2, 0.5], hut: [9.7, 0.9] };
  const BAU_ENDE = 10.6;
  const SCHAL_FARBEN = ['#c1121f', '#2a9d8f', '#e9c46a', '#3a86ff', '#8338ec', '#fb5607', '#06a77d'];

  function teil(sm, name) {
    const [a, d] = BAU[name];
    return clamp((sm.bauZeit - a) / d, 0, 1);
  }
  function smPlatz() {
    const links = TANNEN.randL + 70, rechts = W - TANNEN.randR - 70;
    const max = Math.min(CONFIG.schneemann.max, Math.max(0, Math.floor((rechts - links + 100) / 170)));
    if (SM.length >= max || rechts <= links) return null;
    for (let v = 0; v < 40; v++) {
      const x = rnd(links, rechts);
      if (SM.every((s) => Math.abs(s.x - x) > 150) && SCHILDER.every((sc) => !sc.text || Math.abs(sc.x - x) > 75)) return x;
    }
    return null;
  }
  function smNeu(x) {
    const s = rnd(0.85, 1.15);
    const punkte = [];
    for (let i = 0; i < 14; i++) punkte.push({ k: rndInt(0, 2), a: rnd(0, TAU), d: rnd(0.2, 0.85), r: rnd(0.6, 1.4) });
    return {
      x, s, y: oberflaecheY(x) + 3, bauZeit: 0, fertig: false,
      rollDir: Math.random() < 0.5 ? -1 : 1,
      hut: pick(['zylinder', 'muetze', 'eimer']), schal: pick(SCHAL_FARBEN), muetze: pick(SCHAL_FARBEN),
      blick: 0, blickZiel: pick([-1, -0.4, 0.4, 1]), blickTimer: rnd(3, 8),
      wackel: 0, wackelV: 0, hutY: 0, hutV: 0, hutKipp: rnd(-0.15, 0.15),
      blinzelTimer: rnd(2, 5), blinzelEnde: 0, trefferT: 0,
      grussTimer: rnd(10, 25), grussEnde: 0, grussSeite: 1,
      wurf: null, wurfGeplant: null, hutSchnee: 0, flecken: [], punkte, schubCD: 0, seed: rnd(0, 100),
    };
  }
  function smBodenY(sm) {
    const r = R1 * sm.s * 0.6;
    return (oberflaecheY(sm.x - r) + oberflaecheY(sm.x) * 2 + oberflaecheY(sm.x + r)) / 4;
  }
  // wird pro Flocke und Frame mehrfach abgefragt: Objekte werden wiederverwendet statt neu erzeugt
  const KREIS_DEF = [[4, Y_BASIS, R1], [5.5, Y_MITTE, R2], [6.9, Y_KOPF, R3]];
  function smKreise(sm) {
    if (!sm._kreise) sm._kreise = { liste: [], obj: [{ k: 0 }, { k: 1 }, { k: 2 }], t: -1 };
    const c = sm._kreise;
    if (c.t === simZeit) return c.liste;
    c.t = simZeit;
    c.liste.length = 0;
    for (let k = 0; k < 3; k++) {
      const [ab, ly, r] = KREIS_DEF[k];
      if (sm.bauZeit < ab) break;
      const o = c.obj[k];
      o.x = sm.x;
      o.y = sm.y + ly * sm.s;
      o.r = r * sm.s;
      c.liste.push(o);
    }
    return c.liste;
  }
  function smKopfAnker(sm) {
    return () => (SM.includes(sm) ? { x: sm.x, y: sm.y + (Y_KOPF - R3 - (sm.bauZeit > 9.7 ? 18 : 2)) * sm.s } : null);
  }

  function smFaengtFlocke(f) {
    for (const sm of SM) {
      const s = sm.s;
      if (Math.abs(f.x - sm.x) > 26 * s || f.y > sm.y || f.y < sm.y - 110 * s) continue;
      if (sm.fertig) {
        const hutOben = sm.y + (Y_KOPF - R3 + 3 + sm.hutY) * s - hutHoehe(sm) * s;
        if (Math.abs(f.x - sm.x) < 9 * s && f.y >= hutOben - 2 && f.y < hutOben + 4) {
          sm.hutSchnee = Math.min(5, sm.hutSchnee + 0.07);
          return true;
        }
      }
      for (const k of smKreise(sm)) {
        const dx = f.x - k.x, dy = f.y - k.y;
        if (dx * dx + dy * dy < k.r * k.r) return true;
      }
    }
    return false;
  }
  function hutHoehe(sm) {
    return sm.hut === 'zylinder' ? 17 : sm.hut === 'eimer' ? 14 : 12;
  }

  function smUpdate(dt) {
    if (!CONFIG.schneemann.aktiv) return;
    smNaechster -= dt;
    if (smNaechster <= 0) {
      if (B.mittel >= CONFIG.schneemann.mindestBoden || !CONFIG.boden.aktiv) {
        const x = smPlatz();
        if (x !== null) SM.push(smNeu(x));
        smNaechster = rnd(CONFIG.schneemann.intervall[0], CONFIG.schneemann.intervall[1]);
      } else {
        smNaechster = 5;
      }
    }
    for (const sm of SM) smSchritt(sm, dt);
  }

  function smSchritt(sm, dt) {
    if (sm.bauZeit < BAU_ENDE) {
      sm.bauZeit += dt;
      if (sm.bauZeit >= BAU_ENDE) sm.fertig = true;
    }
    // Beim Rollen der Basiskugel wird Schnee aufgesammelt
    if (sm.bauZeit < 4 && B.n) {
      const p = sm.bauZeit / 4;
      const bx = sm.x - sm.rollDir * 70 * (1 - easeOut(p));
      const i = Math.round(bx / B.cw);
      for (let d = -4; d <= 4; d++) {
        const j = i + d;
        if (j >= 0 && j < B.n) B.h[j] = Math.max(0, B.h[j] - 2.2 * dt);
      }
    }
    // Bodenkontakt: fällt in Mulden, wird von Verwehungen höchstens teilweise eingeschneit
    const sy = smBodenY(sm);
    if (sy > sm.y) sm.y = Math.min(sy, sm.y + 140 * dt);
    const begraben = sm.y - sy, maxB = R1 * sm.s * 0.7;
    if (begraben > maxB) sm.y = sy + maxB;

    sm.wackelV += (-sm.wackel * 45 - sm.wackelV * 4.5) * dt;
    sm.wackel += sm.wackelV * dt;
    sm.hutV += (-sm.hutY * 140 - sm.hutV * 9) * dt;
    sm.hutY += sm.hutV * dt;
    sm.blick = lerp(sm.blick, sm.blickZiel, 1 - Math.exp(-6 * dt));
    sm.trefferT = Math.max(0, sm.trefferT - dt);

    sm.blinzelTimer -= dt;
    if (sm.blinzelTimer <= 0) { sm.blinzelEnde = simZeit + 0.14; sm.blinzelTimer = rnd(2.5, 6); }
    if (!sm.wurf && sm.wurfGeplant === null) {
      sm.blickTimer -= dt;
      if (sm.blickTimer <= 0) { sm.blickZiel = pick([-1, -0.5, 0, 0.5, 1]); sm.blickTimer = rnd(3, 8); }
    }
    if (sm.fertig && !sm.wurf && !SB.aktiv) {
      sm.grussTimer -= dt;
      if (sm.grussTimer <= 0) { sm.grussEnde = simZeit + 1.6; sm.grussSeite = Math.random() < 0.5 ? -1 : 1; sm.grussTimer = rnd(12, 30); }
    }
    for (let i = sm.flecken.length - 1; i >= 0; i--) {
      sm.flecken[i].life -= dt;
      if (sm.flecken[i].life <= 0) sm.flecken.splice(i, 1);
    }
    if (sm.wurf) {
      const w = sm.wurf;
      w.t += dt;
      if (w.t < 0.3 && !w.geschoepft && w.t > 0.15) {
        w.geschoepft = true;
        const i = Math.round((sm.x + w.dir * 20 * sm.s) / B.cw);
        for (let d = -2; d <= 2; d++) if (i + d >= 0 && i + d < B.n) B.h[i + d] = Math.max(0, B.h[i + d] - 1.2);
      }
      if (!w.los && w.t >= 0.62) { w.los = true; schneeballWerfen(sm, w.ziel, w.dir); }
      if (w.t >= 0.95) sm.wurf = null;
    }
  }

  // Armwinkel im Koordinatensystem des rechten Arms, für den linken gespiegelt
  function armWinkel(sm, seite) {
    let w = -0.55 + Math.sin(simZeit * 1.3 + seite + sm.seed) * 0.05;
    if (sm.grussEnde > simZeit && sm.grussSeite === seite) {
      const p = clamp((sm.grussEnde - simZeit) / 1.6, 0, 1);
      w -= Math.sin(p * Math.PI) * (0.9 + Math.sin(simZeit * 13) * 0.35);
    }
    if (sm.wurf && sm.wurf.dir === seite) {
      const p = sm.wurf.t, def = -0.55, unten = 0.9, auf = 3.83, los = 6.53, ende = TAU - 0.55;
      if (p < 0.3) w = lerp(def, unten, easeInOut(p / 0.3));
      else if (p < 0.62) w = lerp(unten, auf, easeInOut((p - 0.3) / 0.32));
      else if (p < 0.75) w = lerp(auf, los, easeOut((p - 0.62) / 0.13));
      else w = lerp(los, ende, clamp((p - 0.75) / 0.2, 0, 1));
    }
    return seite > 0 ? w : Math.PI - w;
  }
  const ARM_LAENGE = 22;
  function armSchulter(seite) { return { x: seite * R2 * 0.8, y: Y_MITTE - 4 }; }

  function kugel(cx, cy, r, sm, k, drehung) {
    const gr = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.55, '#f2f6fb');
    gr.addColorStop(0.85, '#d8e3f0');
    gr.addColorStop(1, '#b7c8dc');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(85,110,150,0.4)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = 'rgba(150,175,210,0.35)';
    for (const p of sm.punkte) {
      if (p.k !== k) continue;
      const a = p.a + drehung;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * p.d, cy + Math.sin(a) * r * p.d, p.r, 0, TAU);
      ctx.fill();
    }
  }

  function smZeichnen(sm) {
    const pB = teil(sm, 'basis');
    if (pB <= 0) return;
    const s = sm.s;
    ctx.save();
    ctx.translate(sm.x, sm.y);
    ctx.rotate(sm.wackel * 0.12);
    const hocke = sm.wurf && sm.wurf.t < 0.4 ? Math.sin(sm.wurf.t / 0.4 * Math.PI) * 0.06 : 0;
    ctx.scale(s, s * (1 - hocke));

    // Basis rollt heran und wächst
    const rB = R1 * (0.15 + 0.85 * easeOut(pB));
    const bx = -sm.rollDir * 70 / s * (1 - easeOut(pB));
    kugel(bx, -rB + 4, rB, sm, 0, bx / R1);

    const pM = teil(sm, 'mitte');
    if (pM > 0) kugel(0, Y_MITTE - 25 * (1 - easeOut(pM)), R2 * clamp(easeOutBack(pM), 0.05, 1.2), sm, 1, 0);
    const pK = teil(sm, 'kopf');
    if (pK > 0) kugel(0, Y_KOPF - 25 * (1 - easeOut(pK)), R3 * clamp(easeOutBack(pK), 0.05, 1.2), sm, 2, 0);

    // Schneeball-Flecken
    for (const f of sm.flecken) {
      ctx.globalAlpha = Math.min(1, f.life / 2);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(f.lx, f.ly, f.r, 0, TAU);
      ctx.arc(f.lx + f.r * 0.8, f.ly + f.r * 0.3, f.r * 0.55, 0, TAU);
      ctx.arc(f.lx - f.r * 0.6, f.ly + f.r * 0.6, f.r * 0.45, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,145,180,0.35)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const fs = sm.blick * R3 * 0.28;
    const hy = Y_KOPF;

    // Knöpfe
    const pKn = teil(sm, 'knoepfe');
    if (pKn > 0) {
      ctx.fillStyle = '#1b1b1b';
      for (let k = 0; k < 3; k++) {
        const sc = clamp(easeOutBack(clamp(pKn * 3 - k, 0, 1)), 0, 1.3);
        if (sc <= 0) continue;
        ctx.beginPath();
        ctx.arc(fs * 0.6, Y_MITTE - 7 + k * 7, 1.9 * sc, 0, TAU);
        ctx.fill();
      }
    }
    // Arme
    const pA = teil(sm, 'arme');
    if (pA > 0) for (const seite of [-1, 1]) armZeichnen(sm, seite, pA);

    // Schal
    const pS = teil(sm, 'schal');
    if (pS > 0) {
      const ny = Y_MITTE - R2 + 4;
      ctx.fillStyle = sm.schal;
      rr(ctx, -11.5 * pS, ny - 3, 23 * pS, 6, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      const flatter = clamp(-WIND.aktuell * 0.05, -9, 9) * -1;
      for (const [ax, laenge] of [[-6, 14], [-2, 10]]) {
        const ex = ax + flatter * (laenge / 14) + Math.sin(simZeit * 7 + sm.seed + ax) * 1.5;
        const ey = ny + 1 + laenge * pS;
        ctx.fillStyle = sm.schal;
        ctx.beginPath();
        ctx.moveTo(ax - 2.4, ny + 1);
        ctx.lineTo(ax + 2.4, ny + 1);
        ctx.lineTo(ex + 2.4, ey);
        ctx.lineTo(ex - 2.4, ey);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath();
        ctx.moveTo(lerp(ax, ex, 0.6) - 2.3, lerp(ny + 1, ey, 0.6));
        ctx.lineTo(lerp(ax, ex, 0.6) + 2.3, lerp(ny + 1, ey, 0.6));
        ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      }
    }

    // Gesicht
    const pAu = teil(sm, 'augen');
    if (pAu > 0) {
      const sc = easeOutBack(pAu);
      ctx.fillStyle = '#121212';
      ctx.strokeStyle = '#121212';
      if (sm.trefferT > 0) {
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(fs - 5.5, hy - 4.5); ctx.lineTo(fs - 3, hy - 2.8); ctx.lineTo(fs - 5.5, hy - 1.2);
        ctx.moveTo(fs + 5.5, hy - 4.5); ctx.lineTo(fs + 3, hy - 2.8); ctx.lineTo(fs + 5.5, hy - 1.2);
        ctx.stroke();
      } else {
        const blink = simZeit < sm.blinzelEnde ? 0.15 : 1;
        for (const ex of [-4.2, 4.2]) {
          ctx.beginPath();
          ctx.ellipse(fs + ex, hy - 2.8, 1.8 * sc, 1.8 * sc * blink, 0, 0, TAU);
          ctx.fill();
        }
        if (blink === 1) {
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          for (const ex of [-4.2, 4.2]) { ctx.beginPath(); ctx.arc(fs + ex - 0.6, hy - 3.4, 0.5 * sc, 0, TAU); ctx.fill(); }
        }
      }
    }
    const pMu = teil(sm, 'mund');
    if (pMu > 0) {
      ctx.fillStyle = '#1b1b1b';
      if (sm.trefferT > 0) {
        ctx.beginPath();
        ctx.ellipse(fs, hy + 6, 2.2, 2.8, 0, 0, TAU);
        ctx.fill();
      } else {
        const n = Math.ceil(5 * pMu);
        for (let k = 0; k < n; k++) {
          const a = Math.PI * (0.22 + k * 0.14);
          ctx.beginPath();
          ctx.arc(fs + Math.cos(a) * 6, hy + 2.2 + Math.sin(a) * 4.2, 1, 0, TAU);
          ctx.fill();
        }
      }
    }
    const pN = teil(sm, 'nase');
    if (pN > 0) {
      const L = (4 + 8 * Math.abs(sm.blick)) * clamp(easeOutBack(pN), 0, 1.3);
      const dn = sm.blick >= 0 ? 1 : -1;
      const ng = ctx.createLinearGradient(fs, 0, fs + dn * L, 0);
      ng.addColorStop(0, '#ff9f1c');
      ng.addColorStop(1, '#e85d04');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.moveTo(fs, hy - 1);
      ctx.lineTo(fs + dn * L, hy + 1.3);
      ctx.lineTo(fs, hy + 2.8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,50,0,0.5)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    // Hut
    const pH = teil(sm, 'hut');
    if (pH > 0) {
      ctx.save();
      ctx.translate(0, hy - R3 + 3 - 60 * (1 - easeOutBounce(pH)) + sm.hutY);
      ctx.rotate(sm.hutKipp + sm.wackel * 0.35);
      hutZeichnen(sm);
      ctx.restore();
    }
    ctx.restore();
  }

  function armZeichnen(sm, seite, p) {
    const sch = armSchulter(seite);
    const w = armWinkel(sm, seite);
    const L = ARM_LAENGE * easeOut(p);
    const ex = sch.x + Math.cos(w) * L, ey = sch.y + Math.sin(w) * L;
    const nx = -Math.sin(w), ny = Math.cos(w);
    ctx.strokeStyle = '#5b3a1e';
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(sch.x, sch.y);
    ctx.quadraticCurveTo((sch.x + ex) / 2 + nx * 2, (sch.y + ey) / 2 + ny * 2, ex, ey);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    const mx = sch.x + Math.cos(w) * L * 0.62, my = sch.y + Math.sin(w) * L * 0.62;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(mx + Math.cos(w - 0.65) * 6 * p, my + Math.sin(w - 0.65) * 6 * p);
    for (const d of [-0.5, 0.45]) {
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + Math.cos(w + d) * 5 * p, ey + Math.sin(w + d) * 5 * p);
    }
    ctx.stroke();
    if (sm.wurf && sm.wurf.dir === seite && sm.wurf.t > 0.3 && sm.wurf.t < 0.62) {
      kugelSchneeball(ex, ey, sm.wurf.ziel.gross ? 7 : 3.4);
    }
  }

  function hutZeichnen(sm) {
    ctx.lineJoin = 'round';
    let oben;
    if (sm.hut === 'zylinder') {
      const g = ctx.createLinearGradient(-8, 0, 8, 0);
      g.addColorStop(0, '#0d0d0d');
      g.addColorStop(0.35, '#3a3a3a');
      g.addColorStop(1, '#0d0d0d');
      ctx.fillStyle = g;
      ctx.fillRect(-8, -17, 16, 17);
      ctx.fillStyle = '#c1121f';
      ctx.fillRect(-8, -5.5, 16, 3);
      ctx.fillStyle = '#151515';
      ctx.beginPath();
      ctx.ellipse(0, 0, 12.5, 2.6, 0, 0, TAU);
      ctx.fill();
      oben = -17;
    } else if (sm.hut === 'muetze') {
      ctx.fillStyle = sm.muetze;
      ctx.beginPath();
      ctx.moveTo(-11, 2);
      ctx.bezierCurveTo(-11, -14, 11, -14, 11, 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-9.5, -4); ctx.quadraticCurveTo(0, -7, 9.5, -4);
      ctx.stroke();
      ctx.fillStyle = '#f5f5f5';
      rr(ctx, -12, -1, 24, 5, 2.5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
      const pw = clamp(WIND.aktuell * 0.03, -4, 4) + Math.sin(simZeit * 5 + sm.seed) * 0.6;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pw, -12.5, 3.6, 0, TAU);
      ctx.fill();
      ctx.stroke();
      oben = -12;
    } else {
      const g = ctx.createLinearGradient(-10, 0, 10, 0);
      g.addColorStop(0, '#6c7a89');
      g.addColorStop(0.4, '#b8c4d0');
      g.addColorStop(1, '#5d6b79');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-10, 1);
      ctx.lineTo(10, 1);
      ctx.lineTo(7, -14);
      ctx.lineTo(-7, -14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,50,60,0.7)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-9.2, -3); ctx.lineTo(9.2, -3);
      ctx.moveTo(-7.6, -11); ctx.lineTo(7.6, -11);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -8, 10, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      oben = -14;
    }
    if (sm.hutSchnee > 0.3) {
      const hs = sm.hutSchnee;
      const breite = sm.hut === 'muetze' ? 6 : sm.hut === 'eimer' ? 7.5 : 8.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-breite - 0.5, oben + 0.5);
      ctx.quadraticCurveTo(0, oben - hs * 1.6, breite + 0.5, oben + 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(140,165,200,0.5)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }

  /* =====================================================================
   *  SCHNEEBALLSCHLACHT
   * ===================================================================== */
  const SB = { aktiv: false, naechste: rnd(CONFIG.schneeball.intervall[0], CONFIG.schneeball.intervall[1]), wuerfe: 0, max: 0 };
  const BAELLE = [];
  const G_BALL = 700;

  function kugelSchneeball(x, y, r) {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#c6d4e6');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,105,145,0.45)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  function schlachtUpdate() {
    if (!CONFIG.schneeball.aktiv) return;
    const fertige = SM.filter((s) => s.fertig);
    if (!SB.aktiv) {
      if (fertige.length >= 2 && simZeit >= SB.naechste && !(RODEL.g && RODEL.g.sm)) {
        SB.aktiv = true;
        SB.wuerfe = 0;
        SB.max = rndInt(CONFIG.schneeball.wuerfe[0], CONFIG.schneeball.wuerfe[1]);
        naechsterWurf(fertige, null);
        if (fertige.length > 2 || Math.random() < 0.5) naechsterWurf(fertige, null);
      }
      return;
    }
    if (fertige.length < 2 || (SB.wuerfe >= SB.max && !BAELLE.length && fertige.every((s) => !s.wurf))) {
      SB.aktiv = false;
      SB.naechste = simZeit + rnd(CONFIG.schneeball.intervall[0], CONFIG.schneeball.intervall[1]);
      for (const s of SM) s.wurfGeplant = null;
      return;
    }
    for (const s of fertige) {
      if (s.wurfGeplant !== null && simZeit >= s.wurfGeplant && !s.wurf) {
        s.wurfGeplant = null;
        if (SB.wuerfe >= SB.max) continue;
        const ziele = fertige.filter((o) => o !== s);
        if (!ziele.length) continue;
        // nähere Gegner werden bevorzugt
        let summe = 0;
        const gew = ziele.map((o) => { const g = 1 / (Math.abs(o.x - s.x) + 80); summe += g; return g; });
        let r = Math.random() * summe, ziel = ziele[0];
        for (let i = 0; i < ziele.length; i++) { r -= gew[i]; if (r <= 0) { ziel = ziele[i]; break; } }
        SB.wuerfe++;
        const dir = Math.sign(ziel.x - s.x) || 1;
        s.wurf = { t: 0, ziel, dir, los: false, geschoepft: false };
        s.blickZiel = dir;
      }
    }
  }
  function naechsterWurf(fertige, bevorzugt) {
    if (!SB.aktiv || SB.wuerfe >= SB.max) return;
    const kandidaten = fertige.filter((s) => !s.wurf && s.wurfGeplant === null);
    if (!kandidaten.length) return;
    const w = bevorzugt && kandidaten.includes(bevorzugt) && Math.random() < 0.75 ? bevorzugt : pick(kandidaten);
    w.wurfGeplant = simZeit + rnd(0.4, 1.2);
  }

  function schneeballWerfen(sm, ziel, dir) {
    const kind = ziel.kind;
    if (!kind && !SM.includes(ziel)) return;
    const g = RODEL.g;
    if (kind && !kinderSchlacht()) return;
    const s = sm.s;
    const sch = armSchulter(dir);
    const w = armWinkel(sm, dir);
    const hand = { x: sm.x + (sch.x + Math.cos(w) * ARM_LAENGE) * s, y: sm.y + (sch.y + Math.sin(w) * ARM_LAENGE) * s };
    let tx, ty;
    if (kind) {
      tx = kind.x + rnd(-4, 4);
      ty = oberflaecheY(kind.x) - rnd(14, 26) * g.s;
    } else {
      const kopf = Math.random() < 0.4;
      tx = ziel.x + rnd(-4, 4) * ziel.s;
      ty = ziel.y + (kopf ? Y_KOPF : Y_MITTE + rnd(-6, 10)) * ziel.s;
    }
    if (!ziel.gross && Math.random() < 0.28) { tx += dir * rnd(35, 80); ty -= rnd(0, 12); }
    const dx = tx - hand.x, dy = ty - hand.y;
    const T = clamp(Math.abs(dx) / (ziel.gross ? 260 : 360), 0.45, 1.5);
    BAELLE.push({ x: hand.x, y: hand.y, vx: dx / T, vy: (dy - 0.5 * G_BALL * T * T) / T, werfer: sm, anker: smKopfAnker(sm), r: ziel.gross ? 8 : 3.4, gross: !!ziel.gross, alter: 0, spur: [] });
    if (ziel.gross) kinderFlucht(g, true);   // die Kinder sehen den großen Ball kommen und rennen weg
  }

  // Querschläger: Bälle treffen Tannen (Schnee rutscht) und Schilder (wackeln)
  function querschlaeger(b) {
    for (const t of TANNEN.liste) {
      if (Math.abs(b.x - t.x) > t.breite * 0.32 || b.y < H - t.hoehe * 0.85 || b.y > H - 12) continue;
      let e = t.ebenen[1] || t.ebenen[0];
      for (const x of t.ebenen) if (Math.abs(H + x.yBot - b.y) < Math.abs(H + e.yBot - b.y)) e = x;
      tanneSchneeAbwerfen(t, e, Math.sign(b.vx) || 1);
      puff(b.x, b.y, 10, 0.6, -b.vx * 0.1);
      return true;
    }
    for (const sc of SCHILDER) {
      if (!sc.text || sc.auftauchen < 1) continue;
      const o = schildOben(sc);
      if (Math.abs(b.x - sc.x) < sc.bw / 2 && b.y > o.y && b.y < o.y + sc.bh) {
        schildGetroffen(sc, Math.sign(b.vx) || 1);
        puff(b.x, b.y, 10, 0.6, -b.vx * 0.1);
        return true;
      }
    }
    return false;
  }

  function baelleUpdate(dt) {
    for (let i = BAELLE.length - 1; i >= 0; i--) {
      const b = BAELLE[i];
      b.alter += dt;
      b.vy += G_BALL * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.spur.push({ x: b.x, y: b.y });
      if (b.spur.length > 6) b.spur.shift();
      let erledigt = false;
      for (const sm of SM) {
        if (sm === b.werfer && b.alter < 0.3) continue;
        for (const k of smKreise(sm)) {
          const dx = b.x - k.x, dy = b.y - k.y;
          if (dx * dx + dy * dy < (k.r + 3) * (k.r + 3)) {
            treffer(sm, b, k.k);
            erledigt = true;
            break;
          }
        }
        if (erledigt) break;
      }
      if (!erledigt && b.werfer && kinderGetroffen(b)) erledigt = true;
      if (!erledigt && querschlaeger(b)) erledigt = true;
      if (!erledigt && b.vy > 0 && b.y >= oberflaecheY(b.x)) {
        puff(b.x, oberflaecheY(b.x), b.gross ? 30 : 10, b.gross ? 1.4 : 0.8, b.vx * 0.15);
        if (b.x >= 0 && b.x < W) ablegen(Math.round(b.x / B.cw), b.gross ? 4 : 0.8);
        if (!b.gross && Math.random() < 0.3) blase(pick(['Daneben!', 'Mist!', 'Fast!']), b.anker, 1.4);
        erledigt = true;
        naechsterWurf(SM.filter((s) => s.fertig), null);
      }
      if (!erledigt && (b.x < -50 || b.x > W + 50 || b.y > H + 50)) {
        erledigt = true;
        naechsterWurf(SM.filter((s) => s.fertig), null);
      }
      if (erledigt) BAELLE.splice(i, 1);
    }
  }

  function treffer(sm, b, kreis) {
    const richtung = Math.sign(b.vx) || 1;
    for (let k = 0; k < 14; k++) {
      partikel({ typ: 'klumpen', x: b.x, y: b.y, vx: -richtung * rnd(20, 120) + rnd(-40, 40), vy: -rnd(30, 170), r: rnd(0.9, 2.2), life: rnd(0.5, 1), masse: 0 });
    }
    sm.wackelV += richtung * (kreis === 2 ? 3.4 : 2.3);
    if (kreis === 2) sm.hutV -= 75;
    sm.trefferT = 0.9;
    sm.blickZiel = -richtung;
    if (sm.flecken.length < 6) sm.flecken.push({ lx: (b.x - sm.x) / sm.s, ly: (b.y - sm.y) / sm.s, r: rnd(2.5, 4), life: 8 });
    if (b.vonKind && Math.random() < 0.55) blase(pick(['Ihr kleinen Racker!', 'Na wartet!', 'Hey, ihr zwei!', 'Autsch!']), smKopfAnker(sm), 1.5);
    else if (b.vonKind) { if (Math.random() < 0.4) blase(pick(['Treffer!', 'Jaaa!', 'Volltreffer!']), b.anker, 1.4); }
    else if (Math.random() < 0.55) blase(pick(['Autsch!', 'Hey!', 'Na warte!', 'Brrr, kalt!', 'Uff!']), smKopfAnker(sm), 1.5);
    else if (Math.random() < 0.4) blase(pick(['Treffer!', 'Haha!', 'Volltreffer!']), b.anker, 1.4);
    naechsterWurf(SM.filter((s) => s.fertig), sm);
  }

  function baelleZeichnen() {
    for (const b of BAELLE) {
      for (let k = 0; k < b.spur.length - 1; k++) {
        const p = b.spur[k];
        ctx.globalAlpha = (k + 1) / b.spur.length * 0.35;
        const d = 2 + k * 0.6;
        ctx.drawImage(SPR.weich, p.x - d, p.y - d, d * 2, d * 2);
      }
      ctx.globalAlpha = 1;
      kugelSchneeball(b.x, b.y, b.r || 3.4);
    }
  }

  /* =====================================================================
   *  SCHNEESCHIEBER (STRG + Maus)
   * ===================================================================== */
  const MAUS = { x: -9999, y: -9999, bekannt: false };
  const SCH = { aktiv: false, dauerhaft: false, px: 0, py: 0, vx: 0, vy: 0, winkel: 0, ladung: 0, anzeige: 0, styleEl: null };

  function schieberAn() {
    if (SCH.aktiv || !CONFIG.schieber.aktiv || !laeuft || !sichtbar || videoPause || !MAUS.bekannt) return;
    SCH.aktiv = true;
    SCH.px = MAUS.x;
    SCH.py = MAUS.y;
    SCH.vx = SCH.vy = 0;
    // Dauerhaft über das Menü: Mauszeiger bleibt sichtbar, damit die Seite bedienbar bleibt
    if (CONFIG.schieber.cursorAusblenden && !SCH.dauerhaft && !SCH.styleEl) {
      SCH.styleEl = document.createElement('style');
      SCH.styleEl.textContent = 'html, html * { cursor: none !important; }';
      document.documentElement.appendChild(SCH.styleEl);
    }
  }
  function schieberAus(erzwingen) {
    if (SCH.dauerhaft && !erzwingen) return;
    SCH.aktiv = false;
    SCH.ladung = 0;
    SCH.anzeige = 0;
    if (SCH.styleEl) { SCH.styleEl.remove(); SCH.styleEl = null; }
  }

  function schieberUpdate(dt) {
    if (!SCH.aktiv) return;
    if (MENUE.ueber) {
      // über dem Menü ruht der Schieber, sonst würde jeder Klick dort Eiszapfen abschlagen
      SCH.px = MAUS.x; SCH.py = MAUS.y; SCH.vx = SCH.vy = 0;
      return;
    }
    const vx = (MAUS.x - SCH.px) / dt, vy = (MAUS.y - SCH.py) / dt;
    SCH.px = MAUS.x;
    SCH.py = MAUS.y;
    SCH.vx = lerp(SCH.vx, vx, 0.5);
    SCH.vy = lerp(SCH.vy, vy, 0.5);
    SCH.winkel = lerp(SCH.winkel, clamp(SCH.vx * 0.0006, -0.45, 0.45), 1 - Math.exp(-10 * dt));
    const tempo = Math.hypot(SCH.vx, SCH.vy);

    const bw = CONFIG.schieber.breite, x0 = MAUS.x - bw / 2, x1 = MAUS.x + bw / 2;
    let weg = 0;
    if (B.n && CONFIG.boden.aktiv) {
      const klinge = Math.max(0, H - MAUS.y);
      const a = clamp(Math.floor(x0 / B.cw), 0, B.n - 1), e = clamp(Math.ceil(x1 / B.cw), 0, B.n - 1);
      for (let i = a; i <= e; i++) {
        if (B.h[i] > klinge) { weg += B.h[i] - klinge; B.h[i] = klinge; }
      }
      if (weg > 0) {
        SCH.ladung += weg;
        const n = Math.min(6, Math.ceil(weg / 10));
        for (let k = 0; k < n; k++) {
          partikel({ typ: 'klumpen', x: rnd(x0, x1), y: MAUS.y - rnd(0, 6), vx: SCH.vx * 0.35 + rnd(-40, 40), vy: -rnd(40, 160) - Math.abs(SCH.vx) * 0.08, r: rnd(1, 2.4), life: rnd(0.4, 0.9), masse: 0 });
        }
      }
      if (SCH.ladung > 0) {
        if (SCH.vy < -350) {
          // Schwung nach oben: Schnee wird geworfen
          const stuecke = Math.min(30, Math.ceil(SCH.ladung / 6));
          const m = SCH.ladung / stuecke / KERN_SUMME;
          for (let k = 0; k < stuecke; k++) {
            partikel({ typ: 'klumpen', x: rnd(x0, x1), y: MAUS.y - rnd(2, 10), vx: SCH.vx * 0.6 + rnd(-60, 60), vy: SCH.vy * 0.8 + rnd(-80, 30), r: rnd(1.5, 3.2), life: 6, masse: m });
          }
        } else {
          // Schnee wird vor der Klinge hergeschoben
          const dir = Math.abs(SCH.vx) > 15 ? Math.sign(SCH.vx) : 0;
          if (dir !== 0) ablegen(Math.round((MAUS.x + dir * (bw / 2 + 6)) / B.cw), SCH.ladung / KERN_SUMME);
          else { ablegen(a - 4, SCH.ladung / KERN_SUMME / 2); ablegen(e + 4, SCH.ladung / KERN_SUMME / 2); }
        }
        SCH.ladung = 0;
      }
    }
    SCH.anzeige = lerp(SCH.anzeige, clamp(weg * 0.5, 0, 16), 1 - Math.exp(-8 * dt));

    // Flocken in der Luft werden verwirbelt
    for (const name of ['hinten', 'mitte', 'vorne']) {
      for (const f of FL[name]) {
        const dx = f.x - MAUS.x, dy = f.y - (MAUS.y - 14);
        const d2 = dx * dx + dy * dy;
        if (d2 < 3600) {
          const k = (1 - Math.sqrt(d2) / 60) * 0.5;
          f.schubX = lerp(f.schubX, clamp(SCH.vx * 0.35, -160, 160), k);
          f.schubY = lerp(f.schubY, clamp(SCH.vy * 0.25, -100, 100), k);
        }
      }
    }
    // Eiszapfen abschlagen
    if (CONFIG.eiszapfen.aktiv && tempo > 80 && MAUS.y - 30 < E.cacheH) {
      for (const z of E.zapfen) {
        if (z.laenge < 4 || Math.abs(z.x - MAUS.x) > bw / 2 + z.breite / 2) continue;
        const oben = kanteBei(z.x), unten = oben + z.laenge;
        if (MAUS.y - 28 < unten && MAUS.y > oben) {
          const trefferY = clamp(MAUS.y - 14, oben, unten);
          if (zapfenAbbrechen(z, SCH.vx * 0.4 + rnd(-30, 30), Math.max(0, SCH.vy * 0.3), clamp(SCH.vx * 0.01, -6, 6) + rnd(-2, 2))) {
            for (let k = 0; k < 5; k++) partikel({ typ: 'splitter', x: z.x, y: trefferY, vx: SCH.vx * 0.3 + rnd(-90, 90), vy: -rnd(40, 160), r: rnd(1.2, 2.6), rot: rnd(0, TAU), vrot: rnd(-12, 12), life: rnd(0.6, 1.1), masse: 0 });
          }
        }
      }
    }
    // An die Tannen schlagen: Schnee fällt von den Ästen
    if (tempo > 150) {
      for (const t of TANNEN.liste) {
        if (t.schlagCD > simZeit) continue;
        for (const e of t.ebenen) {
          if (e.schnee < 0.25 || Math.abs(MAUS.x - t.x) > e.hw + bw / 2) continue;
          if (MAUS.y > H + e.yTop && MAUS.y - 28 < H + e.yBot + 4) {
            tanneSchneeAbwerfen(t, e, Math.sign(MAUS.x - t.x) || 1);
            t.schlagCD = simZeit + 0.25;
            break;
          }
        }
      }
    }
    // Schilder anstoßen
    if (tempo > 120) {
      for (const sc of SCHILDER) {
        if (!sc.text || (sc.cd || 0) > simZeit) continue;
        const o = schildOben(sc);
        if (Math.abs(MAUS.x - sc.x) < sc.bw / 2 + bw / 2 && MAUS.y > o.y && MAUS.y - 28 < o.y + sc.bh + 10) {
          schildGetroffen(sc, Math.sign(SCH.vx) || 1);
          sc.cd = simZeit + 0.5;
        }
      }
    }
    // Schneemänner anrempeln
    if (tempo > 120) {
      for (const sm of SM) {
        if (!sm.fertig || sm.schubCD > simZeit) continue;
        if (Math.abs(MAUS.x - sm.x) < R1 * sm.s + bw / 2 && MAUS.y > sm.y - 2 * R1 * sm.s && MAUS.y < sm.y + 10) {
          sm.wackelV += (Math.sign(SCH.vx) || 1) * 2.5;
          sm.schubCD = simZeit + 1.2;
          sm.blickZiel = Math.sign(MAUS.x - sm.x) || 1;
          if (Math.random() < 0.6) blase(pick(['Hey, vorsichtig!', 'Nicht schubsen!', 'Huch!']), smKopfAnker(sm), 1.5);
        }
      }
      // Geschenke ausgraben
      for (const g of GESCHENKE) {
        if (Math.abs(g.x - MAUS.x) < bw / 2 + g.w / 2 && MAUS.y > g.y - g.h / 2 - 4 && MAUS.y < g.y + g.h / 2 + 12) {
          g.zustand = 'fallen';
          g.vx = SCH.vx * 0.5;
          g.vy = Math.min(-220, SCH.vy * 0.6 - 150);
          g.vrot = rnd(-6, 6);
          g.tiefe = 0;
          g.y = Math.min(g.y, MAUS.y - g.h / 2 - 2);
        }
      }
    }
  }

  function schieberZeichnen() {
    if (!SCH.aktiv || MENUE.ueber) return;
    ctx.save();
    ctx.translate(MAUS.x, MAUS.y);
    ctx.rotate(SCH.winkel);
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.3)';
    ctx.shadowBlur = 4;
    // Stiel
    ctx.strokeStyle = '#8b5a2b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(16, -92);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#c99567';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-0.8, -26);
    ctx.lineTo(15, -91);
    ctx.stroke();
    // Griff
    ctx.save();
    ctx.translate(17.5, -98);
    ctx.rotate(0.23);
    ctx.strokeStyle = '#1f1f1f';
    ctx.lineWidth = 3;
    rr(ctx, -8, -6, 16, 11, 4);
    ctx.stroke();
    ctx.restore();
    // Schaufelblatt
    ctx.shadowBlur = 4;
    const g = ctx.createLinearGradient(0, -28, 0, 0);
    g.addColorStop(0, '#e63946');
    g.addColorStop(1, '#a4161a');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(24, 0);
    ctx.lineTo(21, -24);
    ctx.quadraticCurveTo(0, -29, -21, -24);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    for (const x of [-12, 0, 12]) { ctx.moveTo(x, -3); ctx.lineTo(x * 0.92, -24); }
    ctx.stroke();
    ctx.fillStyle = '#adb5bd';
    ctx.fillRect(-24, -2.5, 48, 2.5);
    if (SCH.anzeige > 0.5) {
      const hh = Math.min(16, SCH.anzeige);
      ctx.fillStyle = '#f8fbff';
      ctx.beginPath();
      ctx.moveTo(-21, -3);
      ctx.quadraticCurveTo(0, -3 - hh * 2, 21, -3);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,170,200,0.6)';
      ctx.stroke();
    }
    ctx.restore();
  }

  /* =====================================================================
   *  TANNEN MIT LICHTERKETTEN
   * ===================================================================== */
  const TANNEN = { liste: [], randL: 0, randR: 0 };
  const LICHT_FARBEN = ['#ff3b3b', '#ffd23f', '#3fa7ff', '#4cd964', '#ff8c42', '#fff1b8', '#c77dff'];
  const LICHT_MODI = ['funkeln', 'lauf', 'wechsel', 'welle'];
  const GLUEH = {};

  function gluehSprite(f) {
    if (!GLUEH[f]) {
      const s = 48, c = makeCanvas(s, s), g = c.getContext('2d');
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, f + 'f0');
      gr.addColorStop(0.18, f + 'b0');
      gr.addColorStop(0.45, f + '40');
      gr.addColorStop(1, f + '00');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
      GLUEH[f] = c;
    }
    return GLUEH[f];
  }
  function zufallsFolge(seed) {
    let s = Math.floor(seed * 1000) % 2147483647 || 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }

  function tannenInit() {
    TANNEN.liste = [];
    TANNEN.randL = 0;
    TANNEN.randR = 0;
    if (!CONFIG.tannen.aktiv || W < 520) return;
    const sk = clamp(H / 900, 0.65, 1.15);
    for (const seite of [-1, 1]) {
      const anzahl = rndInt(CONFIG.tannen.proSeite[0], CONFIG.tannen.proSeite[1]);
      let rand = 0;
      for (let k = 0; k < anzahl; k++) {
        const hoehe = (k === 0 ? rnd(190, 240) : rnd(125, 165)) * sk;
        const breite = hoehe * rnd(0.58, 0.68);
        const abstand = (k === 0 ? rnd(12, 45) : rnd(88, 120)) * sk;
        const x = seite < 0 ? abstand : W - abstand;
        TANNEN.liste.push(tanneNeu(x, hoehe, breite, sk));
        rand = Math.max(rand, abstand + breite / 2);
      }
      if (seite < 0) TANNEN.randL = rand; else TANNEN.randR = rand;
    }
    TANNEN.liste.sort((a, b) => a.hoehe - b.hoehe);
  }

  function tanneNeu(x, hoehe, breite, sk) {
    const n = rndInt(5, 6);
    const C = hoehe * 0.88;
    const ebenen = [];
    for (let i = 0; i < n; i++) {
      const yBot = -hoehe + C * (i + 1) / n;
      const yTop = Math.max(-hoehe, yBot - C / n * 1.65);
      const hw = breite / 2 * (0.26 + 0.74 * (i + 1) / n);
      ebenen.push({ yTop, yBot, hw, zacken: Math.max(3, Math.round(hw / 8)), schnee: rnd(0.2, 0.45), draht: null });
    }
    const lichter = [];
    let idx = 0;
    const versatz = rndInt(0, LICHT_FARBEN.length - 1);
    for (let i = 1; i < n; i++) {
      const e = ebenen[i];
      const f = rnd(0.56, 0.7);
      const y = lerp(e.yTop, e.yBot, f);
      const hwY = e.hw * f * 0.92;
      const schraeg = rnd(-5, 5);
      const d = { x0: -hwY, y0: y - schraeg, x1: hwY, y1: y + schraeg, cx: 0, cy: y + rnd(9, 15) };
      e.draht = d;
      const anzahl = Math.max(3, Math.round((2 * hwY) / 11));
      for (let k = 0; k <= anzahl; k++) {
        const t = k / anzahl, u = 1 - t;
        lichter.push({
          lx: u * u * d.x0 + 2 * u * t * d.cx + t * t * d.x1,
          ly: u * u * d.y0 + 2 * u * t * d.cy + t * t * d.y1,
          farbe: LICHT_FARBEN[(idx + versatz) % LICHT_FARBEN.length], idx, sp: rnd(1.5, 4), ph: rnd(0, TAU),
        });
        idx++;
      }
    }
    return {
      x, hoehe, breite, sk, ebenen, lichter, seed: rnd(1, 100),
      modus: pick(LICHT_MODI), modusTimer: rnd(20, 35),
      lametta: { gold: Math.random() < 0.4, windungen: rnd(2.3, 3.2), phase: rnd(0, TAU), punkte: [], glanz: [] },
      schreck: 0,
      cache: null, dirty: true, cacheTimer: 0, rutschT: rnd(15, 40), schlagCD: 0,
    };
  }

  function ebenePfad(g, e) {
    const { yTop, yBot, hw, zacken } = e;
    g.beginPath();
    g.moveTo(0, yTop);
    g.quadraticCurveTo(-hw * 0.42, lerp(yTop, yBot, 0.55), -hw, yBot);
    const sw = (2 * hw) / zacken;
    for (let k = 0; k < zacken; k++) {
      const xa = -hw + k * sw, xb = xa + sw;
      g.quadraticCurveTo((xa + xb) / 2, yBot - 6, xb, yBot);
    }
    g.quadraticCurveTo(hw * 0.42, lerp(yTop, yBot, 0.55), 0, yTop);
    g.closePath();
  }

  function schneeAufEbene(g, e, seed) {
    const s = e.schnee;
    if (s < 0.05) return;
    const zf = zufallsFolge(seed);
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(140,165,205,0.55)';
    g.lineWidth = 0.6;
    // Kappen auf den Astspitzen
    const sw = (2 * e.hw) / e.zacken;
    for (let k = 0; k <= e.zacken; k++) {
      const x = -e.hw + k * sw;
      const kante = Math.abs(x) / e.hw;
      g.beginPath();
      g.ellipse(x * 0.97, e.yBot - 3.2 - kante * 1.5, sw * 0.36 * (0.4 + s), 1.4 + 2.6 * s, x * 0.004, 0, TAU);
      g.fill();
      g.stroke();
    }
    // Schneeauflage auf den Flanken
    g.lineCap = 'round';
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.5 + 3 * s;
    for (const sg of [-1, 1]) {
      g.beginPath();
      g.moveTo(sg * 1.5, e.yTop + 3);
      g.quadraticCurveTo(sg * e.hw * 0.4, lerp(e.yTop, e.yBot, 0.5), sg * e.hw * (0.55 + 0.3 * s), lerp(e.yTop, e.yBot, 0.78));
      g.stroke();
    }
    // einzelne Flecken auf den Zweigen
    const anzahl = Math.round(3 + e.hw / 12);
    for (let k = 0; k < anzahl; k++) {
      const f = 0.35 + zf() * 0.5;
      const x = (zf() * 2 - 1) * e.hw * f * 0.85;
      const y = lerp(e.yTop, e.yBot, f) + zf() * 4;
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.beginPath();
      g.ellipse(x, y, (2 + zf() * 3) * (0.4 + s), 1 + 1.6 * s, 0, 0, TAU);
      g.fill();
    }
  }

  function tanneCacheZeichnen(t) {
    const ox = t.breite / 2 + 16, oy = t.hoehe + 22, cw = t.breite + 32, ch = t.hoehe + 22 + 16;
    if (!t.cache) {
      t.cache = makeCanvas(cw * dpr, ch * dpr);
      Object.assign(t, { ox, oy, cw, ch });
    }
    const g = t.cache.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
    g.clearRect(-ox, -oy, cw, ch);
    const sw = t.hoehe * 0.075;
    g.fillStyle = '#5a3a22';
    g.fillRect(-sw / 2, -t.hoehe * 0.16, sw, t.hoehe * 0.16 + 14);
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.fillRect(sw * 0.1, -t.hoehe * 0.16, sw * 0.4, t.hoehe * 0.16 + 14);
    for (let i = t.ebenen.length - 1; i >= 0; i--) {
      const e = t.ebenen[i];
      ebenePfad(g, e);
      const gr = g.createLinearGradient(-e.hw, 0, e.hw, 0);
      gr.addColorStop(0, '#2f7a4c');
      gr.addColorStop(0.45, '#25693f');
      gr.addColorStop(1, '#123d24');
      g.save();
      g.shadowColor = 'rgba(0,20,10,0.35)';
      g.shadowBlur = 5;
      g.shadowOffsetY = 2;
      g.fillStyle = gr;
      g.fill();
      g.restore();
      g.strokeStyle = 'rgba(8,40,22,0.55)';
      g.lineWidth = 0.8;
      g.stroke();
      g.save();
      ebenePfad(g, e);
      g.clip();
      g.strokeStyle = 'rgba(10,45,25,0.35)';
      g.lineWidth = 1;
      g.beginPath();
      for (let k = 0; k < e.zacken * 2; k++) {
        const x = lerp(-e.hw, e.hw, (k + 0.5) / (e.zacken * 2));
        g.moveTo(x * 0.25, lerp(e.yTop, e.yBot, 0.35));
        g.lineTo(x, e.yBot + 2);
      }
      g.stroke();
      g.restore();
      if (e.draht && CONFIG.tannen.lichter) {
        g.strokeStyle = 'rgba(20,30,20,0.8)';
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(e.draht.x0, e.draht.y0);
        g.quadraticCurveTo(e.draht.cx, e.draht.cy, e.draht.x1, e.draht.y1);
        g.stroke();
      }
      schneeAufEbene(g, e, t.seed + i * 7);
    }
    if (CONFIG.tannen.lametta) lamettaZeichnen(g, t);
  }

  // halbe Breite der Tanne auf Höhe y (lokale Koordinaten)
  function tannenBreiteBei(t, y) {
    let hw = 0;
    for (const e of t.ebenen) {
      if (y < e.yTop || y > e.yBot) continue;
      hw = Math.max(hw, e.hw * Math.pow((y - e.yTop) / (e.yBot - e.yTop), 0.85));
    }
    return hw;
  }

  // Lamettagirlande, die sich spiralförmig um die Tanne windet
  function lamettaZeichnen(g, t) {
    const L = t.lametta, zf = zufallsFolge(t.seed + 3);
    const farben = L.gold ? ['#fff2b0', '#e0b84a', '#b8860b', '#ffd700', '#fff9de'] : ['#ffffff', '#c9d3dc', '#8f9ba8', '#e6ecf2', '#b3bfcb'];
    const basis = L.gold ? '#d4a73a' : '#b8c3ce';
    const y0 = -t.hoehe * 0.86, y1 = -t.hoehe * 0.2;
    const N = Math.round(t.hoehe * 3);
    const laeufe = [];
    let lauf = null;
    L.punkte = [];
    for (let k = 0; k <= N; k++) {
      const u = k / N;
      const th = L.phase + u * L.windungen * TAU;
      const yLinie = lerp(y0, y1, u);
      const hw = tannenBreiteBei(t, yLinie) * 0.95;
      const x = Math.sin(th) * hw;
      const y = yLinie + 6 * (1 - Math.abs(Math.sin(th)));   // Girlande hängt in der Mitte durch
      if (Math.cos(th) > -0.05 && hw > 3) {
        if (!lauf) { lauf = []; laeufe.push(lauf); }
        lauf.push({ x, y });
      } else {
        lauf = null;
      }
    }
    for (const r of laeufe) {
      if (r.length < 2) continue;
      g.save();
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.shadowColor = 'rgba(0,0,0,0.3)';
      g.shadowBlur = 2;
      g.shadowOffsetY = 1;
      g.strokeStyle = basis;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(r[0].x, r[0].y);
      for (const q of r) g.lineTo(q.x, q.y);
      g.stroke();
      g.restore();
      // Fransen
      g.lineWidth = 0.7;
      for (let k = 0; k < r.length; k++) {
        const q = r[k];
        for (let f = 0; f < 2; f++) {
          const w = Math.PI / 2 + (zf() - 0.5) * 2.2;
          const l = 1.8 + zf() * 3.2;
          g.strokeStyle = farben[Math.floor(zf() * farben.length)];
          g.beginPath();
          g.moveTo(q.x + (zf() - 0.5), q.y + (zf() - 0.5));
          g.lineTo(q.x + Math.cos(w) * l, q.y + Math.sin(w) * l);
          g.stroke();
        }
        if (k % 4 === 0) L.punkte.push({ x: q.x, y: q.y });
      }
    }
  }
  function tanneSchneeAbwerfen(t, e, seite) {
    const x = t.x + seite * e.hw * rnd(0.55, 0.95), y = H + e.yBot;
    const menge = Math.round(8 + e.schnee * 16);
    for (let k = 0; k < menge; k++) {
      partikel({ typ: 'klumpen', x: x + rnd(-10, 10), y: y + rnd(-8, 2), vx: seite * rnd(5, 45), vy: rnd(-25, 40), r: rnd(1.2, 3), life: 3, masse: 0.25 });
    }
    e.schnee = 0.1;
    t.dirty = true;
    t.schreck = simZeit + 0.6;
  }

  function tannenUpdate(dt) {
    for (const t of TANNEN.liste) {
      t.modusTimer -= dt;
      if (t.modusTimer <= 0) { t.modus = pick(LICHT_MODI); t.modusTimer = rnd(20, 35); }
      // Stern strahlt nach dem Lied auf und versprüht Funken
      if (t.glanz > 0) {
        if (Math.random() < t.glanz * dt * 25) {
          const w = rnd(0, TAU), v = rnd(20, 60);
          partikel({ typ: 'funke', x: t.x, y: H - t.hoehe - 4 * t.sk, vx: Math.cos(w) * v, vy: Math.sin(w) * v, r: rnd(1, 1.8), life: rnd(0.6, 1.1), farbe: '#ffd23f', ph: rnd(0, TAU), masse: 0 });
        }
        t.glanz = Math.max(0, t.glanz - dt / 6);
      }
      let geaendert = false;
      for (const e of t.ebenen) if (e.schnee < 1) { e.schnee = Math.min(1, e.schnee + dt / 200); geaendert = true; }
      t.cacheTimer -= dt;
      if (geaendert && t.cacheTimer <= 0) { t.dirty = true; t.cacheTimer = 10; }
      if (CONFIG.tannen.schneeRutschen) {
        t.rutschT -= dt;
        if (t.rutschT <= 0) {
          t.rutschT = rnd(18, 45);
          const kand = t.ebenen.filter((e) => e.schnee > 0.45);
          if (kand.length) tanneSchneeAbwerfen(t, pick(kand), Math.random() < 0.5 ? -1 : 1);
        }
      }
    }
  }

  function lichtHelligkeit(t, l) {
    const z = simZeit;
    // Singen die Kinder an dieser Tanne, blinken die Lichter im Dreivierteltakt
    if (RODEL.g && RODEL.g.tanne === t && singtGerade(RODEL.g)) {
      const schlag = Math.floor(z / TAKT), p = (z / TAKT) % 1;
      return l.idx % 3 === schlag % 3 ? 1 - 0.5 * p : 0.25;
    }
    switch (t.modus) {
      case 'funkeln': return 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(z * l.sp + l.ph), 2);
      case 'lauf': { const p = ((l.idx * 0.25 - z * 1.5) % 1 + 1) % 1; return 0.25 + 0.75 * Math.pow(p, 4); }
      case 'wechsel': return (l.idx % 2) === (Math.floor(z * 1.1) % 2) ? 1 : 0.25;
      default: return 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(l.idx * 0.45 - z * 2.6));
    }
  }

  function tannenRender() {
    for (const t of TANNEN.liste) {
      if (t.dirty) { tanneCacheZeichnen(t); t.dirty = false; }
      ctx.drawImage(t.cache, t.x - t.ox, H - t.oy, t.cw, t.ch);
      if (CONFIG.tannen.lichter) {
        for (const l of t.lichter) {
          const b = lichtHelligkeit(t, l);
          const x = t.x + l.lx, y = H + l.ly;
          ctx.globalAlpha = b * 0.9;
          const d = 9 + 11 * b;
          ctx.drawImage(gluehSprite(l.farbe), x - d / 2, y - d / 2, d, d);
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.arc(x, y, 2.1, 0, TAU);
          ctx.fillStyle = '#2a2a2a';
          ctx.fill();
          ctx.globalAlpha = 0.35 + 0.65 * b;
          ctx.fillStyle = l.farbe;
          ctx.fill();
          ctx.globalAlpha = b;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x - 0.6, y - 0.7, 0.7, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      // Lametta glitzert
      if (CONFIG.tannen.lametta && t.lametta.punkte.length) {
        const L = t.lametta;
        if (Math.random() < 0.35) L.glanz.push({ p: pick(L.punkte), t: 0, d: rnd(0.3, 0.6) });
        ctx.fillStyle = '#ffffff';
        for (let k = L.glanz.length - 1; k >= 0; k--) {
          const gl = L.glanz[k];
          gl.t += 1 / 60;
          if (gl.t > gl.d) { L.glanz.splice(k, 1); continue; }
          const a = Math.sin(gl.t / gl.d * Math.PI);
          ctx.globalAlpha = a * 0.6;
          ctx.drawImage(gluehSprite(L.gold ? '#ffd23f' : '#ffffff'), t.x + gl.p.x - 5, H + gl.p.y - 5, 10, 10);
          ctx.globalAlpha = a;
          stern(ctx, t.x + gl.p.x, H + gl.p.y, 3.2 * a + 0.5);
        }
        ctx.globalAlpha = 1;
      }
      // Stern
      const x = t.x, y = H - t.hoehe - 4 * t.sk;
      const puls = 0.75 + 0.25 * Math.sin(simZeit * 2.2 + t.seed);
      ctx.globalAlpha = Math.min(1, 0.8 * puls + (t.glanz || 0));
      const d = 36 * puls * t.sk * (1 + 2.6 * (t.glanz || 0));
      ctx.drawImage(gluehSprite('#ffd23f'), x - d / 2, y - d / 2, d, d);
      ctx.globalAlpha = 1;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = (k % 2 === 0 ? 8.5 : 3.6) * t.sk, a = -Math.PI / 2 + k * Math.PI / 5;
        if (k) ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = '#ffd23f';
      ctx.fill();
      ctx.strokeStyle = '#c99700';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }

  /* =====================================================================
   *  HASE
   * ===================================================================== */
  const HASE = { liste: [], naechster: CONFIG.hase.ersterNach, spuren: [] };

  function haseStart() {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const x = dir > 0 ? -30 : W + 30;
    // Kommt ein zweiter Hase dazu, bekommt er das andere Fell
    const schnee = CONFIG.hase.schneehase &&
      (HASE.liste.length ? !HASE.liste[0].schnee : Math.random() < 0.5);
    HASE.liste.push({
      dir, x, schnee, y: oberflaecheY(x), s: rnd(0.95, 1.15), hop: null, warte: 0.1,
      hopsBisPause: rndInt(3, 7), sitzen: 0, sitzZiel: 0, sitzDauer: 0,
      ohr: 0, ohrV: 0, flucht: 0, gesehen: false,
    });
    const iv = CONFIG.hase.intervall;
    HASE.naechster = Math.random() < CONFIG.hase.paarChance ? rnd(2, 6) : rnd(iv[0], iv[1]);
  }

  function haseUpdate(dt) {
    for (let i = HASE.spuren.length - 1; i >= 0; i--) {
      HASE.spuren[i].life -= dt;
      if (HASE.spuren[i].life <= 0) HASE.spuren.splice(i, 1);
    }
    if (!CONFIG.hase.aktiv) return;
    if (HASE.liste.length < CONFIG.hase.max) {
      HASE.naechster -= dt;
      if (HASE.naechster <= 0) haseStart();
    }
    for (let i = HASE.liste.length - 1; i >= 0; i--) {
      if (haseBewegen(HASE.liste[i], dt)) {
        HASE.liste.splice(i, 1);
        const iv = CONFIG.hase.intervall;
        HASE.naechster = Math.max(HASE.naechster, rnd(iv[0], iv[1]));
      }
    }
  }

  // Bewegt einen Hasen. Liefert true, sobald er den Bildschirm verlassen hat.
  function haseBewegen(h, dt) {
    // Gefahr: Schneeschieber oder Schneebälle in der Nähe
    let gefahr = null;
    if (SCH.aktiv && Math.abs(MAUS.x - h.x) < 150 && MAUS.y > H - 200) gefahr = MAUS.x;
    for (const b of BAELLE) if (Math.abs(b.x - h.x) < 110 && b.y > H - 170) gefahr = b.x;
    if (rodelGefaehrlich() && Math.abs(RODEL.g.sx - h.x) < 90) gefahr = RODEL.g.sx;
    if (rodelGefaehrlich() && Math.abs(RODEL.g.x - h.x) < 90) gefahr = RODEL.g.x;
    if (gefahr !== null) {
      if (h.flucht <= 0) h.ohrV -= 8;
      h.flucht = 2.5;
      if (!h.hop) h.dir = Math.sign(h.x - gefahr) || h.dir;
      h.sitzZiel = 0;
      h.sitzDauer = 0;
    }
    h.flucht = Math.max(0, h.flucht - dt);
    h.ohrV += (-h.ohr * 120 - h.ohrV * 8) * dt;
    h.ohr += h.ohrV * dt;
    if (Math.random() < dt * 0.7) h.ohrV += rnd(-6, 6);
    h.sitzen = lerp(h.sitzen, h.sitzZiel, 1 - Math.exp(-8 * dt));

    if (h.hop) {
      const hp = h.hop;
      hp.t += dt;
      const p = Math.min(1, hp.t / hp.dauer);
      h.x = lerp(hp.x0, hp.x1, p);
      h.y = lerp(hp.y0, oberflaecheY(hp.x1), p) - Math.sin(Math.PI * p) * hp.hoehe;
      if (p >= 1) {
        h.hop = null;
        h.y = oberflaecheY(h.x);
        h.warte = h.flucht > 0 ? 0.04 : rnd(0.05, 0.12);
        h.ohrV += 3;
        if (h.x > 0 && h.x < W) {
          HASE.spuren.push({ x: h.x, dir: h.dir, life: 50 });
          if (HASE.spuren.length > 160) HASE.spuren.shift();
          puff(h.x, h.y, 3, 0.35);
        }
      }
    } else {
      h.y = oberflaecheY(h.x);
      // Singen die Kinder in der Nähe, bleibt der Hase sitzen und hört zu
      const g = RODEL.g;
      if (g && singtGerade(g) && h.flucht <= 0 && h.x > 30 && h.x < W - 30 && Math.abs(g.x - h.x) < 280 && Math.abs(g.x - h.x) > 50) {
        h.dir = Math.sign(g.x - h.x) || h.dir;
        h.sitzZiel = 1;
        h.sitzDauer = Math.max(h.sitzDauer, rnd(1, 2.5));
        // Ohren zucken im Takt
        if (Math.random() < dt * 1.5) h.ohrV += rnd(3, 5);
      }
      if (h.sitzDauer > 0) {
        h.sitzDauer -= dt;
        if (h.sitzDauer <= 0) {
          h.sitzZiel = 0;
          h.warte = 0.35;
          if (Math.random() < 0.15) h.dir *= -1;
        }
      } else {
        h.warte -= dt;
        if (h.warte <= 0) {
          const imBild = h.x > 40 && h.x < W - 40;
          if (h.flucht <= 0 && imBild && h.hopsBisPause <= 0) {
            h.sitzZiel = 1;
            h.sitzDauer = rnd(1.8, 4);
            h.hopsBisPause = rndInt(3, 8);
            for (const sm of SM) {
              if (!sm.fertig || sm.wurf || Math.abs(sm.x - h.x) > 170) continue;
              sm.blickZiel = Math.sign(h.x - sm.x) || 1;
              sm.blickTimer = 4;
              if (!h.gesehen && Math.random() < 0.45) {
                h.gesehen = true;
                blase(pick(['Oh, ein Hase!', 'Hallo Hase!', 'Pssst, ein Hase!']), smKopfAnker(sm), 1.8);
              }
            }
          } else {
            const f = h.flucht > 0;
            const laenge = (f ? rnd(55, 75) : rnd(24, 38)) * h.s;
            h.hop = { x0: h.x, y0: h.y, x1: h.x + h.dir * laenge, t: 0, dauer: f ? 0.3 : rnd(0.32, 0.4), hoehe: (f ? rnd(18, 26) : rnd(9, 16)) * h.s };
            h.hopsBisPause--;
          }
        }
      }
    }
    return (h.dir > 0 && h.x > W + 40) || (h.dir < 0 && h.x < -40);
  }

  function spurenZeichnen() {
    ctx.fillStyle = 'rgb(100,124,165)';
    for (const s of HASE.spuren) {
      if (hoeheBei(s.x) < 1.5) continue;
      ctx.globalAlpha = Math.min(1, s.life / 15) * 0.5;
      const y = oberflaecheY(s.x) + 2.2;
      ctx.beginPath();
      ctx.ellipse(s.x + s.dir * 3, y - 0.5, 2.7, 0.9, 0, 0, TAU);
      ctx.ellipse(s.x + s.dir * 3.6, y + 1.1, 2.7, 0.9, 0, 0, TAU);
      ctx.ellipse(s.x - s.dir * 6, y + 0.3, 1.3, 0.8, 0, 0, TAU);
      ctx.ellipse(s.x - s.dir * 10.5, y + 0.5, 1.3, 0.8, 0, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function haseZeichnen() {
    for (const h of HASE.liste) haseEinzelnZeichnen(h);
  }
  function haseEinzelnZeichnen(h) {
    const p = h.hop ? Math.min(1, h.hop.t / h.hop.dauer) : 0;
    const luft = h.hop ? Math.sin(Math.PI * p) : 0;
    const sitz = h.sitzen;
    const L = (g, a, s) => lerp(lerp(g, a, luft), s, sitz);
    // Schneehase: weißes Fell mit bläulichem Schatten, damit er auf dem Schnee nicht verschwindet
    const fell = h.schnee ? '#f7f9fc' : '#9c7b5b';
    const dunkel = h.schnee ? '#d3dce8' : '#7a5c40';
    const bauch = h.schnee ? '#ffffff' : '#eadfcd';
    const umriss = h.schnee ? 'rgba(70,95,130,0.6)' : 'rgba(55,35,20,0.5)';

    ctx.save();
    ctx.translate(h.x, h.y + 1.5);
    ctx.scale(h.dir * h.s, h.s);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const ell = (x, y, rx, ry, rot, farbe) => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
      ctx.fillStyle = farbe;
      ctx.fill();
      ctx.strokeStyle = umriss;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    };

    const kx = L(10, 13, 3.5), ky = L(-14, -12.5, -24.5);
    const ohrW = L(-2.25, -2.7, -1.8) + h.ohr * 0.15;
    const ohr = (dx, w, farbe) => {
      const bx = kx - 2 + dx, by = ky - 3;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(w);
      ell(6.5, 0, 6.8, 1.9, 0, farbe);
      ctx.fillStyle = '#2b2018';
      ctx.beginPath();
      ctx.ellipse(12, 0, 1.6, 1.4, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(230,170,160,0.8)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.restore();
    };
    ohr(-1.5, ohrW - 0.12, dunkel);

    // Hinterlauf
    ell(L(-5, -15, -4), L(-1.2, -6, -1.2), 6.5, 1.8, L(0, 0.5, 0), dunkel);
    // Körper
    ell(L(-1, 0, -3), L(-9, -10, -13), L(11, 12.5, 9.5), L(6.5, 5.8, 7.2), L(0.05, 0, -0.95), fell);
    ell(L(1, 2, -1.5), L(-6.5, -7.5, -11), L(7, 8, 5), L(3, 2.6, 4.5), L(0.1, 0, -0.95), bauch);
    // Keule
    ell(L(-7, -6, -6), L(-6.5, -8, -5.5), L(6, 5.5, 6.5), L(5.5, 4.8, 6), 0, fell);
    // Vorderlauf
    ctx.strokeStyle = dunkel;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(L(6, 7, 2), L(-6, -8, -10));
    ctx.lineTo(L(7.5, 16, 3.5), L(-0.5, -6, -1));
    ctx.stroke();
    // Kopf
    ell(kx, ky, 5.8, 4.6, -0.2, fell);
    ell(kx + 3.2, ky + 1.6, 2.6, 2, 0, bauch);
    ohr(1, ohrW, fell);
    // Auge und Nase
    ctx.fillStyle = '#1a1410';
    ctx.beginPath();
    ctx.arc(kx + 1.8, ky - 1, 1.15, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(kx + 1.5, ky - 1.4, 0.4, 0, TAU);
    ctx.fill();
    const schnuppern = sitz > 0.5 ? Math.sin(simZeit * 26) * 0.4 : 0;
    ctx.fillStyle = '#d98a8a';
    ctx.beginPath();
    ctx.arc(kx + 5.4, ky + 0.6 + schnuppern, 0.9, 0, TAU);
    ctx.fill();
    // Blume (Schwanz)
    ell(L(-12, -12.5, -9), L(-10.5, -11, -6), 2.6, 2.3, 0, h.schnee ? '#ffffff' : '#fbfbfb');
    ctx.restore();
  }

  /* =====================================================================
   *  ROTKEHLCHEN
   * ===================================================================== */
  const ROT = { liste: [], naechster: CONFIG.rotkehlchen.ersterNach };

  // Weltkoordinaten eines Punktes am Schneemann (berücksichtigt das Wackeln)
  function smPunkt(sm, lx, ly) {
    const a = sm.wackel * 0.12, c = Math.cos(a), s = Math.sin(a);
    return { x: sm.x + (lx * c - ly * s) * sm.s, y: sm.y + (lx * s + ly * c) * sm.s };
  }

  function sitzplaetze() {
    const out = [];
    for (const sm of SM) {
      if (!sm.fertig) continue;
      out.push({
        key: 'hut' + sm.seed, gew: 3,
        pos: () => (SM.includes(sm) ? smPunkt(sm, 0, Y_KOPF - R3 + 3 + sm.hutY - hutHoehe(sm) - (sm.hutSchnee > 0.3 ? sm.hutSchnee * 0.9 : 0)) : null),
        unruhig: () => Math.abs(sm.wackelV) > 1.2 || sm.trefferT > 0,
      });
      for (const seite of [-1, 1]) {
        out.push({
          key: 'arm' + sm.seed + seite, gew: 2,
          pos: () => {
            if (!SM.includes(sm)) return null;
            const sch = armSchulter(seite), w = armWinkel(sm, seite);
            return smPunkt(sm, sch.x + Math.cos(w) * ARM_LAENGE * 0.72, sch.y + Math.sin(w) * ARM_LAENGE * 0.72 - 1);
          },
          unruhig: () => (sm.wurf && sm.wurf.dir === seite) || (sm.grussEnde > simZeit && sm.grussSeite === seite) || Math.abs(sm.wackelV) > 1.2,
        });
      }
    }
    for (const t of TANNEN.liste) {
      t.ebenen.forEach((e, i) => {
        if (i === 0) return;
        for (const seite of [-1, 1]) {
          out.push({
            key: 'tanne' + t.seed + '_' + i + seite, gew: 0.6,
            pos: () => (TANNEN.liste.includes(t) ? { x: t.x + seite * e.hw * 0.8, y: H + e.yBot - 3.5 - e.schnee * 2 } : null),
            unruhig: () => (t.schreck || 0) > simZeit,
          });
        }
      });
    }
    for (const sc of SCHILDER) {
      if (!sc.text || sc.auftauchen < 1) continue;
      for (const versatz of [-0.28, 0.28]) {
        out.push({
          key: 'schild' + sc.id + versatz, gew: 1.2,
          pos: () => {
            if (!sc.text) return null;
            const o = schildOben(sc), w = sc.kipp + sc.wackel * 0.15, dx = versatz * sc.bw;
            return { x: o.x + dx * Math.cos(w), y: o.y + dx * Math.sin(w) + 1 };
          },
          unruhig: () => Math.abs(sc.wackelV) > 0.5,
        });
      }
    }
    if (CONFIG.boden.aktiv) {
      const links = TANNEN.randL + 40, rechts = W - TANNEN.randR - 40;
      if (rechts > links) {
        const bx = rnd(links, rechts);
        out.push({ key: 'boden' + Math.round(bx), gew: 1.5, boden: true, bx, pos: null, unruhig: () => false });
      }
    }
    return out;
  }

  function platzWaehlen(v) {
    const belegt = new Set(ROT.liste.filter((o) => o !== v && o.platz).map((o) => o.platz.key));
    const freie = sitzplaetze().filter((p) => !belegt.has(p.key) && !p.unruhig() && (!v.platz || p.key !== v.platz.key));
    if (!freie.length) return null;
    let summe = 0;
    for (const p of freie) summe += p.gew;
    let r = Math.random() * summe;
    for (const p of freie) { r -= p.gew; if (r <= 0) return p; }
    return freie[freie.length - 1];
  }

  function platzPos(v, p) {
    if (p.boden) return { x: v.bodenX, y: oberflaecheY(v.bodenX) };
    return p.pos();
  }

  function fliegeZu(v, platz) {
    v.platz = platz;
    v.zustand = 'flug';
    v.hop = null;
    if (platz && platz.boden) v.bodenX = platz.bx;
    const p = platz ? platzPos(v, platz) : null;
    const zx = p ? p.x : (v.x < W / 2 ? -50 : W + 50), zy = p ? p.y : rnd(H * 0.05, H * 0.3);
    const d = Math.hypot(zx - v.x, zy - v.y);
    v.flug = { x0: v.x, y0: v.y, t: 0, dauer: clamp(d / 230, 0.6, 4.5), bogen: clamp(d * 0.15, 15, 70), zx, zy };
  }

  function vogelRoh() {
    const links = Math.random() < 0.5;
    return {
      x: links ? -30 : W + 30, y: rnd(H * 0.1, H * 0.45), dir: links ? 1 : -1, s: rnd(1, 1.15),
      zustand: 'flug', platz: null, flug: null, sitzT: 0, aktionT: 0.5, hop: null, bodenX: 0,
      kopf: 0, kopfZiel: 0, pickT: 0, schwanz: 0, schwanzV: 0, schnabelT: 0, ph: rnd(0, TAU), neigung: 0, zuhoeren: false,
    };
  }
  function vogelNeu() {
    const v = vogelRoh();
    const ziel = platzWaehlen(v);
    if (!ziel) return null;
    fliegeZu(v, ziel);
    return v;
  }

  // Beim Singen fliegen Rotkehlchen herbei und setzen sich in die Tanne
  function rotZurTanne(t, n) {
    if (!CONFIG.rotkehlchen.aktiv || !t) return;
    const praefix = 'tanne' + t.seed + '_';
    const belegt = new Set(ROT.liste.filter((o) => o.platz).map((o) => o.platz.key));
    const frei = sitzplaetze().filter((p) => p.key.startsWith(praefix) && !belegt.has(p.key));
    for (let k = 0; k < n && frei.length && ROT.liste.length < CONFIG.rotkehlchen.max + 2; k++) {
      const v = vogelRoh();
      v.zuhoeren = true;
      fliegeZu(v, frei.splice(rndInt(0, frei.length - 1), 1)[0]);
      ROT.liste.push(v);
    }
  }
  function rotNachDemLied() {
    for (const v of ROT.liste) {
      if (!v.zuhoeren) continue;
      v.zuhoeren = false;
      v.sitzT = Math.min(v.sitzT, rnd(2, 6));
    }
  }

  function gefahrNahe(v) {
    if (SCH.aktiv && Math.hypot(MAUS.x - v.x, MAUS.y - v.y) < 140) return true;
    for (const b of BAELLE) if (Math.hypot(b.x - v.x, b.y - v.y) < 100) return true;
    if (v.platz && v.platz.boden && HASE.liste.some((h) => Math.abs(h.x - v.x) < 45)) return true;
    if (v.platz && v.platz.boden && rodelGefaehrlich() && (Math.abs(RODEL.g.x - v.x) < 60 || Math.abs(RODEL.g.sx - v.x) < 60)) return true;
    if (v.platz && v.platz.boden && PING.p && Math.abs(PING.p.x - v.x) < 50) return true;
    return false;
  }

  function rotkehlchenUpdate(dt) {
    if (!CONFIG.rotkehlchen.aktiv) return;
    ROT.naechster -= dt;
    if (ROT.naechster <= 0) {
      ROT.naechster = rnd(CONFIG.rotkehlchen.intervall[0], CONFIG.rotkehlchen.intervall[1]);
      if (ROT.liste.length < CONFIG.rotkehlchen.max) {
        const v = vogelNeu();
        if (v) ROT.liste.push(v);
      }
    }
    for (let i = ROT.liste.length - 1; i >= 0; i--) {
      const v = ROT.liste[i];
      v.schwanzV += (-v.schwanz * 150 - v.schwanzV * 10) * dt;
      v.schwanz += v.schwanzV * dt;
      v.kopf = lerp(v.kopf, v.kopfZiel, 1 - Math.exp(-25 * dt));
      v.schnabelT = Math.max(0, v.schnabelT - dt);
      if (v.pickT > 0) { v.pickT -= dt; if (v.pickT <= 0) v.kopfZiel = 0; }

      if (v.zustand === 'flug') {
        const f = v.flug;
        f.t += dt;
        const p = Math.min(1, f.t / f.dauer), pe = (1 - Math.cos(Math.PI * p)) / 2;
        let tx = f.zx, ty = f.zy;
        if (v.platz) {
          const pos = platzPos(v, v.platz);
          if (!pos || (v.platz.unruhig() && p < 0.8)) { fliegeZu(v, Math.random() < 0.5 ? platzWaehlen(v) : null); continue; }
          tx = pos.x;
          ty = pos.y;
        }
        const altY = v.y;
        v.x = lerp(f.x0, tx, pe);
        v.y = lerp(f.y0, ty, pe) - Math.sin(Math.PI * p) * f.bogen + Math.sin(f.t * 9) * 3 * (1 - p);
        if (Math.abs(tx - f.x0) > 2) v.dir = Math.sign(tx - f.x0);
        v.neigung = lerp(v.neigung, clamp((v.y - altY) / Math.max(dt, 0.001) * 0.004, -0.4, 0.4), 0.2);
        if (p >= 1) {
          if (!v.platz) { ROT.liste.splice(i, 1); continue; }
          v.zustand = 'sitzen';
          v.neigung = 0;
          v.sitzT = v.zuhoeren ? 90 : rnd(5, 14);   // Zuhörer bleiben bis zum Ende des Liedes
          v.schwanzV += 6;
        }
        continue;
      }

      // sitzen
      const pos = platzPos(v, v.platz);
      if (!pos || v.platz.unruhig() || gefahrNahe(v)) {
        fliegeZu(v, Math.random() < 0.4 ? platzWaehlen(v) : null);
        continue;
      }
      if (v.hop) {
        v.hop.t += dt;
        const p = Math.min(1, v.hop.t / 0.18);
        v.bodenX = lerp(v.hop.x0, v.hop.x1, p);
        v.x = v.bodenX;
        v.y = oberflaecheY(v.bodenX) - Math.sin(Math.PI * p) * 5;
        if (p >= 1) v.hop = null;
      } else {
        v.x = pos.x;
        v.y = pos.y;
      }
      v.aktionT -= dt;
      if (v.aktionT <= 0) {
        v.aktionT = rnd(0.5, 1.6);
        const r = Math.random();
        if (r < 0.22) v.dir *= -1;
        else if (r < 0.42) v.schwanzV += rnd(6, 10);
        else if (r < 0.6) {
          v.schnabelT = 0.25;
          const n = rndInt(1, 2);
          for (let k = 0; k < n; k++) {
            partikel({ typ: 'note', x: v.x + v.dir * 7 * v.s, y: v.y - 14 * v.s - k * 6, vx: v.dir * rnd(6, 16), vy: -rnd(18, 30), r: 1, life: 1.3, text: pick(['♪', '♫']), masse: 0 });
          }
        } else if (v.platz.boden && r < 0.82) {
          v.kopfZiel = 1;
          v.pickT = 0.22;
        } else if (v.platz.boden) {
          const x1 = clamp(v.bodenX + v.dir * rnd(6, 14), TANNEN.randL + 20, W - TANNEN.randR - 20);
          v.hop = { x0: v.bodenX, x1, t: 0 };
        }
      }
      v.sitzT -= dt;
      if (v.sitzT <= 0) fliegeZu(v, Math.random() < 0.55 ? platzWaehlen(v) : null);
    }
  }

  function vogelZeichnen(v) {
    const fliegt = v.zustand === 'flug';
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.scale(v.dir * v.s, v.s);
    if (fliegt) ctx.rotate(v.neigung);
    ctx.rotate(v.kopf * 0.5);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const umriss = 'rgba(40,25,10,0.5)';
    const ell = (x, y, rx, ry, rot, farbe) => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
      ctx.fillStyle = farbe;
      ctx.fill();
    };
    // Flügelschlag im Bogenflug: Schlagphasen wechseln mit Gleitphasen
    const schlagen = fliegt && Math.sin(simZeit * 2.6 + v.ph) > -0.35;
    const flap = schlagen ? Math.sin(simZeit * 40 + v.ph) : 0.3;
    const fluegel = (farbe, versatz) => {
      ctx.save();
      ctx.translate(-0.5, -7.5);
      ctx.rotate(fliegt ? -0.3 + flap * 1.2 + versatz : 0.2);
      ell(-4, 0, fliegt ? 6 : 4.6, fliegt ? 2.4 : 2.5, 0, farbe);
      ctx.strokeStyle = umriss;
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.restore();
    };
    if (fliegt) fluegel('#5b4426', -0.25);
    // Schwanz
    ctx.fillStyle = '#6b4f2a';
    ctx.beginPath();
    ctx.moveTo(-4, -4.5);
    ctx.lineTo(-11.5, -7.5 - v.schwanz * 2.5);
    ctx.lineTo(-11, -4 - v.schwanz * 2.5);
    ctx.closePath();
    ctx.fill();
    // Beine
    if (!fliegt) {
      ctx.strokeStyle = '#5a4632';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-0.5, -2); ctx.lineTo(-0.5, 0); ctx.lineTo(1.3, 0);
      ctx.moveTo(1.2, -2); ctx.lineTo(1.2, 0); ctx.lineTo(3, 0);
      ctx.stroke();
    }
    // Körper, Bauch, rote Brust
    ell(0, -6, 6.2, 5, 0, '#8a6a3e');
    ctx.strokeStyle = umriss;
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ell(1.3, -3.8, 4.2, 2.8, 0, '#f4efe6');
    ell(3, -6.6, 3.7, 3.4, 0, '#e8622c');
    // Kopf
    ell(4, -10, 3.5, 3.4, 0, '#8a6a3e');
    ctx.stroke();
    ell(5.6, -9.4, 2.4, 2.6, 0, '#e8622c');
    if (!fliegt || !schlagen) fluegel('#6e5230', 0);
    else fluegel('#6e5230', 0.15);
    // Auge
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(5.5, -10.9, 0.85, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(5.3, -11.2, 0.3, 0, TAU);
    ctx.fill();
    // Schnabel (beim Zwitschern offen)
    const auf = v.schnabelT > 0 ? 0.6 : 0;
    ctx.fillStyle = '#3b2a1a';
    ctx.beginPath();
    ctx.moveTo(7.3, -10.4);
    ctx.lineTo(9.8, -9.9 - auf);
    ctx.lineTo(7.3, -9.5);
    ctx.closePath();
    ctx.fill();
    if (auf) {
      ctx.beginPath();
      ctx.moveTo(7.3, -9.6);
      ctx.lineTo(9.4, -9.2 + auf);
      ctx.lineTo(7.3, -9.1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /* =====================================================================
   *  COUNTDOWN-SCHILDER
   * ===================================================================== */
  const SCHILDER = [];

  function heuteInfo() {
    const j = new Date();
    return { jahr: j.getFullYear(), m: j.getMonth(), d: j.getDate(), heute: new Date(j.getFullYear(), j.getMonth(), j.getDate()) };
  }
  function tageBis(h, monat, tag, jahr) {
    return Math.round((new Date(jahr, monat, tag) - h.heute) / 86400000);
  }
  const tageText = (n) => (n === 1 ? 'Noch 1 Tag' : `Noch ${n} Tage`);

  // Schild 1: Heiligabend
  function textWeihnachten() {
    const h = heuteInfo();
    if (h.m === 0 && h.d <= 6) return ['Frohe', 'Weihnachten!'];
    if (h.m === 11 && h.d >= 24) return ['Frohe', 'Weihnachten!'];
    if (h.m === 11 || h.m >= CONFIG.schild.abMonat - 1) return [tageText(tageBis(h, 11, 24, h.jahr)), 'bis Heiligabend'];
    return null;
  }
  // Schild 2: Silvester, taucht nach Weihnachten auf
  function textSilvester() {
    const h = heuteInfo();
    if (h.m === 11 && h.d >= CONFIG.schild.silvesterAb) {
      if (h.d === 31) return ['Heute ist', 'Silvester!'];
      return [tageText(tageBis(h, 11, 31, h.jahr)), 'bis Silvester'];
    }
    if (h.m === 0 && h.d <= 6) return ['Frohes', 'neues Jahr!'];
    return null;
  }

  function schilderInit() {
    const alt = SCHILDER.splice(0);
    if (!CONFIG.schild.aktiv) return;
    const links = TANNEN.randL + 58, rechts = W - TANNEN.randR - 58;
    const defs = [
      { id: 'weihnachten', textFn: textWeihnachten, x: CONFIG.schild.seite === 'rechts' ? rechts : links, kipp: -0.05 },
      { id: 'silvester', textFn: textSilvester, x: CONFIG.schild.seite === 'rechts' ? links : rechts, kipp: 0.045 },
    ];
    for (const d of defs) {
      const vorher = alt.find((a) => a.id === d.id);
      SCHILDER.push(Object.assign({
        text: null, cache: null, dirty: true, schnee: vorher ? vorher.schnee : 0.25, wackel: 0, wackelV: 0,
        auftauchen: vorher ? vorher.auftauchen : 0, pruefTimer: 0, schneeTimer: 0, bw: 0, bh: 0,
      }, d));
    }
  }

  function schildCacheZeichnen(sc) {
    const font = 'bold 13px Georgia, "Times New Roman", serif';
    const mess = makeCanvas(1, 1).getContext('2d');
    mess.font = font;
    const tw = Math.max(...sc.text.map((z) => mess.measureText(z).width));
    const bw = Math.ceil(tw + 22), bh = 40, pfosten = 72;
    const cw = bw + 16, ch = bh + pfosten + 14;
    sc.bw = bw;
    sc.bh = bh;
    sc.pfosten = pfosten;
    if (!sc.cache || sc.cache.width !== Math.ceil(cw * dpr) || sc.cache.height !== Math.ceil(ch * dpr)) sc.cache = makeCanvas(cw * dpr, ch * dpr);
    sc.cw = cw;
    sc.ch = ch;
    const g = sc.cache.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cw, ch);
    const bx = 8, by = 12;
    // Pfosten
    const pg = g.createLinearGradient(cw / 2 - 3.5, 0, cw / 2 + 3.5, 0);
    pg.addColorStop(0, '#7a4f2a');
    pg.addColorStop(1, '#4e3118');
    g.fillStyle = pg;
    g.fillRect(cw / 2 - 3.5, by + bh - 4, 7, pfosten + 6);
    // Brett
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.35)';
    g.shadowBlur = 4;
    g.shadowOffsetY = 2;
    const bg = g.createLinearGradient(0, by, 0, by + bh);
    bg.addColorStop(0, '#b47a45');
    bg.addColorStop(1, '#85522a');
    g.fillStyle = bg;
    rr(g, bx, by, bw, bh, 4);
    g.fill();
    g.restore();
    g.strokeStyle = '#5a3519';
    g.lineWidth = 1.2;
    g.stroke();
    // Maserung
    const zf = zufallsFolge(sc.id.length * 13.7);
    g.strokeStyle = 'rgba(90,50,20,0.28)';
    g.lineWidth = 0.7;
    for (let k = 0; k < 6; k++) {
      const y = by + 5 + k * 6 + zf() * 3;
      g.beginPath();
      g.moveTo(bx + 3, y);
      g.bezierCurveTo(bx + bw * 0.3, y + zf() * 3 - 1.5, bx + bw * 0.6, y + zf() * 3 - 1.5, bx + bw - 3, y + zf() * 2 - 1);
      g.stroke();
    }
    g.fillStyle = '#9aa0a6';
    for (const [nx, ny] of [[bx + 5, by + 5], [bx + bw - 5, by + 5], [bx + 5, by + bh - 5], [bx + bw - 5, by + bh - 5]]) {
      g.beginPath();
      g.arc(nx, ny, 1.3, 0, TAU);
      g.fill();
    }
    // eingebrannte Schrift
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    sc.text.forEach((zeile, k) => {
      const y = by + 13 + k * 15;
      g.fillStyle = 'rgba(240,200,150,0.45)';
      g.fillText(zeile, bx + bw / 2, y + 1);
      g.fillStyle = '#3b2210';
      g.fillText(zeile, bx + bw / 2, y);
    });
    // Schneehaube
    const hs = 2 + 6 * sc.schnee;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(bx - 3, by + 2);
    const stufen = Math.round(bw / 9);
    for (let k = 0; k <= stufen; k++) {
      const x = bx - 3 + (bw + 6) * k / stufen;
      g.lineTo(x, by + 1 - hs * (0.7 + 0.3 * Math.sin(k * 1.9 + 1)));
    }
    g.lineTo(bx + bw + 3, by + 2);
    g.quadraticCurveTo(bx + bw + 1, by + 4.5, bx + bw - 4, by + 3);
    g.lineTo(bx + 4, by + 3);
    g.quadraticCurveTo(bx - 1, by + 4.5, bx - 3, by + 2);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(140,165,200,0.6)';
    g.lineWidth = 0.7;
    g.stroke();
  }

  function schilderUpdate(dt) {
    for (const sc of SCHILDER) {
      sc.pruefTimer -= dt;
      if (sc.pruefTimer <= 0) {
        sc.pruefTimer = 60;
        const neu = sc.textFn();
        if (JSON.stringify(neu) !== JSON.stringify(sc.text)) {
          if (neu && !sc.text) sc.auftauchen = 0;
          sc.text = neu;
          sc.dirty = true;
        }
      }
      if (!sc.text) continue;
      sc.auftauchen = Math.min(1, sc.auftauchen + dt / 1.6);
      if (sc.schnee < 1) {
        sc.schnee = Math.min(1, sc.schnee + dt / 240);
        sc.schneeTimer -= dt;
        if (sc.schneeTimer <= 0) { sc.schneeTimer = 5; sc.dirty = true; }
      }
      sc.wackelV += (-sc.wackel * 60 - sc.wackelV * 5) * dt;
      sc.wackel += sc.wackelV * dt;
    }
  }

  function schildOben(sc) {
    const hoch = (1 - easeOutBack(sc.auftauchen)) * (sc.bh + sc.pfosten);
    return { x: sc.x, y: H + 10 + hoch - sc.ch + 12 - 2 - 6 * sc.schnee };
  }

  function schilderRender() {
    for (const sc of SCHILDER) {
      if (!sc.text) continue;
      if (sc.dirty) { schildCacheZeichnen(sc); sc.dirty = false; }
      const hoch = (1 - easeOutBack(sc.auftauchen)) * (sc.bh + sc.pfosten);
      ctx.save();
      ctx.translate(sc.x, H + 10 + hoch);
      ctx.rotate(sc.kipp + sc.wackel * 0.15);
      ctx.drawImage(sc.cache, -sc.cw / 2, -sc.ch, sc.cw, sc.ch);
      ctx.restore();
    }
  }

  function schildGetroffen(sc, richtung) {
    sc.wackelV += richtung * 2.2;
    if (sc.schnee > 0.15) {
      const o = schildOben(sc);
      for (let k = 0; k < Math.round(6 + sc.schnee * 12); k++) {
        partikel({ typ: 'klumpen', x: o.x + rnd(-sc.bw / 2, sc.bw / 2), y: o.y + rnd(0, 6), vx: richtung * rnd(10, 60), vy: rnd(-60, 10), r: rnd(1, 2.6), life: 3, masse: 0.2 });
      }
      sc.schnee = 0.05;
      sc.dirty = true;
    }
  }

  /* =====================================================================
   *  KINDER MIT SCHLITTEN
   * ===================================================================== */
  const RODEL = { g: null, naechster: CONFIG.rodeln.ersterNach };
  const RODEL_HOPF = 0.36;   // Dauer des Hüpfers auf den Schlitten (s)
  const KIND_FARBEN = [
    { mantel: '#d62828', muetze: '#ffd166', hose: '#2b2d42' },
    { mantel: '#277da1', muetze: '#f94144', hose: '#3d405b' },
    { mantel: '#43aa8b', muetze: '#f3722c', hose: '#2b2d42' },
    { mantel: '#9b5de5', muetze: '#00bbf9', hose: '#352f44' },
    { mantel: '#f8961e', muetze: '#577590', hose: '#2b2d42' },
  ];

  function hangWinkel(x) {
    return Math.atan2(hoeheBei(x - 6) - hoeheBei(x + 6), 12);
  }
  function rodelBereich() {
    return { links: TANNEN.randL + 30, rechts: W - TANNEN.randR - 30 };
  }
  function gipfelSuchen(ausser) {
    const { links, rechts } = rodelBereich();
    let best = (links + rechts) / 2, wert = -1;
    for (let x = links + 70; x <= rechts - 70; x += 6) {
      if (ausser !== undefined && Math.abs(x - ausser) < 40) continue;
      const h = hoeheBei(x) + rnd(0, 6);
      if (h > wert) { wert = h; best = x; }
    }
    return best;
  }

  // „O Tannenbaum“ (Volkslied, gemeinfrei). Jede Strophe hat sechs Zeilen.
  const LIED = [
    ['O Tannenbaum, o Tannenbaum,', 'wie treu sind deine Blätter!', 'Du grünst nicht nur zur Sommerzeit,',
      'nein, auch im Winter, wenn es schneit.', 'O Tannenbaum, o Tannenbaum,', 'wie treu sind deine Blätter!'],
    ['O Tannenbaum, o Tannenbaum,', 'du kannst mir sehr gefallen!', 'Wie oft hat schon zur Winterszeit',
      'ein Baum von dir mich hoch erfreut!', 'O Tannenbaum, o Tannenbaum,', 'du kannst mir sehr gefallen!'],
  ];
  const TAKT = 0.55;        // Sekunden pro Schlag (Dreivierteltakt)
  const ZEILE = TAKT * 6;   // zwei Takte pro Liedzeile

  function liedZeilen() {
    const n = clamp(rndInt(CONFIG.rodeln.singen.strophen[0], CONFIG.rodeln.singen.strophen[1]), 1, LIED.length);
    const zeilen = [];
    for (let k = 0; k < n; k++) {
      if (k) zeilen.push(null);   // kurze Pause zwischen den Strophen
      zeilen.push(...LIED[k]);
    }
    return zeilen;
  }

  // Innerste Tanne einer Seite und die Stelle daneben, an der die Kinder stehen
  function singPlatz(s) {
    const seiten = [-1, 1].filter((seite) => TANNEN.liste.some((t) => Math.sign(t.x - W / 2) === seite));
    if (!seiten.length) return null;
    const seite = pick(seiten);
    let tanne = null;
    for (const t of TANNEN.liste) {
      if (Math.sign(t.x - W / 2) !== seite) continue;
      if (!tanne || Math.abs(t.x - W / 2) < Math.abs(tanne.x - W / 2)) tanne = t;
    }
    const rand = seite < 0 ? TANNEN.randL : TANNEN.randR;
    return { seite, tanne, x: seite < 0 ? rand + 40 * s : W - rand - 40 * s };
  }

  function rodelStart() {
    const { links, rechts } = rodelBereich();
    if (rechts - links < 260) return;
    let dir = Math.random() < 0.5 ? 1 : -1;
    const a = rndInt(0, KIND_FARBEN.length - 1);
    let b = rndInt(0, KIND_FARBEN.length - 2);
    if (b >= a) b++;
    const s = rnd(CONFIG.rodeln.groesse[0], CONFIG.rodeln.groesse[1]);
    // Zufall: singen, Schneeballschlacht oder nur rodeln
    const sg = CONFIG.rodeln.singen, sl = CONFIG.rodeln.schlacht, wahl = Math.random();
    let platz = null, kampf = null;
    if (sg.aktiv && wahl < sg.anteil) platz = singPlatz(s);
    else if (sl.aktiv && wahl < sg.anteil + sl.anteil) kampf = schlachtPlatz(s);
    if (platz) dir = -platz.seite;   // kommen an der Tanne vorbei herein
    if (kampf) dir = -kampf.seite;   // kommen von der Seite, auf der sie in Deckung gehen
    const x = dir > 0 ? -50 : W + 50;
    RODEL.g = {
      zustand: 'gehen', dir, x, ziel: platz ? platz.x : kampf ? kampf.c + dir * 48 * s : gipfelSuchen(),
      sx: x - dir * 32 * s, sv: 0, fahrDir: 1, ende: false, renn: false,
      sRicht: dir, k: null, hopT: 0,
      fahrten: rndInt(CONFIG.rodeln.fahrten[0], CONFIG.rodeln.fahrten[1]), t: 0, ph: 0,
      farben: [KIND_FARBEN[a], KIND_FARBEN[b]], s, sturz: 0, sturzT: 0,
      // Singen
      tanne: platz ? platz.tanne : null, lied: null, zeile: -1, zeileT: 0, notenT: 0,
      schiefZeile: -1, schiefT: 0, blickT: 0,
      // Schneeballschlacht
      sm: kampf ? kampf.sm : null, c: kampf ? kampf.c : 0, kipp: 0, wackel: 0, wuerfe: 0, smT: 0, finale: false,
      maxWuerfe: rndInt(sl.wuerfe[0], sl.wuerfe[1]),
    };
  }

  function singtGerade(g) {
    return g.zustand === 'singen' && g.zeile >= 0 && g.lied[g.zeile] !== null;
  }
  // Kinder stehen nur da: kein Grund zur Flucht für Hase und Rotkehlchen
  function rodelGefaehrlich() {
    return RODEL.g && RODEL.g.zustand !== 'singen' && RODEL.g.zustand !== 'verbeugen';
  }

  /* ---------- Schneeballschlacht der Kinder gegen einen Schneemann ---------- */
  // c ist die Stelle, an der der aufgestellte Schlitten als Deckung steht
  function schlachtPlatz(s) {
    if (SB.aktiv) return null;
    const { links, rechts } = rodelBereich();
    const fertige = SM.filter((sm) => sm.fertig && !sm.wurf);
    for (let versuch = 0; versuch < 6 && fertige.length; versuch++) {
      const sm = pick(fertige), seite = Math.random() < 0.5 ? -1 : 1;
      const c = sm.x + seite * rnd(170, 230);
      const a = Math.min(sm.x, c + seite * 32 * s), e = Math.max(sm.x, c + seite * 32 * s);
      // kein anderer Schneemann und kein Schild zwischen Schneemann und Kindern oder an der Deckung
      const frei = SM.every((o) => o === sm || o.x < a - 50 || o.x > e + 50) &&
        SCHILDER.every((sc) => !sc.text || Math.abs(sc.x - c) > 80);
      if (frei && c + seite * 32 * s > links && c + seite * 32 * s < rechts && c > links && c < rechts) return { sm, seite, c };
    }
    return null;
  }
  function kinderSchlacht() {
    return RODEL.g && RODEL.g.sm && (RODEL.g.zustand === 'aufbauen' || RODEL.g.zustand === 'schlacht');
  }
  function kindBoden(g, k) {
    return oberflaecheY(k.x);
  }

  function schlachtAufbauen(g) {
    g.zustand = 'aufbauen';
    g.t = 0;
    g.sx = g.c + g.dir * 16 * g.s;
    // die Kinder gehen hinter den Schlitten zurück
    g.k = [
      { x: g.x, ziel: g.c - g.dir * 8 * g.s, dir: -g.dir, zust: 'gehen', t: 0, warte: rnd(0.3, 1), los: false, geschoepft: false },
      { x: g.x - g.dir * 10 * g.s, ziel: g.c - g.dir * 24 * g.s, dir: -g.dir, zust: 'gehen', t: 0, warte: rnd(1.2, 2.2), los: false, geschoepft: false },
    ];
  }

  function kinderFlucht(g, mitLachen) {
    g.zustand = 'gehen';
    g.ende = true;
    g.renn = true;
    g.dir = -g.dir;
    g.x = g.k[1].x;
    g.ziel = g.dir > 0 ? W + 100 : -100;
    g.kipp = 0;
    g.sm = null;
    if (mitLachen) blase(pick(['Hilfe! Hihi!', 'Rückzug!', 'Weg hier!']), () => (RODEL.g ? { x: RODEL.g.x, y: oberflaecheY(RODEL.g.x) - 36 * RODEL.g.s } : null), 1.6);
  }

  function kindAnker(g, k) {
    return () => (RODEL.g === g && g.k ? { x: k.x, y: kindBoden(g, k) - 36 * g.s } : null);
  }

  function schlachtUpdateKinder(g, dt) {
    const sm = g.sm;
    if (!SM.includes(sm) || !sm.fertig) { kinderFlucht(g, false); return; }
    g.wackel = Math.max(0, g.wackel - dt * 3);
    if (g.zustand === 'aufbauen') {
      let unterwegs = false;
      for (const k of g.k) {
        const d = k.ziel - k.x;
        if (Math.abs(d) > 0.5) { k.x += Math.sign(d) * Math.min(Math.abs(d), 42 * dt); unterwegs = true; }
        else k.dir = g.dir;
      }
      if (unterwegs) { g.ph += dt * 9; return; }
      g.kipp = Math.min(1, g.kipp + dt / 0.45);
      if (g.kipp >= 1) {
        g.zustand = 'schlacht';
        g.smT = rnd(1.5, 2.5);
        for (const k of g.k) k.zust = 'hocken';
        blase(pick(['Angriff!', 'Schneeballschlacht!', 'Auf ihn!']), kindAnker(g, g.k[0]), 1.5);
        sm.blickZiel = Math.sign(g.x - sm.x) || 1;
        sm.blickTimer = 3;
      }
      return;
    }
    // Kinder werfen abwechselnd
    for (const k of g.k) {
      k.t += dt;
      if (k.zust === 'hocken') {
        k.warte -= dt;
        const anderer = g.k[0] === k ? g.k[1] : g.k[0];
        if (k.warte <= 0 && !g.finale && g.wuerfe < g.maxWuerfe && anderer.zust !== 'werfen') {
          k.zust = 'schoepfen'; k.t = 0; k.geschoepft = false; k.los = false;
        }
      } else if (k.zust === 'schoepfen') {
        if (!k.geschoepft && k.t > 0.25) {
          k.geschoepft = true;
          const i = Math.round((k.x + g.dir * 8 * g.s) / B.cw);
          for (let d = -1; d <= 1; d++) if (i + d >= 0 && i + d < B.n) B.h[i + d] = Math.max(0, B.h[i + d] - 1);
          puff(k.x + g.dir * 8 * g.s, kindBoden(g, k), 3, 0.3);
        }
        if (k.t > 0.5) { k.zust = 'werfen'; k.t = 0; }
      } else if (k.zust === 'werfen') {
        if (!k.los && k.t >= 0.7 * 0.55) {
          k.los = true;
          g.wuerfe++;
          kindWirft(g, k, sm);
        }
        if (k.t >= 0.7) { k.zust = 'hocken'; k.t = 0; k.warte = rnd(0.8, 2.2); }
      } else if (k.zust === 'sturz') {
        if (k.t > 1.5) { k.zust = 'hocken'; k.t = 0; k.warte = rnd(0.6, 1.4); }
      }
    }
    // Der Schneemann wirft zurück, am Ende einen großen Ball
    if (!sm.wurf) {
      if (g.wuerfe >= g.maxWuerfe && !g.finale && g.k.every((k) => k.zust !== 'werfen')) {
        g.finale = true;
        const k = g.k[0];
        sm.wurf = { t: 0, ziel: { kind: k, gross: true }, dir: Math.sign(k.x - sm.x) || 1, los: false, geschoepft: false };
        blase(pick(['Jetzt kommt der Große!', 'Na wartet!', 'Achtung!']), smKopfAnker(sm), 1.6);
      } else if (!g.finale) {
        g.smT -= dt;
        if (g.smT <= 0) {
          g.smT = rnd(1.4, 2.8);
          const k = pick(g.k);
          sm.wurf = { t: 0, ziel: { kind: k }, dir: Math.sign(k.x - sm.x) || 1, los: false, geschoepft: false };
        }
      }
      sm.blickZiel = Math.sign(g.x - sm.x) || 1;
      sm.blickTimer = 1;
    }
  }

  function kindWirft(g, k, sm) {
    const hand = { x: k.x + g.dir * 6 * g.s, y: kindBoden(g, k) - 30 * g.s };
    const ziele = smKreise(sm);
    const z = ziele[rndInt(0, ziele.length - 1)];
    let tx = z.x + rnd(-4, 4), ty = z.y;
    if (Math.random() < 0.3) { tx += g.dir * rnd(40, 120); ty -= rnd(0, 20); }   // daneben, fliegt weiter
    const dx = tx - hand.x, dy = ty - hand.y;
    const T = clamp(Math.abs(dx) / 360, 0.45, 1.3);
    BAELLE.push({ x: hand.x, y: hand.y, vx: dx / T, vy: (dy - 0.5 * G_BALL * T * T) / T, werfer: null, anker: kindAnker(g, k), vonKind: true, alter: 0, spur: [] });
  }

  // Trifft ein Schneemann-Ball die Deckung oder ein werfendes Kind?
  function kinderGetroffen(b) {
    const g = RODEL.g;
    if (!kinderSchlacht() || g.zustand !== 'schlacht') return false;
    const boden = oberflaecheY(g.c);
    const a = Math.min(g.c, g.c + g.dir * 15 * g.s), e = Math.max(g.c, g.c + g.dir * 15 * g.s);
    if (b.x > a && b.x < e && b.y > boden - 28 * g.s) {
      puff(b.x, b.y, 10, 0.6, -b.vx * 0.1);
      g.wackel = 1;
      return true;
    }
    for (const k of g.k) {
      if (k.zust !== 'werfen') continue;
      const dx = b.x - k.x, dy = b.y - (kindBoden(g, k) - 22 * g.s), r = 10 * g.s;
      if (dx * dx + dy * dy < r * r) {
        puff(b.x, b.y, 14, 0.8, b.vx * 0.1);
        k.zust = 'sturz';
        k.t = 0;
        blase(pick(['Hihi!', 'Uff!', 'Kalt!', 'Daneben, haha!']), kindAnker(g, k), 1.4);
        if (Math.random() < 0.5) blase(pick(['Treffer!', 'Haha!', 'Volltreffer!']), smKopfAnker(b.werfer), 1.4);
        return true;
      }
    }
    return false;
  }

  function schlachtZeichnen(g) {
    const boden = oberflaecheY(g.c);
    for (const k of [g.k[1], g.k[0]]) {
      const f = g.farben[g.k.indexOf(k)];
      const ky = kindBoden(g, k) - 1.5;
      ctx.save();
      ctx.translate(k.x, ky);
      if (k.zust === 'gehen') {
        ctx.scale((Math.abs(k.ziel - k.x) > 0.5 ? Math.sign(k.ziel - k.x) : g.dir) * g.s, g.s);
        kindStehend(f, Math.abs(k.ziel - k.x) > 0.5 ? 'gehen' : 'stehen', g.ph);
      } else if (k.zust === 'sturz') {
        // auf den Po gefallen, rappelt sich nach einer Weile auf
        ctx.scale(g.dir * g.s, g.s);
        ctx.rotate(-0.25 * Math.max(0, 1 - k.t / 1.5));
        ctx.translate(-4, 1.5);
        kindSitzend(f, k.t > 0.4 && k.t < 1.1);
      } else {
        ctx.scale(g.dir * g.s, g.s);
        if (k.zust === 'hocken') kindStehend(f, 'stehen', 0, { hocke: 1 });
        else if (k.zust === 'schoepfen') kindStehend(f, 'schoepfen', 0, { hocke: 0.7, beuge: 0.7 });
        else {
          const p = clamp(k.t / 0.7, 0, 1);
          const hocke = p < 0.2 ? 1 - p / 0.2 : p > 0.85 ? (p - 0.85) / 0.15 : 0;
          kindStehend(f, 'werfen', 0, { hocke, wurf: p });
        }
      }
      ctx.restore();
    }
    // Schlitten, hochkant als Deckung aufgestellt
    ctx.save();
    ctx.translate(g.c, boden + 1);
    ctx.scale(g.dir * g.s, g.s);
    ctx.rotate(-(easeOutBack(g.kipp) * 1.1 + Math.sin(g.wackel * 20) * g.wackel * 0.08));
    ctx.translate(16, 0);
    rodelZeichnenLokal();
    ctx.restore();
  }

  function singenStarten(g) {
    g.zustand = 'singen';
    g.t = 0;
    g.lied = liedZeilen();
    g.zeile = -1;
    g.zeileT = 0.8;   // kurz Luft holen
    g.schiefZeile = Math.random() < CONFIG.rodeln.singen.schief ? rndInt(1, g.lied.length - 1) : -1;
    rotZurTanne(g.tanne, rndInt(1, 2));
  }

  function singenUpdate(g, dt) {
    g.blickT = Math.max(0, g.blickT - dt);
    g.zeileT -= dt;
    if (g.zeileT <= 0) {
      g.zeile++;
      if (g.zeile >= g.lied.length) {
        // Lied zu Ende: verbeugen, ein Schneemann lobt
        g.zustand = 'verbeugen';
        g.t = 0;
        g.zeile = -1;
        rotNachDemLied();
        let best = null;
        for (const sm of SM) {
          if (!sm.fertig || sm.wurf) continue;
          if (!best || Math.abs(sm.x - g.x) < Math.abs(best.x - g.x)) best = sm;
        }
        if (best) {
          blase(pick(['Bravo!', 'Schön gesungen!', 'Zugabe!']), smKopfAnker(best), 2);
          best.grussEnde = simZeit + 1.6;
          best.grussSeite = Math.sign(g.x - best.x) || 1;
        }
        return;
      }
      const text = g.lied[g.zeile];
      g.zeileT = text === null ? TAKT * 3 : ZEILE;
      if (text !== null) {
        blase(text, () => (RODEL.g ? { x: RODEL.g.x - RODEL.g.dir * 5 * RODEL.g.s, y: oberflaecheY(RODEL.g.x) - 36 * RODEL.g.s } : null), ZEILE - 0.2);
      }
      // letzte Zeile: der Stern auf der Tanne strahlt
      if (g.zeile === g.lied.length - 1 && g.tanne) g.tanne.glanz = 1;
      if (g.zeile === g.schiefZeile && text !== null) g.schiefT = rnd(0.6, ZEILE - 1);
    }
    if (!singtGerade(g)) return;
    // Noten steigen auf
    g.notenT -= dt;
    if (g.notenT <= 0) {
      g.notenT = rnd(0.35, 0.7);
      const k = Math.random() < 0.5 ? 0 : 1;
      const kx = g.x - g.dir * (k ? 16 : 0) * g.s;
      partikel({ typ: 'note', x: kx + g.dir * 4 * g.s, y: oberflaecheY(kx) - 27 * g.s, vx: g.dir * rnd(6, 16), vy: -rnd(18, 30), r: 1, life: 1.6, text: pick(['♪', '♫', '♩']), masse: 0 });
    }
    // einmal schief: krumme Note, das andere Kind schaut herüber
    if (g.schiefT > 0) {
      g.schiefT -= dt;
      if (g.schiefT <= 0) {
        const kx = g.x - g.dir * 16 * g.s;
        partikel({ typ: 'note', x: kx + g.dir * 4 * g.s, y: oberflaecheY(kx) - 27 * g.s, vx: g.dir * 8, vy: -16, r: 1, life: 2, text: '♪', masse: 0, farbe: '#7b4fb5', schief: 1 });
        g.blickT = 1.5;
      }
    }
    // Schneemänner in der Nähe schauen zu
    for (const sm of SM) {
      if (sm.fertig && !sm.wurf && Math.abs(sm.x - g.x) < 500) { sm.blickZiel = Math.sign(g.x - sm.x) || 1; sm.blickTimer = 1; }
    }
  }

  function rodelUpdate(dt) {
    if (!CONFIG.rodeln.aktiv) return;
    const g = RODEL.g;
    if (!g) {
      RODEL.naechster -= dt;
      if (RODEL.naechster <= 0) {
        RODEL.naechster = rnd(CONFIG.rodeln.intervall[0], CONFIG.rodeln.intervall[1]);
        if (B.mittel >= CONFIG.rodeln.mindestBoden) rodelStart();
      }
      return;
    }
    g.t += dt;
    const zielRicht = g.zustand === 'gehen' || g.zustand === 'singen' || g.zustand === 'verbeugen' ? g.dir : g.fahrDir;
    g.sRicht += (zielRicht - g.sRicht) * Math.min(1, dt * 7);
    if (g.zustand === 'aufbauen' || g.zustand === 'schlacht') {
      schlachtUpdateKinder(g, dt);
    } else if (g.zustand === 'singen') {
      singenUpdate(g, dt);
    } else if (g.zustand === 'verbeugen') {
      if (g.t > 1.6) {
        g.tanne = null;
        g.zustand = 'gehen';
        if (Math.random() < CONFIG.rodeln.singen.danachRodeln) {
          g.ziel = gipfelSuchen();
        } else {
          g.ende = true;
          g.ziel = g.x < W / 2 ? -100 : W + 100;
        }
      }
    } else if (g.zustand === 'gehen') {
      const richtung = Math.sign(g.ziel - g.x) || g.dir;
      g.dir = richtung;
      g.x += richtung * (g.renn ? 115 : 42) * dt;
      g.ph += dt * (g.renn ? 16 : 9);
      g.sx += (g.x - g.dir * 32 * g.s - g.sx) * Math.min(1, dt * 4);
      if (g.ende) {
        if (g.x < -60 || g.x > W + 60) RODEL.g = null;
      } else if (g.sm && Math.abs(g.ziel - g.x) < 3) {
        schlachtAufbauen(g);
      } else if (g.tanne && Math.abs(g.ziel - g.x) < 3) {
        singenStarten(g);
      } else if (Math.abs(g.ziel - g.x) < 3) {
        g.zustand = 'aufsitzen';
        g.t = 0;
        g.hopT = 0;
        const dl = hoeheBei(g.sx - 90), dr = hoeheBei(g.sx + 90);
        g.fahrDir = dl < dr ? -1 : dl > dr ? 1 : (Math.random() < 0.5 ? -1 : 1);
        const { links, rechts } = rodelBereich();
        if (g.sx - links < 80) g.fahrDir = 1;
        if (rechts - g.sx < 80) g.fahrDir = -1;
        // Beide Kinder gehen zu ihrem Sitzplatz auf dem Schlitten (vorne/hinten je nach Fahrtrichtung)
        g.k = [
          { x: g.x, ziel: g.sx + g.fahrDir * 3 * g.s, dir: g.dir, laeuft: true },
          { x: g.x - g.dir * 10 * g.s, ziel: g.sx - g.fahrDir * 8 * g.s, dir: g.dir, laeuft: true },
        ];
      }
    } else if (g.zustand === 'aufsitzen') {
      let unterwegs = false;
      for (const k of g.k) {
        const d = k.ziel - k.x;
        if (Math.abs(d) > 0.5) {
          k.x += Math.sign(d) * Math.min(Math.abs(d), 42 * dt);
          k.dir = Math.sign(d);
          unterwegs = true;
        } else {
          k.laeuft = false;
          k.dir = g.fahrDir;
        }
      }
      if (unterwegs) g.ph += dt * 9;
      else g.hopT += dt;              // beide da: gemeinsam auf den Schlitten hüpfen
      if (g.hopT >= RODEL_HOPF) {
        g.zustand = 'fahren';
        g.t = 0;
        g.sv = g.fahrDir * 75;
        g.sturz = 0;
        blase(pick(['Juhuuu!', 'Wiiiii!', 'Schneller!', 'Los geht\'s!']), () => (RODEL.g ? { x: RODEL.g.sx, y: oberflaecheY(RODEL.g.sx) - 32 * RODEL.g.s } : null), 1.6);
      }
    } else if (g.zustand === 'fahren') {
      const hang = (hoeheBei(g.sx - 4) - hoeheBei(g.sx + 4)) / 8;
      g.sv += (520 * hang - Math.sign(g.sv) * 30) * dt;
      g.sv = clamp(g.sv, -320, 320);
      g.sx += g.sv * dt;
      const tempo = Math.abs(g.sv);
      // Rodelspur und Schneegischt
      const i = Math.round(g.sx / B.cw);
      for (let d = -3; d <= 3; d++) {
        const j = i + d;
        if (j >= 0 && j < B.n && B.h[j] > 3) B.h[j] -= Math.min(0.6, tempo * 0.002) * dt * 10 * 0.1;
      }
      if (tempo > 60 && Math.random() < tempo / 300) {
        partikel({ typ: 'klumpen', x: g.sx - Math.sign(g.sv) * 14 * g.s, y: oberflaecheY(g.sx) - 1, vx: -g.sv * 0.25 + rnd(-30, 30), vy: -rnd(30, 90), r: rnd(0.8, 1.8), life: rnd(0.4, 0.8), masse: 0 });
      }
      const { links, rechts } = rodelBereich();
      let stopp = g.t > 0.6 && tempo < 9;
      if (g.sx < links || g.sx > rechts) {
        g.sx = clamp(g.sx, links, rechts);
        puff(g.sx, oberflaecheY(g.sx), 10, 0.8);
        stopp = true;
      }
      if (stopp) {
        g.sv = 0;
        g.zustand = 'absteigen';
        g.t = 0;
        g.sturz = Math.random() < 0.25 ? 1 : 0;
        if (g.sturz) {
          puff(g.sx + g.fahrDir * 22 * g.s, oberflaecheY(g.sx), 12, 0.9);
          blase(pick(['Uiii!', 'Hoppla!', 'Hihi!']), () => (RODEL.g ? { x: RODEL.g.sx + RODEL.g.fahrDir * 22 * RODEL.g.s, y: oberflaecheY(RODEL.g.sx) - 22 * RODEL.g.s } : null), 1.3);
        }
      }
    } else if (g.zustand === 'absteigen') {
      if (g.t > (g.sturz ? 1.4 : 0.6)) {
        g.fahrten--;
        g.x = g.sx + g.fahrDir * 14 * g.s;
        g.sturz = 0;
        g.zustand = 'gehen';
        if (g.fahrten <= 0) {
          g.ende = true;
          g.ziel = g.x < W / 2 ? -100 : W + 100;
        } else {
          g.ziel = gipfelSuchen();
        }
      }
    }
  }

  // mund: 0 = Lächeln, > 0 = offener Mund beim Singen. bommel: seitliches Wackeln der Bommel
  function kopfZeichnen(f, hx, hy, mund = 0, bommel = 0) {
    ctx.fillStyle = '#f5c9a6';
    ctx.beginPath();
    ctx.arc(hx, hy, 5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(80,40,20,0.35)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(240,120,120,0.45)';
    ctx.beginPath();
    ctx.arc(hx + 2.4, hy + 1.6, 1.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(hx + 2.3, hy - 0.4, 0.75, 0, TAU);
    ctx.fill();
    if (mund > 0) {
      ctx.fillStyle = '#7a2a22';
      ctx.beginPath();
      ctx.ellipse(hx + 3, hy + 2.3, 0.9, 0.4 + 1.1 * mund, 0, 0, TAU);
      ctx.fill();
    } else {
      ctx.strokeStyle = '#7a3b2e';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(hx + 2.6, hy + 1.6, 1.3, 0.3, 1.6);
      ctx.stroke();
    }
    ctx.fillStyle = f.muetze;
    ctx.beginPath();
    ctx.arc(hx, hy - 0.8, 5.4, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    rr(ctx, hx - 5.5, hy - 2, 11, 2.6, 1.2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hx - 2.2 + bommel, hy - 7 - Math.abs(bommel) * 0.3, 2.1, 0, TAU);
    ctx.fill();
  }

  // o.mund, o.bommel: siehe kopfZeichnen. o.beuge: Oberkörper kippt an der Hüfte nach vorne.
  // o.hocke (0 bis 1): in die Knie gehen. o.wurf (0 bis 1): Wurfbewegung des vorderen Arms.
  function kindStehend(f, pose, ph, o = {}) {
    const beuge = o.beuge || 0, hocke = o.hocke || 0, huefte = -11 + 8 * hocke;
    ctx.lineCap = 'round';
    const oben = (fn) => {
      if (!beuge && !hocke) { fn(); return; }
      ctx.save();
      ctx.translate(0, huefte);
      ctx.rotate(beuge);
      ctx.translate(0, 11);
      fn();
      ctx.restore();
    };
    const sw = Math.sin(ph);
    const bein = (a) => {
      const fx = Math.sin(a) * 11, fy = -11 + Math.cos(a) * 11;
      ctx.strokeStyle = f.hose;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, huefte);
      if (hocke) ctx.lineTo(fx / 2 + 6 * hocke, (huefte + fy) / 2);   // Knie zeigt nach vorne
      ctx.lineTo(fx, fy - 1);
      ctx.stroke();
      ctx.fillStyle = '#3a2a20';
      ctx.beginPath();
      ctx.ellipse(fx + 1, fy - 0.6, 2.8, 1.6, 0, 0, TAU);
      ctx.fill();
    };
    const arm = (hx, hy) => {
      ctx.strokeStyle = f.mantel;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -19.5);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = f.muetze;
      ctx.beginPath();
      ctx.arc(hx, hy, 1.5, 0, TAU);
      ctx.fill();
    };
    bein(-sw * 0.5);
    oben(() => {
      if (pose === 'singen') arm(7.5, -17.5);
      else arm(Math.sin(sw * 0.6) * 9, -19.5 + Math.cos(sw * 0.6) * 9);
      ctx.fillStyle = f.mantel;
      rr(ctx, -5, -23, 10, 13, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.fillRect(-5, -12.5, 10, 2);
    });
    bein(sw * 0.5);
    oben(() => {
      if (pose === 'ziehen') arm(8.5, -14 + Math.sin(ph * 2) * 0.6);
      else if (pose === 'schoepfen') arm(8, -9.5);
      else if (pose === 'werfen') {
        const p = o.wurf || 0;
        const a = p < 0.45 ? lerp(0.3, -2.6, p / 0.45) : p < 0.6 ? lerp(-2.6, 1.9, (p - 0.45) / 0.15) : lerp(1.9, 0.6, (p - 0.6) / 0.4);
        const hx = Math.sin(a) * 9, hy = -19.5 + Math.cos(a) * 9;
        arm(hx, hy);
        if (p < 0.55) kugelSchneeball(hx, hy - 1, 2.2);
      } else if (pose === 'singen') {
        // Liederbuch vor dem Bauch, mit beiden Händen gehalten
        ctx.fillStyle = '#8c1c2c';
        rr(ctx, 4.5, -21.5, 5, 6.5, 0.8);
        ctx.fill();
        ctx.fillStyle = '#f4ecd8';
        ctx.fillRect(5.2, -21, 1.2, 5.5);
        arm(6, -16.5);
      } else arm(Math.sin(-sw * 0.6) * 9, -19.5 + Math.cos(-sw * 0.6) * 9);
      ctx.fillStyle = f.muetze;
      rr(ctx, -4.5, -24, 9.5, 2.6, 1.2);
      ctx.fill();
      kopfZeichnen(f, 0.5, -28.5, o.mund || 0, o.bommel || 0);
    });
  }

  function kindSitzend(f, jubeln) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = f.hose;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, -1.5);
    ctx.lineTo(7, -3.5);
    ctx.lineTo(10.5, -0.8);
    ctx.stroke();
    ctx.fillStyle = '#3a2a20';
    ctx.beginPath();
    ctx.ellipse(11.5, -0.6, 2.6, 1.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = f.mantel;
    rr(ctx, -4.5, -13, 9.5, 12.5, 4);
    ctx.fill();
    ctx.strokeStyle = f.mantel;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (jubeln) {
      ctx.moveTo(0, -10); ctx.lineTo(4, -20);
      ctx.moveTo(0, -10); ctx.lineTo(-3, -20);
    } else {
      ctx.moveTo(0, -10); ctx.lineTo(7, -5);
    }
    ctx.stroke();
    ctx.fillStyle = f.muetze;
    for (const [hx, hy] of jubeln ? [[4, -20], [-3, -20]] : [[7, -5]]) {
      ctx.beginPath();
      ctx.arc(hx, hy, 1.5, 0, TAU);
      ctx.fill();
    }
    rr(ctx, -4, -14, 9.5, 2.6, 1.2);
    ctx.fill();
    kopfZeichnen(f, 1, -18.5);
  }

  function rodelZeichnenLokal() {
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#7b4a22';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.lineTo(10, 0);
    ctx.quadraticCurveTo(16, 0, 16, -5);
    ctx.quadraticCurveTo(16, -8, 13, -7.5);
    ctx.moveTo(-11, 0); ctx.lineTo(-11, -6);
    ctx.moveTo(-1, 0); ctx.lineTo(-1, -6);
    ctx.moveTo(8, 0); ctx.lineTo(8, -6);
    ctx.stroke();
    const hg = ctx.createLinearGradient(0, -9, 0, -6);
    hg.addColorStop(0, '#c98c52');
    hg.addColorStop(1, '#9a6233');
    ctx.fillStyle = hg;
    rr(ctx, -16, -9, 27, 3.2, 1.2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,40,15,0.6)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }

  // Kinder stehen nebeneinander und singen, der Schlitten steht hinter ihnen
  function chorZeichnen(g) {
    const sy = oberflaecheY(g.sx);
    ctx.save();
    ctx.translate(g.sx, sy + 1);
    ctx.rotate(hangWinkel(g.sx));
    ctx.scale(g.sRicht * g.s, g.s);
    rodelZeichnenLokal();
    ctx.restore();
    const singt = singtGerade(g);
    const takt = simZeit * TAU / (TAKT * 3);   // eine Schaukelbewegung pro Takt
    const verbeugung = g.zustand === 'verbeugen' ? Math.sin(Math.PI * clamp(g.t / 1.4, 0, 1)) * 0.9 : 0;
    for (const k of [1, 0]) {
      const kx = g.x - g.dir * (k ? 16 : 0) * g.s;
      const versatz = k ? 0.9 : 0;
      const schaukel = singt ? Math.sin(takt + versatz) * 0.07 : 0;
      const hops = singt ? Math.abs(Math.sin((takt + versatz) * 1.5)) * 0.8 : 0;
      const mund = singt ? 0.4 + 0.6 * Math.abs(Math.sin(simZeit * TAU / TAKT + k)) : 0;
      // Kind 0 schaut zum schiefen Kind 1 hinüber
      const dir = k === 0 && g.blickT > 0 ? -g.dir : g.dir;
      ctx.save();
      ctx.translate(kx, oberflaecheY(kx) - 1.5 - hops * g.s);
      ctx.scale(dir * g.s * (k ? 0.95 : 1), g.s * (k ? 0.95 : 1));
      ctx.rotate(schaukel * dir * g.dir);
      kindStehend(g.farben[k], g.zustand === 'singen' ? 'singen' : 'stehen', 0, { mund, bommel: Math.sin(takt * 2 + versatz) * (singt ? 1.4 : 0), beuge: verbeugung });
      ctx.restore();
    }
  }

  function rodelZeichnen() {
    const g = RODEL.g;
    if (!g) return;
    if (g.zustand === 'singen' || g.zustand === 'verbeugen') { chorZeichnen(g); return; }
    if (g.zustand === 'aufbauen' || g.zustand === 'schlacht') { schlachtZeichnen(g); return; }
    const sy = oberflaecheY(g.sx);
    const auf = g.zustand === 'aufsitzen';
    const hopP = auf ? clamp(g.hopT / RODEL_HOPF, 0, 1) : 0;
    const hopY = Math.sin(Math.PI * hopP) * 7;   // Hüpfhöhe in lokalen Einheiten
    const sitzen = g.zustand === 'fahren' || (auf && hopP >= 0.5) || (g.zustand === 'absteigen' && !g.sturz && g.t < 0.3);
    const sw = hangWinkel(g.sx);
    // Seil beim Ziehen
    if (g.zustand === 'gehen') {
      const hand = { x: g.x + g.dir * 2 * g.s, y: oberflaecheY(g.x) - 14 * g.s };
      const vorne = { x: g.sx + g.dir * 13 * g.s, y: sy - 7.5 * g.s };
      ctx.strokeStyle = '#6b4a2a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(vorne.x, vorne.y);
      ctx.quadraticCurveTo((vorne.x + hand.x) / 2, Math.max(vorne.y, hand.y) + 5, hand.x, hand.y);
      ctx.stroke();
    }
    // hinteres Kind beim Gehen
    if (!sitzen) {
      const k2x = g.zustand === 'gehen' ? g.x - g.dir * 10 * g.s : auf ? g.k[1].x : g.sx - g.fahrDir * 16 * g.s;
      const k2dir = g.zustand === 'gehen' ? g.dir : auf ? g.k[1].dir : g.fahrDir;
      const k2pose = g.zustand === 'gehen' || (auf && g.k[1].laeuft) ? 'gehen' : 'stehen';
      ctx.save();
      ctx.translate(k2x, oberflaecheY(k2x) - 1.5 - hopY * g.s);
      if (g.sturz && g.zustand === 'absteigen') {
        ctx.translate(g.fahrDir * 26 * g.s, 1.5);
        const p = Math.min(1, g.t / 0.4);
        ctx.rotate(g.fahrDir * lerp(0, 1.4, p) * (g.t < 1 ? 1 : lerp(1, 0, (g.t - 1) / 0.4)));
      }
      ctx.scale(k2dir * g.s * 0.95, g.s * 0.95);
      kindStehend(g.farben[1], k2pose, g.ph + 1.3);
      ctx.restore();
    }
    // Schlitten (mit sitzenden Kindern)
    ctx.save();
    ctx.translate(g.sx, sy + 1);
    ctx.rotate(sw);
    ctx.scale(g.sRicht * g.s, g.s);
    rodelZeichnenLokal();
    if (sitzen) {
      const jubeln = g.zustand === 'fahren' && Math.abs(g.sv) > 110;
      ctx.translate(0, -hopY);
      ctx.save();
      ctx.translate(-8, -9);
      kindSitzend(g.farben[1], jubeln);
      ctx.restore();
      ctx.save();
      ctx.translate(3, -9);
      kindSitzend(g.farben[0], false);
      ctx.restore();
    }
    ctx.restore();
    // vorderes Kind
    if (!sitzen) {
      const kx = g.zustand === 'gehen' ? g.x : auf ? g.k[0].x : g.sx + g.fahrDir * 14 * g.s;
      const kdir = g.zustand === 'gehen' ? g.dir : auf ? g.k[0].dir : g.fahrDir;
      const kpose = g.zustand === 'gehen' ? 'ziehen' : auf && g.k[0].laeuft ? 'gehen' : 'stehen';
      ctx.save();
      ctx.translate(kx, oberflaecheY(kx) - 1.5 - hopY * g.s);
      ctx.scale(kdir * g.s, g.s);
      kindStehend(g.farben[0], kpose, g.ph);
      ctx.restore();
    }
  }

  /* =====================================================================
   *  PINGUIN (seltener Gast)
   * ===================================================================== */
  const PING = { p: null, naechster: CONFIG.pinguin.ersterNach };

  function pinguinStart() {
    const dir = Math.random() < 0.5 ? 1 : -1;
    PING.p = {
      dir, x: dir > 0 ? -30 : W + 30, zustand: 'watscheln', t: 0, dauer: rnd(2, 3.5), v: 0,
      zyklen: rndInt(2, 3), ph: 0, liegen: 0, paddel: 0, paddelT: 0, flossen: 0, gesehen: false, raus: false, s: rnd(0.95, 1.1),
    };
  }

  function pinguinUpdate(dt) {
    if (!CONFIG.pinguin.aktiv) return;
    const p = PING.p;
    if (!p) {
      PING.naechster -= dt;
      if (PING.naechster <= 0) {
        PING.naechster = rnd(CONFIG.pinguin.intervall[0], CONFIG.pinguin.intervall[1]);
        pinguinStart();
      }
      return;
    }
    p.t += dt;
    const imBild = p.x > 40 && p.x < W - 40;
    if (!p.gesehen && imBild) {
      const sm = SM.filter((s) => s.fertig).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
      if (sm && Math.abs(sm.x - p.x) < 220) {
        p.gesehen = true;
        sm.blickZiel = Math.sign(p.x - sm.x) || 1;
        sm.blickTimer = 5;
        blase(pick(['Ein Pinguin?!', 'Was macht der denn hier?', 'Hat der sich verlaufen?']), smKopfAnker(sm), 2);
      }
    }
    if (p.zustand === 'watscheln') {
      p.x += p.dir * 28 * dt;
      p.ph += dt * 9;
      p.liegen = Math.max(0, p.liegen - dt * 3);
      if (p.t > p.dauer && imBild) { p.zustand = Math.random() < 0.3 ? 'umschauen' : 'hinlegen'; p.t = 0; }
    } else if (p.zustand === 'umschauen') {
      p.flossen = Math.sin(p.t * 14) * (p.t < 1 ? 1 : 0);
      if (p.t > 0.7 && p.t < 0.75 && Math.random() < 0.5) p.dir *= -1;
      if (p.t > 1.4) { p.flossen = 0; p.zustand = 'hinlegen'; p.t = 0; }
    } else if (p.zustand === 'hinlegen') {
      p.liegen = Math.min(1, p.t / 0.35);
      if (p.t >= 0.35) {
        p.zustand = 'rutschen';
        p.t = 0;
        p.v = p.dir * rnd(150, 200);
        puff(p.x, oberflaecheY(p.x), 5, 0.5);
      }
    } else if (p.zustand === 'rutschen') {
      const hang = (hoeheBei(p.x - 4) - hoeheBei(p.x + 4)) / 8;
      p.v += (480 * hang - Math.sign(p.v) * 22) * dt;
      p.paddelT -= dt;
      if (p.paddelT <= 0 && (Math.abs(p.v) < 130 || p.raus)) {
        p.paddelT = 0.7;
        p.paddel = 1;
        p.v += p.dir * 45;
      }
      p.paddel = Math.max(0, p.paddel - dt * 3);
      p.v = clamp(p.v, -300, 300);
      p.x += p.v * dt;
      // Rutschspur in die Schneedecke drücken
      const i = Math.round(p.x / B.cw);
      for (let d = -3; d <= 3; d++) {
        const j = i + d;
        if (j >= 0 && j < B.n && B.h[j] > 2) B.h[j] -= 0.12;
      }
      if (Math.abs(p.v) > 80 && Math.random() < 0.4) {
        partikel({ typ: 'klumpen', x: p.x + p.dir * 10, y: oberflaecheY(p.x) - 1, vx: p.v * 0.3 + rnd(-30, 30), vy: -rnd(20, 70), r: rnd(0.7, 1.6), life: 0.5, masse: 0 });
      }
      if (!p.raus && Math.abs(p.v) < 15) {
        p.zyklen--;
        p.zustand = 'aufstehen';
        p.t = 0;
      }
    } else if (p.zustand === 'aufstehen') {
      p.liegen = Math.max(0, 1 - p.t / 0.45);
      if (p.t >= 0.45) {
        if (p.zyklen <= 0) {
          p.raus = true;
          p.dir = p.x < W / 2 ? -1 : 1;
        }
        p.zustand = p.raus ? 'hinlegen' : 'watscheln';
        p.t = 0;
        p.dauer = rnd(1.2, 2.8);
      }
    }
    if (p.x < -60 || p.x > W + 60) {
      if (p.t > 1 || p.raus) PING.p = null;
    }
  }

  function pinguinZeichnen() {
    const p = PING.p;
    if (!p) return;
    const L = p.liegen;
    const y = oberflaecheY(p.x);
    ctx.save();
    ctx.translate(p.x, y + 0.5);
    ctx.rotate(hangWinkel(p.x) * L);
    ctx.scale(p.dir * p.s, p.s);
    const watschel = p.zustand === 'watscheln' ? Math.sin(p.ph) * 0.13 : 0;
    // Füße
    const fuss = (fx, hebung) => {
      ctx.fillStyle = '#f4a024';
      ctx.beginPath();
      ctx.ellipse(fx, -1 - hebung, 3.2, 1.3, 0, 0, TAU);
      ctx.fill();
    };
    if (L < 0.5) {
      fuss(-1.5, p.zustand === 'watscheln' ? Math.max(0, Math.sin(p.ph)) * 1.5 : 0);
      fuss(3, p.zustand === 'watscheln' ? Math.max(0, -Math.sin(p.ph)) * 1.5 : 0);
    }
    ctx.translate(0, lerp(-12, -6.5, L));
    ctx.rotate(L * Math.PI / 2 + watschel * (1 - L));
    // hintere Flosse
    const flosse = (versatz, farbe) => {
      ctx.save();
      ctx.translate(-1.5, -3);
      const w = lerp(0.25, -1.1 + Math.sin(p.paddel * Math.PI) * 0.9, L) + p.flossen * 0.8 * versatz;
      ctx.rotate(w);
      ctx.fillStyle = farbe;
      ctx.beginPath();
      ctx.ellipse(0, 6, 2.2, 7, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    };
    flosse(-1, '#11151d');
    // Körper
    ctx.fillStyle = '#1d2330';
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 12, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.fillStyle = '#fbfbfb';
    ctx.beginPath();
    ctx.ellipse(2.4, 2, 5.4, 9.3, 0, 0, TAU);
    ctx.fill();
    // Auge mit weißem Ring
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3.2, -7.2, 1.9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(3.6, -7.2, 0.9, 0, TAU);
    ctx.fill();
    // Schnabel
    ctx.fillStyle = '#f4a024';
    ctx.beginPath();
    ctx.moveTo(6.6, -6.6);
    ctx.lineTo(11.5, -5.6);
    ctx.lineTo(6.6, -4.4);
    ctx.closePath();
    ctx.fill();
    flosse(1, '#2a3242');
    ctx.restore();
  }

  /* =====================================================================
   *  SCROLL-WIND
   * ===================================================================== */
  const SCROLL = { dy: 0, dx: 0, pos: new WeakMap() };

  // Scroll-Ereignisse aller scrollbaren Bereiche (Seite und innere Container) sammeln
  document.addEventListener('scroll', (e) => {
    if (!laeuft || !CONFIG.scrollWind.aktiv) return;
    const t = e.target === document ? (document.scrollingElement || document.documentElement) : e.target;
    if (!t || typeof t.scrollTop !== 'number') return;
    const neu = { x: t.scrollLeft, y: t.scrollTop };
    const alt = SCROLL.pos.get(t);
    SCROLL.pos.set(t, neu);
    if (!alt) return;
    SCROLL.dy += neu.y - alt.y;
    SCROLL.dx += neu.x - alt.x;
  }, { capture: true, passive: true });

  function scrollPositionenMerken() {
    const s = document.scrollingElement || document.documentElement;
    if (s) SCROLL.pos.set(s, { x: s.scrollLeft, y: s.scrollTop });
  }

  function scrollWindUpdate() {
    const dy = clamp(SCROLL.dy, -400, 400), dx = clamp(SCROLL.dx, -400, 400);
    SCROLL.dy = 0;
    SCROLL.dx = 0;
    if (!CONFIG.scrollWind.aktiv || (!dy && !dx)) return;
    const k = CONFIG.scrollWind.staerke;
    const staerke = Math.abs(dy) + Math.abs(dx);
    const ebenen = { hinten: 0.4, mitte: 0.7, vorne: 1 };
    for (const name of Object.keys(ebenen)) {
      const f0 = ebenen[name] * k;
      for (const f of FL[name]) {
        const zufall = rnd(0.6, 1.4);
        f.schubY = clamp(f.schubY + dy * 1.8 * f0 * zufall, -400, 400);
        f.schubX = clamp(f.schubX + (dx * 1.8 + rnd(-0.5, 0.5) * staerke) * f0 * zufall, -400, 400);
        f.vrot = clamp(f.vrot + rnd(-1, 1) * staerke * 0.004, -3, 3);
      }
    }
    // Schnee vom Boden aufwirbeln
    if (CONFIG.scrollWind.bodenAufwirbeln && CONFIG.boden.aktiv && B.n) {
      const s = Math.min(1, staerke / 120) * k;
      if (s > 0.15) {
        const anzahl = Math.round(s * 14);
        for (let i = 0; i < anzahl; i++) {
          const x = rnd(TANNEN.randL * 0.5, W - TANNEN.randR * 0.5);
          const j = clamp(Math.round(x / B.cw), 0, B.n - 1);
          if (B.h[j] < 2.5) continue;
          const e = Math.min(0.5, B.h[j] * 0.05);
          B.h[j] -= e;
          partikel({
            typ: 'staub', x, y: H - B.h[j] - 1,
            vx: dx * 0.6 + rnd(-50, 50), vy: -rnd(60, 170) * s + (dy > 0 ? dy * 0.2 : 0),
            r: rnd(0.8, 1.8), life: rnd(1, 2.2), masse: e / KERN_SUMME * 2.2,
          });
        }
      }
    }
  }

  /* =====================================================================
   *  SCHNEESTURM, SCHNEEFALL, VORSPULEN
   * ===================================================================== */
  const STURM = { bis: 0, anteil: 0, wind: 0 };
  const VORSPUL = { an: false };

  // Läuft schon ein Sturm, wird er beendet (klingt sanft aus), sonst gestartet
  function sturmUmschalten() {
    if (!CONFIG.sturm.aktiv || !laeuft) return;
    if (STURM.bis > simZeit) { STURM.bis = simZeit; return; }
    if (STURM.anteil < 0.05) STURM.wind = (Math.sign(WIND.aktuell) || 1) * CONFIG.sturm.wind;
    STURM.bis = simZeit + CONFIG.sturm.dauer;
    kommentar(['Huiii, ein Sturm!', 'Festhalten!', 'Brrr!']);
  }
  function schneefallUmschalten() {
    SCHNEEFALL.an = !SCHNEEFALL.an;
    gmSet('schneefall', SCHNEEFALL.an);
  }
  // Ein fertiger Schneemann sagt etwas
  function kommentar(texte) {
    const fertige = SM.filter((sm) => sm.fertig);
    if (fertige.length) blase(pick(texte), smKopfAnker(pick(fertige)), 2);
  }

  function wetterUpdate(dt) {
    STURM.anteil += ((simZeit < STURM.bis ? 1 : 0) - STURM.anteil) * (1 - Math.exp(-dt / 1.8));
    if (STURM.anteil < 0.002) STURM.anteil = 0;
    FL_ZIEL.sturm = Math.min(350, Math.round(W * H * CONFIG.sturm.dichte * STURM.anteil * (QUALI.stufe >= 2 ? 0.6 : 1)));
    SCHNEEFALL.anteil += ((SCHNEEFALL.an ? 1 : 0) - SCHNEEFALL.anteil) * (1 - Math.exp(-dt / 4));
  }
  function sturmDunstZeichnen() {
    if (STURM.anteil < 0.01) return;
    ctx.fillStyle = 'rgba(232,240,250,' + (0.1 * STURM.anteil).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }

  /* =====================================================================
   *  NACHT: STERNE, MOND, POLARLICHT, STERNSCHNUPPEN
   * ===================================================================== */
  const NACHT = {
    an: false, anteil: 0, sterne: [], verlauf: null, verlaufH: 0,
    mond: null, sternSpr: null, polarSpr: null,
    polar: null, polarZeit: -1, naechstesPolar: 0, schnuppen: [], naechsteSchnuppe: 0,
  };

  // Polarlicht: Auflösung des Zwischenspeichers und zwei Vorhänge (Höhe, Länge der Strahlen, Helligkeit)
  const POLAR_S = 4;
  const POLAR_LAGEN = [
    { y: 0.23, h: 170, a: 1, k: 0 },
    { y: 0.14, h: 120, a: 0.5, k: 3.7 },
  ];

  function nachtSprites() {
    // weicher Lichtpunkt für Sterne und den Kopf der Sternschnuppe
    const s = makeCanvas(32, 32), g = s.getContext('2d');
    const rg = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.18, 'rgba(235,242,255,0.85)');
    rg.addColorStop(0.45, 'rgba(180,205,255,0.22)');
    rg.addColorStop(1, 'rgba(180,205,255,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 32, 32);
    NACHT.sternSpr = s;

    // goldener Lichtpunkt für Sternschnuppen und ihre Funken
    const gs = makeCanvas(32, 32), gg = gs.getContext('2d');
    const gr = gg.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,253,235,1)');
    gr.addColorStop(0.2, 'rgba(255,224,120,0.9)');
    gr.addColorStop(0.5, 'rgba(255,184,60,0.28)');
    gr.addColorStop(1, 'rgba(255,170,40,0)');
    gg.fillStyle = gr;
    gg.fillRect(0, 0, 32, 32);
    NACHT.goldSpr = gs;

    // Polarlicht: ein Strahl. Unten eine helle, fast weißgrüne Kante, darüber kräftiges Grün,
    // nach oben über Türkis in Violett und Rosa auslaufend
    const p = makeCanvas(1, 256), pg = p.getContext('2d');
    const lg = pg.createLinearGradient(0, 0, 0, 256);
    lg.addColorStop(0, 'rgba(200,70,190,0)');
    lg.addColorStop(0.18, 'rgba(170,80,220,0.16)');
    lg.addColorStop(0.42, 'rgba(70,200,190,0.32)');
    lg.addColorStop(0.7, 'rgba(60,235,140,0.62)');
    lg.addColorStop(0.92, 'rgba(120,255,170,0.95)');
    lg.addColorStop(0.965, 'rgba(215,255,225,1)');
    lg.addColorStop(1, 'rgba(160,255,190,0)');
    pg.fillStyle = lg;
    pg.fillRect(0, 0, 1, 256);
    NACHT.polarSpr = p;

    // Mondsichel mit Lichthof, doppelt aufgelöst
    const m = makeCanvas(320, 320), mg = m.getContext('2d');
    mg.scale(2, 2);
    const hof = mg.createRadialGradient(80, 80, 16, 80, 80, 80);
    hof.addColorStop(0, 'rgba(255,248,220,0.32)');
    hof.addColorStop(1, 'rgba(255,248,220,0)');
    mg.fillStyle = hof;
    mg.fillRect(0, 0, 160, 160);
    const k = makeCanvas(320, 320), kg = k.getContext('2d');
    kg.scale(2, 2);
    kg.fillStyle = '#fff4d2';
    kg.beginPath();
    kg.arc(80, 80, 22, 0, TAU);
    kg.fill();
    kg.fillStyle = 'rgba(214,198,150,0.55)';
    for (const [x, y, r] of [[70, 74, 4], [74, 90, 3], [64, 86, 2.2], [78, 66, 2]]) {
      kg.beginPath();
      kg.arc(x, y, r, 0, TAU);
      kg.fill();
    }
    kg.globalCompositeOperation = 'destination-out';
    kg.beginPath();
    kg.arc(92, 72, 20, 0, TAU);
    kg.fill();
    mg.setTransform(1, 0, 0, 1, 0, 0);
    mg.drawImage(k, 0, 0);
    NACHT.mond = m;
  }

  function nachtInit() {
    NACHT.sterne.length = 0;
    NACHT.verlauf = null;
    if (!CONFIG.nacht.aktiv) return;
    if (!NACHT.sternSpr) nachtSprites();
    // Polarlicht wird in Viertelauflösung gezeichnet und weich hochskaliert, dazu ein noch kleinerer Schein
    NACHT.polarC = makeCanvas(Math.ceil(W / POLAR_S), Math.ceil(H * 0.5 / POLAR_S));
    NACHT.polarG = NACHT.polarC.getContext('2d');
    NACHT.scheinC = makeCanvas(Math.ceil(NACHT.polarC.width / 4), Math.ceil(NACHT.polarC.height / 4));
    NACHT.scheinG = NACHT.scheinC.getContext('2d');
    const hh = H * 0.45, n = Math.min(260, Math.round(W * hh * 0.00022));
    for (let i = 0; i < n; i++) {
      const y = Math.pow(Math.random(), 1.4) * hh;   // oben dichter
      NACHT.sterne.push({
        x: rnd(0, W), y, r: Math.random() < 0.12 ? rnd(1.6, 2.6) : rnd(0.5, 1.3),
        ph: rnd(0, TAU), f: rnd(0.8, 3), hell: 1 - (y / hh) * 0.7,
      });
    }
  }

  function nachtUmschalten() {
    NACHT.an = !NACHT.an;
    gmSet('nacht', NACHT.an);
    if (NACHT.an) {
      NACHT.naechstesPolar = rnd(6, 15);
      NACHT.naechsteSchnuppe = rnd(2, 5);
    }
  }

  function nachtUpdate(dt) {
    NACHT.anteil += ((NACHT.an ? 1 : 0) - NACHT.anteil) * (1 - Math.exp(-dt / 0.9));
    if (!NACHT.an && NACHT.anteil < 0.004) { NACHT.anteil = 0; NACHT.polar = null; NACHT.schnuppen.length = 0; return; }
    if (NACHT.polar && simZeit > NACHT.polar.start + NACHT.polar.dauer) NACHT.polar = null;
    if (!NACHT.polar && CONFIG.nacht.polarlicht && NACHT.an) {
      NACHT.naechstesPolar -= dt;
      if (NACHT.naechstesPolar <= 0) {
        NACHT.polar = { start: simZeit, dauer: rnd(30, 50), seed: rnd(0, 100) };
        NACHT.naechstesPolar = rnd(40, 90);
        if (Math.random() < 0.6) kommentar(['Oh, Polarlicht!', 'Schau mal, da oben!', 'Wie schön!']);
      }
    }
    for (let i = NACHT.schnuppen.length - 1; i >= 0; i--) {
      const s = NACHT.schnuppen[i];
      s.t += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      // goldene Funken rieseln aus dem Kopf und verglühen
      if (s.t < s.dauer) {
        s.fz += dt * 70;
        while (s.fz > 1) {
          s.fz -= 1;
          s.funken.push({ x: s.x + rnd(-2, 2), y: s.y + rnd(-2, 2), vx: s.vx * 0.06 + rnd(-14, 14), vy: s.vy * 0.06 + rnd(-8, 16), t: 0, life: rnd(0.4, 1), r: rnd(0.7, 1.7), ph: rnd(0, TAU) });
        }
      }
      for (let j = s.funken.length - 1; j >= 0; j--) {
        const f = s.funken[j];
        f.t += dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += 22 * dt;
        if (f.t > f.life) { s.funken[j] = s.funken[s.funken.length - 1]; s.funken.pop(); }
      }
      if (s.t > s.dauer && !s.funken.length) NACHT.schnuppen.splice(i, 1);
    }
    if (CONFIG.nacht.sternschnuppen && NACHT.an) {
      NACHT.naechsteSchnuppe -= dt;
      if (NACHT.naechsteSchnuppe <= 0) {
        const dir = Math.random() < 0.5 ? 1 : -1, v = rnd(480, 720), w = rnd(0.3, 0.6);
        NACHT.schnuppen.push({ x: rnd(W * 0.15, W * 0.85), y: rnd(H * 0.03, H * 0.22), vx: dir * v * Math.cos(w), vy: v * Math.sin(w), t: 0, dauer: rnd(0.8, 1.3), fz: 0, funken: [] });
        NACHT.naechsteSchnuppe = rnd(6, 16);
        if (Math.random() < 0.35) kommentar(['Eine Sternschnuppe!', 'Wünsch dir was!']);
      }
    }
  }

  // Vorhänge aus einzelnen Strahlen. Wo der Vorhang eine Falte wirft (steile Basislinie),
  // sieht man ihn von der Seite und er leuchtet heller. Strahlen flackern und wandern seitlich.
  function polarlichtMalen(pl) {
    const pc = NACHT.polarC, pg = NACHT.polarG, pw = pc.width, z = simZeit, S = POLAR_S;
    pg.clearRect(0, 0, pw, pc.height);
    for (const lage of POLAR_LAGEN) {
      const sd = pl.seed + lage.k;
      let vorher = null;
      for (let i = 0; i < pw; i++) {
        const x = i * S;
        const ex = 0.5 + 0.5 * Math.sin(x * 0.0028 + z * 0.04 + sd);
        const e3 = ex * ex * ex;
        if (e3 < 0.02) { vorher = null; continue; }
        const basis = H * lage.y + 32 * Math.sin(x * 0.0039 + z * 0.11 + sd) + 14 * Math.sin(x * 0.011 - z * 0.23 + sd * 1.7);
        const falte = vorher === null ? 1 : 1 + Math.min(1.6, Math.abs(basis - vorher) / S * 2.2);
        vorher = basis;
        const strahl = 0.45 + 0.3 * Math.sin(x * 0.09 + z * 0.9 + 2 * Math.sin(x * 0.021 + z * 0.3)) + 0.25 * Math.sin(x * 0.23 - z * 1.7);
        const al = e3 * strahl * falte * lage.a;
        if (al < 0.02) continue;
        const hoehe = lage.h * (0.75 + 0.25 * Math.sin(x * 0.031 + z * 0.5 + sd) + 0.12 * Math.sin(x * 0.13 + z * 1.3));
        pg.globalAlpha = Math.min(1, al);
        pg.drawImage(NACHT.polarSpr, i, (basis - hoehe) / S, 1, hoehe / S);
      }
    }
    pg.globalAlpha = 1;
    const sc = NACHT.scheinC;
    NACHT.scheinG.clearRect(0, 0, sc.width, sc.height);
    NACHT.scheinG.drawImage(pc, 0, 0, sc.width, sc.height);
  }

  // Wird nach der Szene gezeichnet: erst die Szene bläulich abdunkeln, dann den Himmel
  // mit 'destination-over' dahinter legen. Die Website selbst wird nicht eingefärbt.
  function nachtZeichnen() {
    const a = NACHT.anteil;
    if (a < 0.004 || !NACHT.sternSpr) return;
    const hh = H * 0.5;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = a * CONFIG.nacht.abdunkeln;
    ctx.fillStyle = '#14245a';
    ctx.fillRect(0, 0, W, H);

    // ab hier unter die Szene, deshalb von vorne nach hinten
    ctx.globalCompositeOperation = 'destination-over';
    ctx.lineCap = 'round';
    for (const s of NACHT.schnuppen) {
      const kopf = Math.sin(Math.PI * Math.min(1, s.t / s.dauer));
      if (kopf > 0.01) {
        // Kopf, heller Kern des Schweifs, breiter warmer Schein (vorne nach hinten)
        const lang = Math.min(0.22, s.t), lx = s.x - s.vx * lang, ly = s.y - s.vy * lang;
        ctx.globalAlpha = a * kopf;
        ctx.drawImage(NACHT.goldSpr, s.x - 12, s.y - 12, 24, 24);
        const kern = ctx.createLinearGradient(s.x, s.y, lx, ly);
        kern.addColorStop(0, 'rgba(255,250,220,1)');
        kern.addColorStop(0.3, 'rgba(255,214,102,0.7)');
        kern.addColorStop(1, 'rgba(255,170,50,0)');
        ctx.strokeStyle = kern;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(lx, ly);
        ctx.stroke();
        const schein = ctx.createLinearGradient(s.x, s.y, lx, ly);
        schein.addColorStop(0, 'rgba(255,214,110,0.45)');
        schein.addColorStop(1, 'rgba(255,160,40,0)');
        ctx.strokeStyle = schein;
        ctx.lineWidth = 7;
        ctx.stroke();
      }
      for (const f of s.funken) {
        const l = 1 - f.t / f.life, rr = f.r * (0.5 + 0.5 * l);
        ctx.globalAlpha = a * l * (0.6 + 0.4 * Math.sin(f.t * 25 + f.ph));
        ctx.drawImage(NACHT.goldSpr, f.x - rr * 3, f.y - rr * 3, rr * 6, rr * 6);
      }
    }

    ctx.globalAlpha = a * CONFIG.nacht.mond;
    ctx.drawImage(NACHT.mond, W * 0.17 - 80, H * 0.11 - 80, 160, 160);

    // warmgelb, damit man die Sterne von den weißen Flocken unterscheiden kann
    ctx.fillStyle = '#ffd979';
    for (const s of NACHT.sterne) {
      ctx.globalAlpha = a * s.hell * (0.6 + 0.4 * Math.sin(simZeit * s.f + s.ph));
      if (s.r < 1.4) ctx.fillRect(s.x, s.y, s.r, s.r);
      else ctx.drawImage(NACHT.goldSpr, s.x - s.r * 4, s.y - s.r * 4, s.r * 8, s.r * 8);
    }

    const pl = NACHT.polar;
    if (pl && NACHT.polarC) {
      const t = simZeit - pl.start, h = clamp(Math.min(t, pl.dauer - t) / 6, 0, 1);
      const huelle = h * h * (3 - 2 * h);
      if (huelle > 0) {
        // bewegt sich langsam: 30 Mal pro Sekunde neu malen reicht
        if (simZeit - NACHT.polarZeit > 0.03 || simZeit < NACHT.polarZeit) { NACHT.polarZeit = simZeit; polarlichtMalen(pl); }
        const pc = NACHT.polarC, bw = pc.width * POLAR_S, bh = pc.height * POLAR_S;
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = a * huelle * 0.8;
        ctx.drawImage(pc, 0, 0, bw, bh);
        // weicher Schein dahinter, etwas größer, damit der Himmel um das Licht mitleuchtet
        ctx.globalAlpha = a * huelle * 0.45;
        ctx.drawImage(NACHT.scheinC, -24, -12, bw + 48, bh + 24);
      }
    }

    if (!NACHT.verlauf || NACHT.verlaufH !== hh) {
      const g = ctx.createLinearGradient(0, 0, 0, hh);
      g.addColorStop(0, 'rgb(5,10,30)');
      g.addColorStop(0.5, 'rgba(10,22,58,0.7)');
      g.addColorStop(1, 'rgba(16,32,76,0)');
      NACHT.verlauf = g;
      NACHT.verlaufH = hh;
    }
    ctx.globalAlpha = a * CONFIG.nacht.himmel;
    ctx.fillStyle = NACHT.verlauf;
    ctx.fillRect(0, 0, W, hh);
    ctx.restore();
  }

  /* =====================================================================
   *  HAUPTSCHLEIFE
   * ===================================================================== */
  function update(dt) {
    wetterUpdate(dt);
    nachtUpdate(dt);
    windUpdate(dt);
    bodenUpdate(dt);
    eisUpdate(dt);
    schlittenUpdate(dt);
    geschenkeUpdate(dt);
    tannenUpdate(dt);
    smUpdate(dt);
    schlachtUpdate(dt);
    haseUpdate(dt);
    rotkehlchenUpdate(dt);
    schilderUpdate(dt);
    rodelUpdate(dt);
    pinguinUpdate(dt);
    baelleUpdate(dt);
    schieberUpdate(dt);
    scrollWindUpdate();
    flockenUpdate(dt);
    partikelUpdate(dt);
    blasenUpdate(dt);
  }

  function render(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    flockenZeichnen(FL.hinten);
    schlittenZeichnen();
    partikelZeichnen(true);
    eisRender();
    flockenZeichnen(FL.mitte);
    flockenZeichnen(FL.sturm);
    tannenRender();
    schilderRender();
    for (const g of GESCHENKE) geschenkZeichnen(g);
    for (const sm of SM) smZeichnen(sm);
    bodenRender(dt);
    spurenZeichnen();
    haseZeichnen();
    pinguinZeichnen();
    rodelZeichnen();
    for (const v of ROT.liste) vogelZeichnen(v);
    baelleZeichnen();
    partikelZeichnen(false);
    flockenZeichnen(FL.vorne);
    nachtZeichnen();
    sturmDunstZeichnen();
    blasenZeichnen();
    schieberZeichnen();
  }

  const QUALI = { stufe: 0, summe: 0, anzahl: 0, start: 0, fpsGrenze: 0, naechster: 0 };

  function frame(ts) {
    rafId = requestAnimationFrame(frame);
    if (letzteZeit === null) { letzteZeit = ts; QUALI.start = ts; QUALI.summe = 0; QUALI.anzahl = 0; QUALI.naechster = ts; return; }
    // Bildrate begrenzen: auf schnellen Monitoren wird nicht jedes Bild berechnet.
    // Der Takt läuft gleichmäßig weiter, so ergeben sich im Mittel genau maxFPS Bilder.
    const fps = QUALI.fpsGrenze || CONFIG.leistung.maxFPS;
    if (fps > 0) {
      const iv = 1000 / fps;
      if (ts < QUALI.naechster - iv * 0.25) return;
      QUALI.naechster = Math.max(QUALI.naechster + iv, ts - iv);
    }
    let dt = (ts - letzteZeit) / 1000;
    letzteZeit = ts;
    if (!(dt > 0)) return;
    qualitaetMessen(ts, dt);
    dt = Math.min(dt, 0.05);
    simZeit += dt;
    update(dt);
    render(dt);
  }

  // Ruckelt es über mehrere Sekunden, wird die Qualität stufenweise gesenkt:
  // 1. Auflösung auf 1x, 2. weniger Flocken, 3. Bildrate auf 30 fps
  function qualitaetMessen(ts, dt) {
    if (!CONFIG.leistung.autoQualitaet || QUALI.stufe >= 3) return;
    if (dt > 0.25) return;                         // Aussetzer (Tab im Hintergrund o. Ä.) ignorieren
    if (ts - QUALI.start < 3000) return;          // Einschwingzeit nach Start oder Einblenden
    QUALI.summe += dt;
    QUALI.anzahl++;
    if (QUALI.summe < 4) return;
    const mittel = QUALI.summe / QUALI.anzahl;
    const ziel = 1 / (QUALI.fpsGrenze || CONFIG.leistung.maxFPS || 60);
    QUALI.summe = 0;
    QUALI.anzahl = 0;
    if (mittel < ziel * 1.5) return;               // läuft flüssig
    QUALI.stufe++;
    if (QUALI.stufe === 1 && dpr > 1) aufloesungSetzen(1);
    else if (QUALI.stufe <= 2) { QUALI.stufe = 2; flockenAnpassen(); }
    else QUALI.fpsGrenze = 30;
    QUALI.start = ts;
  }

  function aufloesungSetzen(neu) {
    dpr = neu;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    bodenInit();
    if (CONFIG.eiszapfen.aktiv && E.cache) {
      E.cache = makeCanvas(W * dpr, E.cacheH * dpr);
      E.cctx = E.cache.getContext('2d');
      E.rand = makeCanvas(W * dpr, 24 * dpr);
      E.dirty = true;
      E.randDirty = true;
    }
    for (const t of TANNEN.liste) { t.cache = null; t.dirty = true; }
    for (const sc of SCHILDER) { sc.cache = null; sc.dirty = true; }
  }

  /* =====================================================================
   *  GRÖSSE, START, STOPP
   * ===================================================================== */
  function groesseAnpassen() {
    dpr = Math.min(QUALI.stufe >= 1 ? 1 : CONFIG.maxDPR, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    bodenInit();
    eisInit();
    tannenInit();
    schilderInit();
    nachtInit();
    flockenAnpassen();
    for (let i = SM.length - 1; i >= 0; i--) {
      if (SM[i].x > W - TANNEN.randR - 30 || SM[i].x < TANNEN.randL + 30) SM.splice(i, 1);
    }
  }
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (canvas) groesseAnpassen(); if (MENUE.host) menuePlatzieren(); }, 150);
  }

  function zustandZuruecksetzen() {
    simZeit = 0;
    B.h = new Float32Array(0);
    B.phasen = null;
    B.windWeg = 0;
    B.mittel = 0;
    SM.length = 0;
    GESCHENKE.length = 0;
    BAELLE.length = 0;
    P.length = 0;
    BL.length = 0;
    E.fallend.length = 0;
    E.tropfen.length = 0;
    FL.hinten.length = FL.mitte.length = FL.vorne.length = FL.sturm.length = 0;
    STURM.bis = STURM.anteil = 0;
    NACHT.polar = null;
    NACHT.schnuppen.length = 0;
    SL.aktiv = null;
    SL.naechster = CONFIG.schlitten.ersterNach;
    smNaechster = CONFIG.schneemann.ersterNach;
    SB.aktiv = false;
    SB.naechste = rnd(CONFIG.schneeball.intervall[0], CONFIG.schneeball.intervall[1]);
    WIND.boeen = [];
    HASE.liste.length = 0;
    HASE.spuren.length = 0;
    HASE.naechster = CONFIG.hase.ersterNach;
    ROT.liste.length = 0;
    ROT.naechster = CONFIG.rotkehlchen.ersterNach;
    RODEL.g = null;
    RODEL.naechster = CONFIG.rodeln.ersterNach;
    PING.p = null;
    PING.naechster = CONFIG.pinguin.ersterNach;
    SCHILDER.length = 0;
  }

  function starten() {
    if (laeuft) return;
    laeuft = true;
    sichtbar = !(CONFIG.esc.merken !== 'nie' && gmGet(escSchluessel(), false));
    videoPause = false;
    NACHT.an = CONFIG.nacht.aktiv && gmGet('nacht', false);
    NACHT.anteil = NACHT.an ? 1 : 0;
    NACHT.naechstesPolar = rnd(15, 40);
    NACHT.naechsteSchnuppe = rnd(4, 10);
    SCHNEEFALL.an = gmGet('schneefall', true);
    SCHNEEFALL.anteil = SCHNEEFALL.an ? 1 : 0;
    spritesErzeugen();
    canvas = document.createElement('canvas');
    canvas.id = 'tm-winterwunderland';
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, {
      position: 'fixed', top: '0', left: '0', pointerEvents: 'none',
      zIndex: String(CONFIG.zIndex), display: 'block', margin: '0', padding: '0', border: '0',
      opacity: '1', transition: 'opacity 0.5s ease',
    });
    document.documentElement.appendChild(canvas);
    ctx = canvas.getContext('2d');
    zustandZuruecksetzen();
    groesseAnpassen();
    window.addEventListener('resize', onResize);
    scrollPositionenMerken();
    rafId = null;
    menueBauen();
    sichtbarkeitAnwenden(true);
    videoTimer = setInterval(videoPruefen, 1000);
    // manche Single-Page-Apps entfernen fremde Elemente: Canvas bei Bedarf wieder einhängen
    // Außerdem Eingaben erneut anmelden (siehe eingabenAnmelden) und neue iframes einbinden.
    wachTimer = setInterval(() => {
      if (canvas && !canvas.isConnected && document.documentElement) document.documentElement.appendChild(canvas);
      if (MENUE.host && !MENUE.host.isConnected && document.documentElement) document.documentElement.appendChild(MENUE.host);
      if (MENUE.offen) menueAktualisieren();
      eingabenAnmelden();
      rahmenAnmelden();
    }, 2000);
  }

  function stoppen() {
    if (!laeuft) return;
    laeuft = false;
    cancelAnimationFrame(rafId);
    rafId = null;
    clearInterval(wachTimer);
    clearInterval(videoTimer);
    window.removeEventListener('resize', onResize);
    schieberAus(true);
    VORSPUL.an = false;
    menueEntfernen();
    if (canvas) canvas.remove();
    canvas = null;
    ctx = null;
  }

  function escSchluessel() {
    return CONFIG.esc.merken === 'global' ? 'versteckt:*' : 'versteckt:' + location.hostname;
  }

  // Zeigt das Overlay an oder blendet es aus, je nach ESC-Zustand und Videopause
  let ausblendTimer = null, videoTimer = null;
  function sichtbarkeitAnwenden(sofort) {
    if (!laeuft || !canvas) return;
    clearTimeout(ausblendTimer);
    if (MENUE.host) {
      MENUE.host.style.display = videoPause ? 'none' : 'block';   // bei ESC bleibt das Menü, damit man zurückfindet
      menueAktualisieren();
    }
    if (sichtbar && !videoPause) {
      canvas.style.display = 'block';
      requestAnimationFrame(() => { if (canvas) canvas.style.opacity = '1'; });
      if (rafId === null) {
        letzteZeit = null;
        rafId = requestAnimationFrame(frame);
      }
    } else {
      schieberAus(true);
      VORSPUL.an = false;
      canvas.style.opacity = '0';
      const aus = () => {
        cancelAnimationFrame(rafId);
        rafId = null;
        if (canvas) canvas.style.display = 'none';
      };
      if (sofort) aus(); else ausblendTimer = setTimeout(aus, 500);
    }
  }

  function anzeigen(an) {
    if (!laeuft) return;
    sichtbar = an;
    if (CONFIG.esc.merken !== 'nie') gmSet(escSchluessel(), !an);
    sichtbarkeitAnwenden();
    const zusatz = CONFIG.esc.merken === 'global' ? ' auf allen Seiten' : CONFIG.esc.merken === 'seite' ? ' auf ' + location.hostname : '';
    toast(an ? '❄ Winter-Overlay an' + zusatz + ' (ESC)' : '❄ Winter-Overlay aus' + zusatz + ' (ESC)');
  }

  // Videos im Hauptfenster und in eingebetteten Playern
  const VIDEO_RAHMEN = new Map();
  let videoRuheSeit = 0;
  function videoPruefen() {
    if (!laeuft || document.hidden) return;
    let aktiv = false;
    if (CONFIG.videoPause.aktiv) {
      aktiv = videoLaeuft();
      const jetzt = performance.now();
      for (const [id, st] of VIDEO_RAHMEN) {
        if (jetzt - st.zeit > 3000) VIDEO_RAHMEN.delete(id);
        else if (st.aktiv) aktiv = true;
      }
    }
    if (aktiv) {
      videoRuheSeit = 0;
      if (!videoPause) { videoPause = true; sichtbarkeitAnwenden(); }
    } else if (videoPause) {
      const jetzt = performance.now();
      if (!videoRuheSeit) videoRuheSeit = jetzt;
      if (jetzt - videoRuheSeit >= CONFIG.videoPause.nachlauf * 1000) {
        videoPause = false;
        videoRuheSeit = 0;
        sichtbarkeitAnwenden();
      }
    }
  }
  document.addEventListener('play', () => setTimeout(videoPruefen, 300), true);
  document.addEventListener('playing', () => setTimeout(videoPruefen, 100), true);
  document.addEventListener('fullscreenchange', videoPruefen);

  // ESC-Zustand zwischen Tabs abgleichen und nach Zurück/Vor im Browser neu lesen
  function escZustandLesen() {
    if (!laeuft || CONFIG.esc.merken === 'nie') return;
    const neu = !gmGet(escSchluessel(), false);
    if (neu !== sichtbar) { sichtbar = neu; sichtbarkeitAnwenden(); }
  }
  if (typeof GM_addValueChangeListener === 'function') {
    try { GM_addValueChangeListener(escSchluessel(), (n, alt, neu, fremd) => { if (fremd) escZustandLesen(); }); } catch (_) { /* ältere Tampermonkey-Version */ }
  }
  window.addEventListener('pageshow', (e) => { if (e.persisted) escZustandLesen(); });

  let toastEl = null, toastTimer = null;
  function toast(text) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      Object.assign(toastEl.style, {
        position: 'fixed', left: '50%', bottom: '24px', transform: 'translateX(-50%)',
        background: 'rgba(20,32,52,0.9)', color: '#fff', padding: '7px 14px', borderRadius: '8px',
        font: '600 13px system-ui, -apple-system, "Segoe UI", sans-serif', zIndex: String(CONFIG.zIndex + 1),
        pointerEvents: 'none', transition: 'opacity 0.3s', opacity: '0', boxShadow: '0 2px 10px rgba(0,0,0,0.3)',
      });
    }
    if (!toastEl.isConnected) document.documentElement.appendChild(toastEl);
    toastEl.textContent = text;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.style.opacity = '0'; }, 1300);
  }

  /* =====================================================================
   *  RADIALMENÜ
   * ===================================================================== */
  const MENUE = { host: null, knopf: null, label: null, punkte: [], offen: false, ueber: false, zuTimer: null, pos: null, zug: null };
  const MENUE_R = 82, MENUE_RAND = 80, MENUE_KNOPF = 40, MENUE_PUNKT = 32;

  // Icons als Daten, nicht als HTML-Text: Seiten mit Trusted Types verbieten innerHTML
  const IC = {
    auge: [['path', { d: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
    wolke: [['path', { d: 'M7 14a4 4 0 0 1-.6-7.95A5.5 5.5 0 0 1 17 7a3.5 3.5 0 0 1 .5 7z' }],
      ['path', { d: 'M8 18h.01M12 20h.01M16 18h.01M10 22.5h.01M14 22.5h.01', 'stroke-width': 2.6 }]],
    sturm: [['path', { d: 'M3 8h10a3 3 0 1 0-3-3' }], ['path', { d: 'M3 12h15a3 3 0 1 1-3 3' }], ['path', { d: 'M3 16h6' }],
      ['path', { d: 'M20 5h.01M21 20h.01', 'stroke-width': 2.6 }]],
    vorspulen: [['path', { d: 'M4 6l7 6-7 6zM13 6l7 6-7 6z', fill: 'currentColor' }]],
    schieber: [['path', { d: 'M4 4l8.5 8.5M2.5 5.5l3-3' }], ['path', { d: 'M9.5 15.5l6-6 4.5 4.5q0 6-6 6z' }]],
    mond: [['path', { d: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z' }], ['path', { d: 'M17 2.5v3M15.5 4h3' }]],
    sonne: [['circle', { cx: 12, cy: 12, r: 4 }],
      ['path', { d: 'M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8' }]],
    zurueck: [['path', { d: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3' }], ['path', { d: 'M4 3.5V8h4.5' }]],
  };
  IC.augeZu = [...IC.auge, ['path', { d: 'M4 20L20 4' }]];
  IC.wolkeZu = [...IC.wolke, ['path', { d: 'M3 21L21 3' }]];
  IC.flocke = (() => {
    let d = '';
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 - Math.PI / 2;
      const P = (r, w = 0) => (12 + Math.cos(a + w) * r).toFixed(1) + ' ' + (12 + Math.sin(a + w) * r).toFixed(1);
      d += 'M12 12L' + P(10) + 'M' + P(8.2, -0.45) + 'L' + P(6) + 'L' + P(8.2, 0.45);
    }
    return [['path', { d }]];
  })();

  function svgBauen(teile) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    const grund = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    for (const k in grund) s.setAttribute(k, grund[k]);
    for (const [tag, attr] of teile) {
      const el = document.createElementNS(NS, tag);
      for (const k in attr) el.setAttribute(k, attr[k]);
      s.appendChild(el);
    }
    return s;
  }

  const MENUE_EINTRAEGE = [
    { icon: () => (sichtbar ? IC.auge : IC.augeZu), text: () => (sichtbar ? 'Overlay ausblenden' : 'Overlay einblenden'),
      an: () => !sichtbar, klick: () => anzeigen(!sichtbar) },
    { icon: () => (SCHNEEFALL.an ? IC.wolke : IC.wolkeZu), text: () => (SCHNEEFALL.an ? 'Schneefall stoppen' : 'Schneefall starten'),
      an: () => !SCHNEEFALL.an, klick: schneefallUmschalten },
    { wenn: () => CONFIG.sturm.aktiv, icon: () => IC.sturm, text: () => (STURM.bis > simZeit ? 'Schneesturm beenden' : 'Schneesturm'), an: () => STURM.bis > simZeit, klick: sturmUmschalten },
    { wenn: () => CONFIG.boden.aktiv, icon: () => IC.vorspulen, text: () => 'Gedrückt halten: Schnee wächst schneller', halten: true },
    { wenn: () => CONFIG.schieber.aktiv, icon: () => IC.schieber, text: () => (SCH.dauerhaft ? 'Schneeschieber aus' : 'Schneeschieber an'),
      an: () => SCH.dauerhaft, klick: () => { SCH.dauerhaft = !SCH.dauerhaft; if (SCH.dauerhaft) schieberAn(); else schieberAus(true); } },
    { wenn: () => CONFIG.nacht.aktiv, icon: () => (NACHT.an ? IC.sonne : IC.mond), text: () => (NACHT.an ? 'Tag' : 'Nacht'),
      an: () => NACHT.an, klick: nachtUmschalten },
    { icon: () => IC.zurueck, text: () => 'Szene zurücksetzen', klick: szeneZuruecksetzen },
  ];

  const MENUE_CSS = `
    :host { all: initial; }
    .knopf, .punkt {
      position: absolute; display: flex; align-items: center; justify-content: center; box-sizing: border-box;
      margin: 0; padding: 0; border-radius: 50%; border: 1px solid rgba(255,255,255,0.4);
      background: rgba(16,30,54,0.72); color: #eaf4ff; cursor: pointer; outline: none;
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); box-shadow: 0 2px 10px rgba(0,0,0,0.28);
      -webkit-tap-highlight-color: transparent; user-select: none; touch-action: none;
    }
    .knopf { left: 0; top: 0; width: ${MENUE_KNOPF}px; height: ${MENUE_KNOPF}px; z-index: 2; cursor: grab;
      opacity: var(--ruhe); transition: opacity .3s, transform .3s, background .2s; }
    .knopf svg { width: 24px; height: 24px; transition: transform .7s cubic-bezier(.3,1.3,.5,1); }
    :host(.offen) .knopf { opacity: 1; }
    :host(.offen) .knopf svg { transform: rotate(60deg); }
    :host(.ziehen) .knopf { opacity: 1; cursor: grabbing; transform: scale(1.1); }
    .punkt { left: ${(MENUE_KNOPF - MENUE_PUNKT) / 2}px; top: ${(MENUE_KNOPF - MENUE_PUNKT) / 2}px;
      width: ${MENUE_PUNKT}px; height: ${MENUE_PUNKT}px; z-index: 1; opacity: 0; pointer-events: none;
      transform: scale(.3); transition: transform .28s cubic-bezier(.3,1.5,.5,1), opacity .18s, background .2s; }
    .punkt svg { width: 18px; height: 18px; }
    :host(.offen) .punkt { opacity: 1; pointer-events: auto; transform: translate(var(--x), var(--y));
      transition-delay: calc(var(--i) * 25ms); }
    :host(.offen) .punkt:hover { transform: translate(var(--x), var(--y)) scale(1.15); transition-delay: 0s; background: rgba(38,66,108,0.92); }
    .punkt.an { background: rgba(66,134,212,0.9); border-color: rgba(205,232,255,0.85); }
    :host(.offen) .punkt.an:hover { background: rgba(84,152,228,0.95); }
    .punkt.halten { animation: puls .45s infinite alternate; }
    @keyframes puls { from { box-shadow: 0 0 0 0 rgba(130,195,255,0.5); } to { box-shadow: 0 0 0 7px rgba(130,195,255,0); } }
    .feld { position: absolute; left: ${MENUE_KNOPF / 2}px; top: ${MENUE_KNOPF / 2}px; width: 0; height: 0;
      border-radius: 50%; pointer-events: none; }
    :host(.offen) .feld { left: ${MENUE_KNOPF / 2 - MENUE_R - 40}px; top: ${MENUE_KNOPF / 2 - MENUE_R - 40}px;
      width: ${2 * MENUE_R + 80}px; height: ${2 * MENUE_R + 80}px; pointer-events: auto; }
    .label { position: absolute; left: ${MENUE_KNOPF / 2}px; top: ${MENUE_KNOPF / 2}px; z-index: 3; white-space: nowrap;
      transform: translate(-50%, -50%) translate(var(--x), var(--y)); padding: 4px 9px; border-radius: 7px;
      background: rgba(16,30,54,0.88); color: #fff; font: 600 12px system-ui, -apple-system, "Segoe UI", sans-serif;
      opacity: 0; pointer-events: none; transition: opacity .15s; box-shadow: 0 2px 8px rgba(0,0,0,0.25); }
    .label.zeigen { opacity: 1; }
  `;

  function menueBauen() {
    if (!CONFIG.menue.aktiv || MENUE.host) return;
    const host = document.createElement('div');
    host.id = 'tm-winterwunderland-menue';
    host.style.cssText = 'all: initial; position: fixed; display: block; width: ' + MENUE_KNOPF + 'px; height: ' + MENUE_KNOPF + 'px; z-index: ' + (CONFIG.zIndex + 1) + ';';
    host.style.setProperty('--ruhe', String(CONFIG.menue.ruhe));
    const wurzel = host.attachShadow({ mode: 'open' });
    // Stylesheet über die CSSOM-Schnittstelle: ein <style>-Element würde auf Seiten mit strenger CSP blockiert
    const blatt = new CSSStyleSheet();
    blatt.replaceSync(MENUE_CSS);
    wurzel.adoptedStyleSheets = [blatt];

    const feld = document.createElement('div');
    feld.className = 'feld';
    const label = document.createElement('div');
    label.className = 'label';
    const knopf = document.createElement('button');
    knopf.className = 'knopf';
    knopf.setAttribute('aria-label', 'Winter-Menü');
    knopf.appendChild(svgBauen(IC.flocke));
    wurzel.append(feld, label, knopf);

    MENUE.punkte = [];
    for (const e of MENUE_EINTRAEGE) {
      if (e.wenn && !e.wenn()) continue;
      const el = document.createElement('button');
      el.className = 'punkt';
      el.style.setProperty('--i', String(MENUE.punkte.length));
      const pk = { e, el, icon: null };
      el.addEventListener('mouseenter', () => { menueAktualisieren(); label.textContent = e.text(); label.classList.add('zeigen'); });
      el.addEventListener('mouseleave', () => label.classList.remove('zeigen'));
      if (e.halten) {
        const los = () => { VORSPUL.an = false; el.classList.remove('halten'); };
        el.addEventListener('pointerdown', (ev) => {
          if (ev.button !== 0) return;
          VORSPUL.an = laeuft && sichtbar;
          el.classList.toggle('halten', VORSPUL.an);
          try { el.setPointerCapture(ev.pointerId); } catch (_) { /* egal */ }
        });
        el.addEventListener('pointerup', los);
        el.addEventListener('pointercancel', los);
        el.addEventListener('lostpointercapture', los);
      } else {
        el.addEventListener('click', () => {
          e.klick();
          menueAktualisieren();
          label.textContent = e.text();
        });
      }
      wurzel.appendChild(el);
      MENUE.punkte.push(pk);
    }

    // Öffnen beim Darüberfahren, mit kurzer Verzögerung schließen
    host.addEventListener('mouseenter', () => {
      MENUE.ueber = true;
      clearTimeout(MENUE.zuTimer);
      if (!MENUE.zug || !MENUE.zug.ziehen) menueOeffnen(true);
    });
    host.addEventListener('mouseleave', () => {
      MENUE.ueber = false;
      label.classList.remove('zeigen');
      clearTimeout(MENUE.zuTimer);
      MENUE.zuTimer = setTimeout(() => menueOeffnen(false), 350);
    });
    // Klicks im Menü nicht an die Website weitergeben
    for (const typ of ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu']) {
      host.addEventListener(typ, (ev) => ev.stopPropagation());
    }

    // Verschieben mit gedrückter Maustaste, ein kurzer Klick schaltet das Menü (z. B. für Touch)
    knopf.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      const r = host.getBoundingClientRect();
      MENUE.zug = { x: ev.clientX, y: ev.clientY, cx: r.left + MENUE_KNOPF / 2, cy: r.top + MENUE_KNOPF / 2, ziehen: false };
      try { knopf.setPointerCapture(ev.pointerId); } catch (_) { /* egal */ }
    });
    knopf.addEventListener('pointermove', (ev) => {
      const z = MENUE.zug;
      if (!z) return;
      const dx = ev.clientX - z.x, dy = ev.clientY - z.y;
      if (!z.ziehen && Math.hypot(dx, dy) < 5) return;
      if (!z.ziehen) { z.ziehen = true; host.classList.add('ziehen'); menueOeffnen(false); }
      MENUE.pos = { r: window.innerWidth - (z.cx + dx), o: z.cy + dy };
      menuePlatzieren();
    });
    const zugEnde = () => {
      const z = MENUE.zug;
      if (!z) return;
      MENUE.zug = null;
      host.classList.remove('ziehen');
      if (z.ziehen) {
        gmSet('menuePos', MENUE.pos);
        if (MENUE.ueber) menueOeffnen(true);
      } else menueOeffnen(!MENUE.offen);
    };
    knopf.addEventListener('pointerup', zugEnde);
    knopf.addEventListener('pointercancel', zugEnde);

    MENUE.host = host;
    MENUE.knopf = knopf;
    MENUE.label = label;
    const gespeichert = gmGet('menuePos', null);
    MENUE.pos = gespeichert && typeof gespeichert.r === 'number' ? gespeichert : { r: MENUE_RAND, o: MENUE_RAND };
    document.documentElement.appendChild(host);
    menuePlatzieren();
    menueAktualisieren();
  }

  function menueEntfernen() {
    if (!MENUE.host) return;
    MENUE.host.remove();
    MENUE.host = null;
    MENUE.punkte = [];
    MENUE.offen = MENUE.ueber = false;
    MENUE.zug = null;
  }

  // Knopf an seinen Platz, Fächer zeigt immer zur Bildmitte, damit nichts aus dem Bild ragt
  function menuePlatzieren() {
    const bw = window.innerWidth, bh = window.innerHeight;
    const cx = clamp(bw - MENUE.pos.r, MENUE_RAND, Math.max(MENUE_RAND, bw - MENUE_RAND));
    const cy = clamp(MENUE.pos.o, MENUE_RAND, Math.max(MENUE_RAND, bh - MENUE_RAND));
    MENUE.host.style.left = (cx - MENUE_KNOPF / 2) + 'px';
    MENUE.host.style.top = (cy - MENUE_KNOPF / 2) + 'px';
    const a0 = Math.atan2(bh / 2 - cy, bw / 2 - cx);
    const n = MENUE.punkte.length, spanne = (150 * Math.PI) / 180;
    MENUE.punkte.forEach((pk, i) => {
      const a = a0 - spanne / 2 + (n > 1 ? (spanne * i) / (n - 1) : spanne / 2);
      pk.el.style.setProperty('--x', (Math.cos(a) * MENUE_R).toFixed(1) + 'px');
      pk.el.style.setProperty('--y', (Math.sin(a) * MENUE_R).toFixed(1) + 'px');
    });
    // Beschriftung zwischen Fächer und Bildmitte
    MENUE.label.style.setProperty('--x', (Math.cos(a0) * (MENUE_R + 58)).toFixed(1) + 'px');
    MENUE.label.style.setProperty('--y', (Math.sin(a0) * (MENUE_R + 46)).toFixed(1) + 'px');
  }

  function menueOeffnen(auf) {
    if (!MENUE.host) return;
    MENUE.offen = auf;
    MENUE.host.classList.toggle('offen', auf);
    if (auf) menueAktualisieren();
  }

  // Icons und Hervorhebung an den aktuellen Zustand anpassen
  function menueAktualisieren() {
    for (const pk of MENUE.punkte) {
      const icon = pk.e.icon();
      if (icon !== pk.icon) { pk.icon = icon; pk.el.replaceChildren(svgBauen(icon)); }
      pk.el.classList.toggle('an', !!(pk.e.an && pk.e.an()));
      pk.el.setAttribute('aria-label', pk.e.text());
    }
  }

  function szeneZuruecksetzen() {
    if (!laeuft) return;
    zustandZuruecksetzen();
    groesseAnpassen();
  }

  /* =====================================================================
   *  EINGABEN
   * ===================================================================== */
  let letztesEsc = 0, letzterEscAufruf = 0, strgTimer = null;

  function escGedrueckt() {
    if (!CONFIG.esc.aktiv || !laeuft) return;
    // Dasselbe ESC kann doppelt ankommen (direkt aus einem iframe und weitergeleitet)
    const jetztAufruf = performance.now();
    if (jetztAufruf - letzterEscAufruf < 60) return;
    letzterEscAufruf = jetztAufruf;
    if (CONFIG.esc.modus === 'doppelt') {
      const jetzt = performance.now();
      if (jetzt - letztesEsc > 450) { letztesEsc = jetzt; return; }
      letztesEsc = 0;
    }
    anzeigen(!sichtbar);
  }

  // STRG allein aktiviert den Schieber erst nach einer kurzen Pause. So lösen
  // Tastenkürzel (STRG+C) und AltGr (@, €) den Schieber nicht versehentlich aus.
  function strgGedrueckt(altgr) {
    clearTimeout(strgTimer);
    if (altgr) return;
    strgTimer = setTimeout(schieberAn, 140);
  }
  function andereTaste() {
    clearTimeout(strgTimer);
    if (SCH.aktiv) schieberAus();
  }
  function strgLos() {
    clearTimeout(strgTimer);
    schieberAus();
  }

  // Die Listener werden schon beim Seitenstart registriert und laufen damit vor
  // den Listenern der Website. So kann die Seite ESC und STRG nicht abfangen.
  function beiTasteRunter(e) {
    if (e.repeat) return;
    if (istEsc(e)) {
      if (!escBlockiert(echtesZiel(e))) escGedrueckt();
    } else if (istStrg(e)) {
      strgGedrueckt(e.getModifierState && e.getModifierState('AltGraph'));
    } else {
      andereTaste();
    }
  }
  function beiTasteHoch(e) { if (istStrg(e)) strgLos(); }
  function beiFensterBlur() {
    strgLos();
    setTimeout(rahmenAnmelden, 0);   // Fokus ist evtl. in ein iframe ohne Userscript gewandert
  }
  function beiSichtbarkeit() { if (document.hidden) strgLos(); }
  function beiMaus(e) {
    MAUS.x = e.clientX;
    MAUS.y = e.clientY;
    MAUS.bekannt = true;
    if ((e.ctrlKey && !(e.getModifierState && e.getModifierState('AltGraph'))) || SCH.dauerhaft) schieberAn();
    else if (SCH.aktiv) schieberAus();
  }
  function beiMausWeg() { MAUS.bekannt = false; strgLos(); schieberAus(true); }

  // Meldet alle Eingabe-Listener an. Mehrfaches Anmelden derselben Funktion ist wirkungslos,
  // deshalb darf das regelmäßig passieren: document.open() (manche Seiten beim Navigieren)
  // entfernt sonst alle Listener am Fenster und ESC/STRG wären bis zum Neuladen tot.
  function eingabenAnmelden() {
    window.addEventListener('keydown', beiTasteRunter, true);
    window.addEventListener('keyup', beiTasteHoch, true);
    window.addEventListener('blur', beiFensterBlur);
    window.addEventListener('mousemove', beiMaus, { capture: true, passive: true });
    window.addEventListener('message', beiNachricht);
    document.addEventListener('visibilitychange', beiSichtbarkeit);
    document.addEventListener('mouseleave', beiMausWeg);
  }

  // iframes mit gleichem Ursprung (about:blank, srcdoc, Editoren) bekommen kein Userscript.
  // Dort direkt mithören, sonst gehen ESC/STRG verloren, sobald der Fokus darin liegt.
  function rahmenAnmelden() {
    for (const f of document.querySelectorAll('iframe, frame')) {
      try {
        const w = f.contentWindow;
        if (!w || !w.document) continue;   // fremder Ursprung wirft hier
        w.addEventListener('keydown', beiTasteRunter, true);
        w.addEventListener('keyup', beiTasteHoch, true);
      } catch (_) { /* fremder Ursprung: dort leitet das Userscript selbst weiter */ }
    }
  }

  // Weitergeleitete Eingaben aus eingebetteten Frames
  function beiNachricht(ev) {
    const d = ev.data;
    if (!d || d[NACHRICHT] !== 1 || ev.source === window) return;
    if (typeof d.x === 'number' && d.x >= 0) {
      const v = rahmenVersatz(ev.source);
      if (v) { MAUS.x = d.x + v.x; MAUS.y = d.y + v.y; MAUS.bekannt = true; }
    }
    switch (d.typ) {
      case 'esc': if (!d.blockiert) escGedrueckt(); break;
      case 'strgAn': strgGedrueckt(d.altgr); break;
      case 'strgAus': strgLos(); break;
      case 'taste': andereTaste(); break;
      case 'video': if (d.id) { VIDEO_RAHMEN.set(d.id, { aktiv: !!d.aktiv, zeit: performance.now() }); videoPruefen(); } break;
      case 'maus': if (d.strg || SCH.dauerhaft) schieberAn(); else if (SCH.aktiv) schieberAus(); break;
    }
  }
  eingabenAnmelden();

  /* =====================================================================
   *  MENÜ UND START
   * ===================================================================== */
  gmMenu('❄ Winter-Overlay ein/aus (alle Seiten)', () => {
    const neu = !gmGet('schneeAktiv', true);
    gmSet('schneeAktiv', neu);
    if (neu) starten(); else stoppen();
  });
  gmMenu('↺ Szene zurücksetzen', szeneZuruecksetzen);

  function wennBereit(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true });
    else fn();
  }
  if (gmGet('schneeAktiv', true)) wennBereit(starten);
})();
