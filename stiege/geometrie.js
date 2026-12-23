/* Stiege aufmessen: Rechenkern ohne Bildschirmzugriff, läuft im Browser und in Node.
   Alle Längen in Millimeter. Polygone laufen gegen den Uhrzeigersinn (y nach oben),
   Ecke 0 ist immer "vorne links", Ecke 1 "vorne rechts", Kante 0 ist die Vorderkante. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StiegeGeo = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var TOLERANZ_DREIECK = 3;   // mm, um die ein Dreieck "nicht aufgehen" darf, bevor es als Messfehler gilt

  function P(x, y) { return { x: x, y: y }; }
  function sub(a, b) { return P(a.x - b.x, a.y - b.y); }
  function add(a, b) { return P(a.x + b.x, a.y + b.y); }
  function mul(a, k) { return P(a.x * k, a.y * k); }
  function len(a) { return Math.hypot(a.x, a.y); }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function cross(a, b) { return a.x * b.y - a.y * b.x; }
  function dot(a, b) { return a.x * b.x + a.y * b.y; }
  function einheit(a) { var l = len(a) || 1; return P(a.x / l, a.y / l); }
  function linksNormal(u) { return P(-u.y, u.x); }
  function zahl(w) { return (typeof w === 'number' && isFinite(w)) ? w : 0; }

  /* Dreht und verschiebt ein Polygon so, dass Ecke 0 im Ursprung liegt und die Vorderkante auf der x-Achse. */
  function lokal(pts) {
    var o = pts[0], u = einheit(sub(pts[1], pts[0])), n = linksNormal(u);
    return pts.map(function (p) { var d = sub(p, o); return P(dot(d, u), dot(d, n)); });
  }

  function flaeche(pts) {
    var a = 0;
    for (var i = 0; i < pts.length; i++) a += cross(pts[i], pts[(i + 1) % pts.length]);
    return a / 2;
  }

  function spiegeln(pts) { return pts.map(function (p) { return P(-p.x, p.y); }); }

  /* Innenwinkel in Grad an jeder Ecke eines Polygons gegen den Uhrzeigersinn. */
  function winkel(pts) {
    var n = pts.length, out = [];
    for (var i = 0; i < n; i++) {
      var v1 = sub(pts[(i + 1) % n], pts[i]), v2 = sub(pts[(i - 1 + n) % n], pts[i]);
      var a = Math.atan2(cross(v1, v2), dot(v1, v2));
      if (a < 0) a += 2 * Math.PI;
      out.push(a * 180 / Math.PI);
    }
    return out;
  }

  function konvex(pts) {
    var n = pts.length;
    for (var i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n], c = pts[(i + 2) % n];
      if (cross(sub(b, a), sub(c, b)) < -1e-6) return false;
    }
    return true;
  }

  /* Punkt aus zwei Abständen: dA zu A, dB zu B. seite +1 = links von A nach B, -1 = rechts. */
  function dreieck(A, B, dA, dB, seite) {
    var d = dist(A, B);
    if (!(d > 0)) return null;
    var a = (dA * dA - dB * dB + d * d) / (2 * d);
    var h2 = dA * dA - a * a;
    if (h2 < 0) {
      var ueber = Math.max(d - (dA + dB), Math.abs(dA - dB) - d);
      if (ueber > TOLERANZ_DREIECK) return null;
      h2 = 0;
    }
    var u = einheit(sub(B, A)), n = linksNormal(u), h = Math.sqrt(h2);
    return P(A.x + a * u.x + seite * h * n.x, A.y + a * u.y + seite * h * n.y);
  }

  /* Formen der Stufen. kanten[i] ist die Art der Kante von Ecke i zu Ecke i+1.
     masse: a und b sind die Ecken, zwischen denen gemessen wird.
     aufbau: Reihenfolge, in der die Ecken aus je zwei Maßen konstruiert werden. */
  var ECK_RECHTS_PLAN = [P(0, 1070), P(630, 0), P(1000, 0), P(1000, 260), P(0, 1220)];
  var ECK_RECHTS_VORLAGE = lokal(ECK_RECHTS_PLAN);
  var ECK_LINKS_VORLAGE = (function () {
    var m = spiegeln(ECK_RECHTS_VORLAGE);              // VL, VR, E, HR, HL der rechten Form, gespiegelt
    return lokal([m[1], m[0], m[4], m[3], m[2]]);      // neu: VL, VR, HR, HL, E
  })();

  var FORMEN = {
    viereck: {
      titel: 'Stufe mit 4 Ecken',
      kurz: '4 Ecken',
      ecken: ['VL', 'VR', 'HR', 'HL'],
      kanten: ['vorne', 'rechts', 'hinten', 'links'],
      masse: [
        { key: 'v', a: 0, b: 1, name: 'Vorderkante', text: 'von VL nach VR, an der vorderen Kante der alten Stufe', pflicht: true },
        { key: 'h', a: 3, b: 2, name: 'Hinterkante', text: 'von HL nach HR, wo die Trittfläche an die nächste Setzstufe stößt', pflicht: true },
        { key: 'l', a: 0, b: 3, name: 'Linke Seite', text: 'von VL nach HL, an der linken Wand entlang', pflicht: true },
        { key: 'r', a: 1, b: 2, name: 'Rechte Seite', text: 'von VR nach HR, an der rechten Wand entlang', pflicht: true },
        { key: 'd1', a: 0, b: 2, name: 'Diagonale 1', text: 'von VL nach HR, quer über die Stufe', pflicht: true, t: 0.36 },
        { key: 'd2', a: 1, b: 3, name: 'Diagonale 2 (Kontrolle)', text: 'von VR nach HL, quer über die Stufe', pflicht: false, t: 0.36 }
      ],
      aufbau: [
        { p: 2, a: 0, b: 1, da: 'd1', db: 'r' },
        { p: 3, a: 0, b: 2, da: 'l', db: 'h' }
      ],
      vorlage: [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)]
    },
    eck_rechts: {
      titel: 'Eckstufe mit 5 Ecken, Wandecke rechts',
      kurz: 'Eckstufe rechts',
      ecken: ['VL', 'VR', 'E', 'HR', 'HL'],
      kanten: ['vorne', 'rechts', 'rechts', 'hinten', 'links'],
      masse: [
        { key: 'v', a: 0, b: 1, name: 'Vorderkante', text: 'von VL nach VR, an der vorderen Kante der alten Stufe', pflicht: true },
        { key: 'h', a: 4, b: 3, name: 'Hinterkante', text: 'von HL nach HR, wo die Trittfläche an die nächste Setzstufe stößt', pflicht: true },
        { key: 'l', a: 0, b: 4, name: 'Linke Seite', text: 'von VL nach HL, am Wandkopf entlang', pflicht: true },
        { key: 'r1', a: 1, b: 2, name: 'Rechte Wand, Teil 1', text: 'von VR bis in die Wandecke E', pflicht: true },
        { key: 'r2', a: 2, b: 3, name: 'Rechte Wand, Teil 2', text: 'von der Wandecke E bis HR', pflicht: true },
        { key: 'd1', a: 0, b: 2, name: 'Diagonale 1', text: 'von VL in die Wandecke E', pflicht: true, t: 0.72 },
        { key: 'd2', a: 0, b: 3, name: 'Diagonale 2', text: 'von VL nach HR', pflicht: true, t: 0.5 },
        { key: 'd3', a: 1, b: 4, name: 'Diagonale 3 (Kontrolle)', text: 'von VR nach HL', pflicht: false, t: 0.28 }
      ],
      aufbau: [
        { p: 2, a: 0, b: 1, da: 'd1', db: 'r1' },
        { p: 3, a: 0, b: 2, da: 'd2', db: 'r2' },
        { p: 4, a: 0, b: 3, da: 'l', db: 'h' }
      ],
      vorlage: ECK_RECHTS_VORLAGE
    },
    eck_links: {
      titel: 'Eckstufe mit 5 Ecken, Wandecke links',
      kurz: 'Eckstufe links',
      ecken: ['VL', 'VR', 'HR', 'HL', 'E'],
      kanten: ['vorne', 'rechts', 'hinten', 'links', 'links'],
      masse: [
        { key: 'v', a: 0, b: 1, name: 'Vorderkante', text: 'von VL nach VR, an der vorderen Kante der alten Stufe', pflicht: true },
        { key: 'h', a: 3, b: 2, name: 'Hinterkante', text: 'von HL nach HR, wo die Trittfläche an die nächste Setzstufe stößt', pflicht: true },
        { key: 'r', a: 1, b: 2, name: 'Rechte Seite', text: 'von VR nach HR, am Wandkopf entlang', pflicht: true },
        { key: 'l1', a: 0, b: 4, name: 'Linke Wand, Teil 1', text: 'von VL bis in die Wandecke E', pflicht: true },
        { key: 'l2', a: 4, b: 3, name: 'Linke Wand, Teil 2', text: 'von der Wandecke E bis HL', pflicht: true },
        { key: 'd1', a: 1, b: 4, name: 'Diagonale 1', text: 'von VR in die Wandecke E', pflicht: true, t: 0.72 },
        { key: 'd2', a: 1, b: 3, name: 'Diagonale 2', text: 'von VR nach HL', pflicht: true, t: 0.5 },
        { key: 'd3', a: 0, b: 2, name: 'Diagonale 3 (Kontrolle)', text: 'von VL nach HR', pflicht: false, t: 0.28 }
      ],
      aufbau: [
        { p: 4, a: 0, b: 1, da: 'l1', db: 'd1' },
        { p: 3, a: 4, b: 1, da: 'l2', db: 'd2' },
        { p: 2, a: 3, b: 1, da: 'h', db: 'r' }
      ],
      vorlage: ECK_LINKS_VORLAGE
    }
  };

  // Auf welcher Seite der Bezugslinie jede konstruierte Ecke liegt, ergibt sich aus der Vorlage.
  Object.keys(FORMEN).forEach(function (id) {
    var f = FORMEN[id];
    f.aufbau.forEach(function (s) {
      var v = f.vorlage;
      s.seite = cross(sub(v[s.b], v[s.a]), sub(v[s.p], v[s.a])) >= 0 ? 1 : -1;
    });
  });

  function massZwischen(f, a, b) {
    for (var i = 0; i < f.masse.length; i++) {
      var m = f.masse[i];
      if ((m.a === a && m.b === b) || (m.a === b && m.b === a)) return m.key;
    }
    return null;
  }

  /* Maße, die sich aus einem bekannten Polygon ergeben (für Vorgabewerte und Tests). */
  function masseAus(formId, pts) {
    var out = {};
    FORMEN[formId].masse.forEach(function (m) { out[m.key] = dist(pts[m.a], pts[m.b]); });
    return out;
  }

  function gauss(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var piv = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (Math.abs(M[piv][c]) < 1e-12) return null;
      var tmp = M[c]; M[c] = M[piv]; M[piv] = tmp;
      for (var r2 = c + 1; r2 < n; r2++) {
        var k = M[r2][c] / M[c][c];
        for (var j = c; j <= n; j++) M[r2][j] -= k * M[c][j];
      }
    }
    var x = new Array(n);
    for (var i = n - 1; i >= 0; i--) {
      var s = M[i][n];
      for (var j2 = i + 1; j2 < n; j2++) s -= M[i][j2] * x[j2];
      x[i] = s / M[i][i];
    }
    return x;
  }

  /* Ausgleich nach kleinsten Quadraten: verteilt Messfehler, wenn mehr Maße als nötig vorliegen.
     Ecke 0 bleibt im Ursprung, Ecke 1 auf der x-Achse. */
  function ausgleich(start, mess) {
    var n = start.length, pts = start.map(function (p) { return P(p.x, p.y); });
    var idx = [[1, 'x']];
    for (var i = 2; i < n; i++) { idx.push([i, 'x']); idx.push([i, 'y']); }
    var m = idx.length;
    for (var it = 0; it < 40; it++) {
      var JTJ = [], JTr = [];
      for (var a0 = 0; a0 < m; a0++) { JTJ.push(new Array(m).fill(0)); JTr.push(0); }
      for (var q = 0; q < mess.length; q++) {
        var ms = mess[q], a = pts[ms.a], b = pts[ms.b], d = dist(a, b) || 1e-9, r = d - ms.wert;
        var g = new Array(m).fill(0);
        for (var k = 0; k < m; k++) {
          var ix = idx[k];
          if (ix[0] === ms.a) g[k] = (a[ix[1]] - b[ix[1]]) / d;
          else if (ix[0] === ms.b) g[k] = (b[ix[1]] - a[ix[1]]) / d;
        }
        for (var k2 = 0; k2 < m; k2++) {
          if (!g[k2]) continue;
          JTr[k2] += g[k2] * r;
          for (var j = 0; j < m; j++) JTJ[k2][j] += g[k2] * g[j];
        }
      }
      for (var k3 = 0; k3 < m; k3++) JTJ[k3][k3] += 1e-9;
      var delta = gauss(JTJ, JTr.map(function (v) { return -v; }));
      if (!delta) break;
      var gross = 0;
      for (var k4 = 0; k4 < m; k4++) { pts[idx[k4][0]][idx[k4][1]] += delta[k4]; gross = Math.max(gross, Math.abs(delta[k4])); }
      if (gross < 1e-7) break;
    }
    return pts;
  }

  /* Berechnet die Eckpunkte einer Stufe aus den Maßen.
     Ergebnis: { ok, punkte, kontrolle:[{key, gemessen, berechnet, abw}], maxAbw, rest, konvex, fehlend, ungueltig, fehler, konflikt } */
  function loesen(formId, werte) {
    var f = FORMEN[formId];
    if (!f) return { ok: false, fehlend: [], ungueltig: [], fehler: ['Unbekannte Form.'] };
    werte = werte || {};
    var fehlend = [], ungueltig = [];
    f.masse.forEach(function (m) {
      var w = werte[m.key];
      if (w === undefined || w === null || w === '') { if (m.pflicht) fehlend.push(m.key); return; }
      if (!(typeof w === 'number' && isFinite(w) && w > 0)) ungueltig.push(m.key);
    });
    if (ungueltig.length) return { ok: false, fehlend: fehlend, ungueltig: ungueltig, fehler: ['Ungültiger Wert bei ' + ungueltig.join(', ') + '.'] };
    if (fehlend.length) return { ok: false, fehlend: fehlend, ungueltig: [], fehler: [] };

    var pts = new Array(f.ecken.length);
    pts[0] = P(0, 0); pts[1] = P(werte.v, 0);
    for (var i = 0; i < f.aufbau.length; i++) {
      var s = f.aufbau[i];
      var p = dreieck(pts[s.a], pts[s.b], werte[s.da], werte[s.db], s.seite);
      if (!p) {
        var dritte = massZwischen(f, s.a, s.b);
        var keys = [s.da, s.db].concat(dritte ? [dritte] : []);
        return { ok: false, fehlend: [], ungueltig: [], konflikt: keys,
          fehler: ['Die Maße ' + keys.join(', ') + ' passen nicht zusammen (sie ergeben kein Dreieck). Bitte diese Maße nachmessen.'] };
      }
      pts[s.p] = p;
    }

    var kontrolle = [], mess = [], hatKontrolle = false;
    f.masse.forEach(function (m) {
      var w = werte[m.key];
      if (w === undefined || w === null || w === '') return;
      mess.push({ a: m.a, b: m.b, wert: w, key: m.key });
      if (!m.pflicht) {
        var ber = dist(pts[m.a], pts[m.b]);
        kontrolle.push({ key: m.key, gemessen: w, berechnet: ber, abw: w - ber });
        hatKontrolle = true;
      }
    });
    if (hatKontrolle) pts = ausgleich(pts, mess);
    var rest = {}, maxAbw = 0;
    mess.forEach(function (m) { rest[m.key] = m.wert - dist(pts[m.a], pts[m.b]); });
    kontrolle.forEach(function (k) { maxAbw = Math.max(maxAbw, Math.abs(k.abw)); });
    return { ok: true, punkte: pts, kontrolle: kontrolle, maxAbw: maxAbw, rest: rest,
      konvex: konvex(pts) && flaeche(pts) > 0, fehlend: [], ungueltig: [], fehler: [] };
  }

  /* Verschiebt jede Kante eines Polygons parallel. abst[i] > 0 schiebt Kante i nach außen. */
  function versetzen(pts, abst) {
    var n = pts.length, lin = [], out = [];
    for (var i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n], u = einheit(sub(b, a)), aussen = P(u.y, -u.x);
      lin.push({ p: add(a, mul(aussen, abst[i] || 0)), u: u });
    }
    for (var k = 0; k < n; k++) {
      var L1 = lin[(k - 1 + n) % n], L2 = lin[k], den = cross(L1.u, L2.u);
      // Kanten, die fast in einer Flucht liegen (unter etwa 3 Grad), haben keinen brauchbaren Schnittpunkt
      if (Math.abs(den) < 0.05) { out.push(P(L2.p.x, L2.p.y)); continue; }
      var t = cross(sub(L2.p, L1.p), L2.u) / den;
      out.push(add(L1.p, mul(L1.u, t)));
    }
    return out;
  }

  /* Um wie viel die neue Vorderkante vor der alten Stufenkante liegt. */
  function zugabeVorne(e) { return zahl(e.ueberstand) + zahl(e.setzstufe) - zahl(e.altUeberstand); }

  /* Hohlraum hinter der Schürze, in den die Leiste zur Hinterfütterung gehört.
     tiefe: von der Innenseite der Schürze bis zur Setzstufe (oder bis zur alten Stufenkante, wenn sie vorsteht),
     hoehe: von der Unterseite des Bretts bis zur Rückkantung (oder bis zur Unterkante der Schürze). */
  function leiste(e) {
    var st = zahl(e.staerke), sch = zahl(e.schuerze), rk = sch > 0 ? zahl(e.rueckkantung) : 0, alt = zahl(e.altUeberstand);
    var tiefe = zahl(e.ueberstand) - st + (alt > 0 ? zahl(e.setzstufe) - alt : 0);
    var hoehe = sch - st - (rk > 0 ? st : 0);
    return { tiefe: tiefe, hoehe: hoehe, noetig: sch > 0 && tiefe >= 3 && hoehe >= 3, mitAlterKante: alt > 0 };
  }

  function kantenVersatz(formId, einst, stufe) {
    stufe = stufe || {};
    return FORMEN[formId].kanten.map(function (art) {
      if (art === 'vorne') return zugabeVorne(einst);
      if (art === 'hinten') return -zahl(einst.fugeHinten);
      if (art === 'rechts') return stufe.rechts === 'offen' ? zahl(stufe.zugabeRechts) : -zahl(einst.fugeWand);
      return stufe.links === 'offen' ? zahl(stufe.zugabeLinks) : -zahl(einst.fugeWand);
    });
  }

  /* Fugenband: zwischen welchen Werten die Luft zur Wand liegen darf. Ohne fugeMin und fugeMax gilt genau die Wandfuge.
     Mit Band wird eher groß gebaut: Die engste Stelle bekommt die kleinste erlaubte Fuge, zu Enges nimmt der Hobel ab. */
  function fugenband(e) {
    var ziel = zahl(e.fugeWand);
    var hatBand = (typeof e.fugeMin === 'number' && isFinite(e.fugeMin)) && (typeof e.fugeMax === 'number' && isFinite(e.fugeMax));
    var a = hatBand ? e.fugeMin : ziel, b = hatBand ? e.fugeMax : ziel;
    var lo = Math.max(0, Math.min(a, b)), hi = Math.max(a, b, lo);
    return { lo: lo, hi: hi, ziel: hatBand ? lo : ziel, gross: hatBand };
  }

  function drehen(u, grad) {
    var w = grad * Math.PI / 180, c = Math.cos(w), s = Math.sin(w);
    return P(u.x * c - u.y * s, u.x * s + u.y * c);
  }

  /* Schnittlinien der fertigen Trittfläche. Jede Kante an Wand oder Setzstufe bekommt den einfachsten Schnitt,
     bei dem die Fuge über die ganze Kante im Band bleibt:
       gerade  rechtwinklig zur Vorderkante (Seiten) oder gleichlaufend mit ihr (hinten)
       ganz    auf ganze Grad gerundet        halb   auf halbe Grad gerundet
       genau   gleichlaufend mit der Wand im Abstand der Wunschfuge
     Gerade Schnitte werden danach so geschoben, dass Länge und Tiefe ganze Millimeter sind, soweit das Band es zulässt. */
  function schnittlinien(formId, pts, einst, stufe, nurGenau) {
    stufe = stufe || {};
    var f = FORMEN[formId], n = pts.length, z = zugabeVorne(einst), band = fugenband(einst), weite = band.hi - band.lo;
    var u0 = einheit(sub(pts[1], pts[0])), aus0 = P(u0.y, -u0.x), n0 = linksNormal(u0), lin = [], kanten = [];
    for (var i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n], u = einheit(sub(b, a)), art = f.kanten[i];
      if (art === 'vorne') {
        lin.push({ p: add(a, mul(aus0, z)), u: u0 });
        kanten.push({ art: 'vorne', seite: 'vorne', weise: 'gerade', grad: 0, fugeMin: 0, fugeMax: 0 });
        continue;
      }
      var offen = (art === 'rechts' && stufe.rechts === 'offen') || (art === 'links' && stufe.links === 'offen');
      var typ = art === 'hinten' ? 'hinten' : offen ? 'offen' : 'wand', lo, hi, ziel;
      if (typ === 'hinten') { lo = zahl(einst.fugeHinten); hi = lo + weite; ziel = lo; }
      else if (typ === 'offen') { ziel = -zahl(art === 'rechts' ? stufe.zugabeRechts : stufe.zugabeLinks); lo = ziel - weite / 2; hi = ziel + weite / 2; }
      else { lo = band.lo; hi = band.hi; ziel = band.ziel; }
      // Die Wand läuft vor der alten Stufenkante weiter, dort steht das neue Brett über.
      var e1 = a, e2 = b, den = dot(u, aus0);
      if (Math.abs(den) > 0.2) {
        if (i === 1) e1 = add(a, mul(u, z / den));
        if (i === n - 1) e2 = add(b, mul(u, z / den));
      }
      var th = Math.atan2(cross(u0, u), dot(u0, u)) * 180 / Math.PI, kand = [];
      if (!nurGenau) {
        kand.push(['gerade', Math.round(th / 90) * 90]);
        if (typ !== 'hinten') { kand.push(['ganz', Math.round(th)]); kand.push(['halb', Math.round(th * 2) / 2]); }
      }
      kand.push(['genau', th]);
      var wahl = null;
      for (var c = 0; c < kand.length && !wahl; c++) {
        var genau = kand[c][0] === 'genau', uc = genau ? u : drehen(u0, kand[c][1]), nin = linksNormal(uc);
        var s1 = dot(e1, nin), s2 = dot(e2, nin), q;
        if (!genau && Math.abs(s1 - s2) > weite + 1e-9) continue;
        if (typ === 'hinten') q = lo + Math.max(s1, s2);               // an der engsten Stelle genau die Fuge hinten
        else {
          q = ziel + (s1 + s2) / 2;                                    // Wunschfuge in der Mitte der Kante
          if (q - Math.max(s1, s2) < lo) q = lo + Math.max(s1, s2);
          if (q - Math.min(s1, s2) > hi) q = hi + Math.min(s1, s2);
        }
        wahl = { weise: kand[c][0], grad: kand[c][1], u: uc, nin: nin, q: q, s1: s1, s2: s2, lo: lo, hi: hi, a: a };
      }
      lin.push(wahl);
      kanten.push({ art: typ, seite: art, weise: wahl.weise, grad: wahl.grad });
    }

    function ecken() {
      var out = [];
      for (var k = 0; k < n; k++) {
        var L1 = lin[(k - 1 + n) % n], L2 = lin[k], dn = cross(L1.u, L2.u);
        if (Math.abs(dn) < 0.05) { out.push(P(L2.p.x, L2.p.y)); continue; }   // fast in einer Flucht: kein brauchbarer Schnittpunkt
        var t = cross(sub(L2.p, L1.p), L2.u) / dn;
        out.push(add(L1.p, mul(L1.u, t)));
      }
      return out;
    }
    function setzen(k) { var L = lin[k]; if (L.nin) L.p = add(L.a, mul(L.nin, L.q - dot(L.a, L.nin))); }
    /* Schiebt die gerade Schnittlinie k so, dass das Maß ein ganzer Millimeter wird. Die Fuge muss im Band bleiben. */
    function glatt(k, mass) {
      var L = lin[k], ziele = [Math.round(mass), Math.floor(mass), Math.ceil(mass)];
      var schraeg = Math.abs(cross(L.u, lin[0].u));    // schräge Schnitte ändern das Maß stärker als ihren Abstand zur Wand
      if (!L.nin || schraeg < 0.2 && L.weise !== 'gerade') return false;
      if (L.weise === 'gerade') schraeg = 1;
      for (var j = 0; j < ziele.length; j++) {
        var d = (mass - ziele[j]) * schraeg;           // um d nach innen: das Maß wird kleiner, die Fuge um d größer
        if (Math.abs(d) < 1e-9) return true;
        var g1 = L.q + d - L.s1, g2 = L.q + d - L.s2;
        // Eher groß bauen: Beim Runden auf ganze Millimeter darf die engste Stelle bis 0,5 mm unter die kleinste Fuge gehen, nie unter 0.
        var unten = band.gross ? Math.max(Math.min(L.lo, 0), L.lo - 0.5) : L.lo;
        if (Math.min(g1, g2) >= unten - 1e-9 && Math.max(g1, g2) <= L.hi + 1e-9) { L.q += d; setzen(k); return true; }
      }
      return false;
    }
    function quer(k) { return lin[k].nin && lin[k].weise === 'gerade' && Math.abs(Math.abs(lin[k].grad) - 90) < 1e-9; }
    for (var k1 = 1; k1 < n; k1++) setzen(k1);
    if (!nurGenau) {
      var E = ecken(), lang = dist(E[0], E[1]);
      // Länge der Vorderkante: zuerst an einem geraden Seitenschnitt glätten, sonst an einem schrägen
      var folge = [1, n - 1].sort(function (x, y) { return (quer(y) ? 1 : 0) - (quer(x) ? 1 : 0); });
      if (!glatt(folge[0], lang)) glatt(folge[1], lang);
      for (var k2 = 1; k2 < n; k2++) {
        var L2 = lin[k2];
        if (kanten[k2].art !== 'hinten' || L2.weise !== 'gerade' || Math.abs(Math.abs(L2.grad) - 180) > 1e-9) continue;
        glatt(k2, dot(sub(L2.p, lin[0].p), n0));       // Tiefe von der neuen Vorderkante bis zur Hinterkante
      }
    }
    var roh = ecken(), versatz = [];
    for (var k3 = 0; k3 < n; k3++) {
      var L3 = lin[k3];
      if (!L3.nin) { versatz.push(z); continue; }
      var gA = L3.q - L3.s1, gB = L3.q - L3.s2;
      kanten[k3].fugeMin = Math.min(gA, gB); kanten[k3].fugeMax = Math.max(gA, gB);
      versatz.push(-(gA + gB) / 2);
    }
    if (!nurGenau && konvex(pts) && flaeche(pts) > 0 && !(konvex(roh) && flaeche(roh) > 0)) {
      return schnittlinien(formId, pts, einst, stufe, true);
    }
    return { punkte: lokal(roh), versatz: versatz, kanten: kanten };
  }

  /* Fertige Trittfläche (Sichtseite) aus dem gemessenen Polygon, wieder mit der Vorderkante auf der x-Achse.
     kanten[i] beschreibt den Schnitt an der Kante von Ecke i zu Ecke i+1:
     { art: vorne | wand | hinten | offen, seite, weise: gerade | ganz | halb | genau, grad, fugeMin, fugeMax } */
  function fertig(formId, pts, einst, stufe) {
    return schnittlinien(formId, pts, einst || {}, stufe);
  }

  function kappen(pts, ymax) {
    var out = [], n = pts.length;
    for (var i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      var ain = a.y <= ymax + 1e-9, bin = b.y <= ymax + 1e-9;
      if (ain) out.push(a);
      if (ain !== bin) { var t = (ymax - a.y) / (b.y - a.y); out.push(P(a.x + t * (b.x - a.x), ymax)); }
    }
    return out.filter(function (p, i2, arr) { var q = arr[(i2 + 1) % arr.length]; return dist(p, q) > 1e-6; });
  }

  /* Abwicklung des gefalteten Bretts, Maße an der Sichtseite.
     F: fertige Trittfläche (lokal). Die Schürze klappt an der Vorderkante nach unten,
     die Rückkantung an der Unterkante der Schürze nach hinten. */
  function abwicklung(formId, F, schuerze, rueck) {
    var ecken = FORMEN[formId].ecken, L = F[1].x, kontur = [], namen = [], falze = [];
    schuerze = Math.max(0, zahl(schuerze)); rueck = schuerze > 0 ? Math.max(0, zahl(rueck)) : 0;
    kontur.push(F[0]); namen.push(ecken[0]);
    if (schuerze > 0) {
      falze.push([P(0, 0), P(L, 0)]);
      kontur.push(P(0, -schuerze)); namen.push(rueck > 0 ? 'Falz links' : 'Schürze links');
      if (rueck > 0) {
        falze.push([P(0, -schuerze), P(L, -schuerze)]);
        var q = kappen(F, rueck).slice(2).reverse();
        q.forEach(function (p) { kontur.push(P(p.x, -schuerze - p.y)); namen.push('Rückkantung'); });
      }
      kontur.push(P(L, -schuerze)); namen.push(rueck > 0 ? 'Falz rechts' : 'Schürze rechts');
    }
    for (var i = 1; i < F.length; i++) { kontur.push(F[i]); namen.push(ecken[i]); }
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    kontur.forEach(function (p) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    return { kontur: kontur, namen: namen, falze: falze,
      bbox: { minX: minX, maxX: maxX, minY: minY, maxY: maxY, laenge: maxX - minX, breite: maxY - minY } };
  }

  /* Setzt die Stufen der Reihe nach aneinander: Vorderkante der nächsten an die Hinterkante der vorigen. */
  function kette(liste, altUeberstand) {
    var teile = [], o = P(0, 0), u = P(1, 0), alt = zahl(altUeberstand);
    liste.forEach(function (st) {
      var n = linksNormal(u);
      var g = st.punkte.map(function (p) { return P(o.x + p.x * u.x + p.y * n.x, o.y + p.x * u.y + p.y * n.y); });
      teile.push(g);
      var hi = FORMEN[st.form].kanten.indexOf('hinten');
      var HR = g[hi], HL = g[(hi + 1) % g.length];
      u = einheit(sub(HR, HL));
      var nn = linksNormal(u);
      o = P(HL.x - nn.x * alt, HL.y - nn.y * alt);
    });
    return { teile: teile, drehung: Math.atan2(u.y, u.x) * 180 / Math.PI };
  }

  /* Hinweise zu den Einstellungen des Stufenprofils. */
  function hinweise(e) {
    var out = [], z = zugabeVorne(e), st = zahl(e.staerke);
    if (z < st) out.push({ art: 'warn', text: 'Die neue Vorderkante liegt nur ' + rund(z) + ' mm vor der alten Stufenkante, die Schürze braucht aber ' + rund(st) + ' mm Platz. Alte Kante um mindestens ' + rund(st - z) + ' mm zurückschneiden oder den Überstand erhöhen.' });
    if (zahl(e.rueckkantung) > zahl(e.ueberstand)) out.push({ art: 'warn', text: 'Die Rückkantung (' + rund(e.rueckkantung) + ' mm) ist länger als der Überstand (' + rund(e.ueberstand) + ' mm) und stößt an die Setzstufe.' });
    if (zahl(e.rueckkantung) > 0 && zahl(e.schuerze) < 2 * st) out.push({ art: 'warn', text: 'Die Schürze (' + rund(e.schuerze) + ' mm) ist niedriger als zwei Materialstärken (' + rund(2 * st) + ' mm). Für eine Rückkantung bleibt innen kein Platz.' });
    if (zahl(e.schuerze) > 0 && zahl(e.schuerze) < st) out.push({ art: 'warn', text: 'Die Schürze ist niedriger als die Materialstärke.' });
    return out;
  }

  function rund(v) { return Math.round(zahl(v) * 10) / 10; }

  /* Einfache DXF-Datei (nur Linien und Texte) mit allen Abwicklungen untereinander. */
  function dxf(bretter) {
    var z = ['0', 'SECTION', '2', 'ENTITIES'], y0 = 0;
    function linie(layer, a, b, dy) {
      z.push('0', 'LINE', '8', layer, '10', a.x.toFixed(2), '20', (a.y + dy).toFixed(2), '30', '0',
        '11', b.x.toFixed(2), '21', (b.y + dy).toFixed(2), '31', '0');
    }
    bretter.forEach(function (b) {
      var bb = b.abw.bbox, dy = y0 - bb.minY;
      for (var i = 0; i < b.abw.kontur.length; i++) linie('KONTUR', b.abw.kontur[i], b.abw.kontur[(i + 1) % b.abw.kontur.length], dy);
      b.abw.falze.forEach(function (f) { linie('GEHRUNG', f[0], f[1], dy); });
      z.push('0', 'TEXT', '8', 'TEXT', '10', (bb.minX + 20).toFixed(2), '20', (dy + bb.maxY / 2).toFixed(2), '30', '0', '40', '30', '1', b.name);
      y0 += bb.breite + 100;
    });
    z.push('0', 'ENDSEC', '0', 'EOF');
    return z.join('\r\n') + '\r\n';
  }

  return {
    FORMEN: FORMEN, P: P, dist: dist, lokal: lokal, flaeche: flaeche, spiegeln: spiegeln, winkel: winkel, konvex: konvex,
    dreieck: dreieck, masseAus: masseAus, loesen: loesen, versetzen: versetzen, zugabeVorne: zugabeVorne,
    leiste: leiste, kantenVersatz: kantenVersatz, fertig: fertig, abwicklung: abwicklung, kette: kette, hinweise: hinweise, dxf: dxf
  };
});
