/* Stiege aufmessen: Zuschnittplan. Teilt jede fertige Trittfläche in Reihen aus Parkettbrettern, beschreibt
   jedes Teil und jeden Schnitt für die Tischkreissäge und verteilt die Teile auf die Bretter.
   Braucht geometrie.js, aber keinen Bildschirmzugriff. Alle Längen in Millimeter.
   Die Bretter laufen immer gleich mit der Vorderkante der Stufe, Reihe 1 liegt vorne. */
(function (root, factory) {
  var G = root.StiegeGeo || (typeof require === 'function' ? require('./geometrie.js') : null);
  var api = factory(G);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StiegeZuschnitt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (G) {
  'use strict';

  var VORGABE = { brettBreite: 170, brettLaenge: 1800, reiheVorne: 140, saegeblatt: 3 };
  var MIN_STREIFEN = 30;   // schmäler soll keine Reihe werden
  var KOPF = 10;           // so viel fällt an jedem Brettende mit dem Kopfprofil weg
  var ZUGABE = 10;         // Längenzugabe für Teile mit schrägen Enden
  var P = G.P;

  function num(w, d) { return (typeof w === 'number' && isFinite(w)) ? w : d; }
  /* Längen auf halbe Millimeter, mit Komma. */
  function txt(v) {
    var r = Math.round(v * 2) / 2;
    return (Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1)).replace('.', ',').replace(/^-0$/, '0');
  }
  function gradTxt(v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') + '°'; }

  /* Einstellungen mit Vorgaben. Ein leeres oder unsinniges Feld (0) fällt auf die Vorgabe zurück. */
  function vorgaben(e) {
    e = e || {};
    var B = num(e.brettBreite, 0); if (!(B >= 40 && B <= 600)) B = VORGABE.brettBreite;
    var L = num(e.brettLaenge, 0); if (!(L >= 300)) L = VORGABE.brettLaenge;
    var k = num(e.saegeblatt, -1); if (!(k >= 0 && k <= 10)) k = VORGABE.saegeblatt;
    var f = num(e.reiheVorne, 0); if (!(f >= MIN_STREIFEN)) f = VORGABE.reiheVorne;
    var sch = Math.max(0, num(e.schuerze, 0));
    return { B: B, L: L, k: k, f: Math.min(f, B), sch: sch, rk: sch > 0 ? Math.max(0, num(e.rueckkantung, 0)) : 0, st: Math.max(0, num(e.staerke, 0)) };
  }

  /* Grenzen der Reihen von der Vorderkante (0) bis zur größten Tiefe T.
     Reihe 1 ist auf jeder Stufe gleich breit, der Rest wird in gleich breite Reihen geteilt. */
  function reihen(T, v) {
    if (T <= v.B + 0.5) return [0, T];
    var rest = T - v.f, m = Math.ceil(rest / v.B - 1e-9), y = [0], j;
    if (rest / m < MIN_STREIFEN) {                       // sonst bliebe hinten nur ein Splitter: alle Reihen gleich breit
      for (j = 1; j <= m; j++) y.push(Math.round(T * j / (m + 1)));
      y.push(T);
      return y;
    }
    y.push(v.f);
    for (j = 1; j < m; j++) y.push(v.f + Math.round(rest * j / m));
    y.push(T);
    return y;
  }

  function sauber(pts) {
    var o = pts.filter(function (p, i, arr) { return G.dist(p, arr[(i + 1) % arr.length]) > 1e-6; }), weiter = true;
    while (weiter && o.length > 3) {                     // Punkte, die mitten auf einer geraden Kante liegen, entfernen
      weiter = false;
      for (var i = 0; i < o.length; i++) {
        var a = o[(i - 1 + o.length) % o.length], b = o[i], c = o[(i + 1) % o.length];
        var kr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        if (Math.abs(kr) < 1e-7 * G.dist(a, b) * G.dist(b, c)) { o.splice(i, 1); weiter = true; break; }
      }
    }
    return o;
  }
  /* Schneidet ein Vieleck an der Linie y ab. unten: behält den Teil unterhalb. */
  function kappen(poly, y, unten) {
    var out = [], n = poly.length;
    for (var i = 0; i < n; i++) {
      var a = poly[i], b = poly[(i + 1) % n];
      var ain = unten ? a.y <= y + 1e-9 : a.y >= y - 1e-9, bin = unten ? b.y <= y + 1e-9 : b.y >= y - 1e-9;
      if (ain) out.push(a);
      if (ain !== bin) { var t = (y - a.y) / (b.y - a.y); out.push(P(a.x + t * (b.x - a.x), y)); }
    }
    return out;
  }
  function streifen(poly, y0, y1) { return sauber(kappen(kappen(poly, y0, false), y1, true)); }

  function abstandStrecke(p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    var t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
  }
  function konturKante(p, q, F) {
    for (var k = 0; k < F.length; k++) {
      var a = F[k], b = F[(k + 1) % F.length];
      if (abstandStrecke(p, a, b) < 1e-4 && abstandStrecke(q, a, b) < 1e-4) return k;
    }
    return -1;
  }

  /* Beschreibt ein Teil: Ecken ab der Ecke unten links gegen den Uhrzeigersinn, Kanten mit ihrer Art.
     F und info: Kontur, an der die Kanten erkannt werden, und die Schnitte dieser Kontur (G.fertig().kanten). */
  function teilAus(poly, F, info, y0, y1) {
    var s = 0, n = poly.length;
    poly.forEach(function (p, i) {
      var b = poly[s];
      if (p.y < b.y - 1e-6 || (Math.abs(p.y - b.y) <= 1e-6 && p.x < b.x)) s = i;
    });
    var pts = poly.slice(s).concat(poly.slice(0, s)), minX = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach(function (p) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); });
    var kanten = pts.map(function (a, i) {
      var b = pts[(i + 1) % n], k = konturKante(a, b, F), ki = k >= 0 ? (info[k] || {}) : null;
      var dx = b.x - a.x, dy = b.y - a.y, neigung = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI;
      var art = !ki ? 'fuge' : (ki.art || 'wand'), schnitt = null;
      if (art !== 'fuge' && art !== 'vorne') schnitt = neigung < 0.02 ? 'parallel' : neigung > 89.98 ? 'quer' : neigung >= 45 ? 'winkel' : 'schraeg';
      return { a: i, b: (i + 1) % n, art: art, k: k, seite: ki ? ki.seite : null, weise: ki ? ki.weise : null,
        laenge: Math.hypot(dx, dy), neigung: neigung, dx: dx, dy: dy, schnitt: schnitt };
    });
    var schief = kanten.some(function (k) { return k.schnitt === 'winkel' || k.schnitt === 'schraeg'; }), unten = 0, oben = 0;
    kanten.forEach(function (k) {                          // die beiden Längskanten, wenn das Teil über die ganze Breite reicht
      if (k.neigung > 0.02) return;
      if (Math.abs(pts[k.a].y - y0) < 1e-6) unten = k.laenge;
      else if (Math.abs(pts[k.a].y - maxY) < 1e-6) oben = k.laenge;
    });
    return { unten: unten, oben: oben, punkte: pts, lokal: pts.map(function (p) { return P(p.x - minX, p.y - y0); }), kanten: kanten, winkel: G.winkel(pts),
      y0: y0, y1: y1, hoehe: y1 - y0, laenge: maxX - minX, breite: maxY - y0, schief: schief, rechteck: !schief && n === 4 };
  }

  /* Schnitte an den Enden eines Teils, das nicht rechteckig ist. worte: Namen der unteren und der oberen Längskante. */
  function endschnitte(t, worte) {
    var S = [];
    if (!t.schief) return S;
    t.kanten.forEach(function (k) {
      if (!k.schnitt || k.schnitt === 'parallel') return;
      var wo = k.art === 'hinten' ? 'hinten' : k.dy > 0 ? 'rechts' : 'links', pkt = 'Punkt ' + (k.a + 1) + ' nach Punkt ' + (k.b + 1);
      if (k.schnitt === 'quer') {
        S.push({ t: 'Ende ' + wo + ' 90°', w: '', d: 'Gerader Schnitt am Queranschlag, von ' + pkt + '.' });
      } else if (k.schnitt === 'winkel') {
        S.push({ t: 'Winkelschnitt ' + wo, w: gradTxt(90 - k.neigung), d: 'Queranschlag auf ' + gradTxt(90 - k.neigung) + ' stellen, Schnitt von ' + pkt +
          '. Auf ' + txt(Math.abs(k.dy)) + ' mm Breite läuft er um ' + txt(Math.abs(k.dx)) + ' mm schräg, an der ' + (k.dx > 0 ? worte.oben : worte.unten) + ' ist das Teil hier länger.' });
      } else {
        S.push({ t: 'Schrägschnitt ' + wo, w: gradTxt(k.neigung), d: 'Von ' + pkt + ' anreißen und am Riss schneiden, mit Keilschablone oder Führungsschiene. Der Schnitt läuft ' +
          gradTxt(k.neigung) + ' schräg zur Brettkante.' });
      }
    });
    return S;
  }

  /* Schnittfolge für ein Brett der Trittfläche. gehrung: die Vorderkante wird auf Gehrung geschnitten. */
  function schnitteTritt(t, v, gehrung) {
    var S = [], oben = false, par = false;
    t.kanten.forEach(function (k) {
      if (k.art === 'fuge' && t.lokal[k.a].y > t.hoehe - 1e-6 && t.lokal[k.b].y > t.hoehe - 1e-6) oben = true;
      if (k.schnitt === 'parallel') par = true;
    });
    var ziel = oben ? t.hoehe : par ? t.breite : null;
    t.rohBreite = ziel !== null ? ziel : t.breite;
    t.rohLaenge = t.schief ? Math.ceil(t.laenge + ZUGABE) : t.laenge;
    if (!t.schief) S.push({ t: 'Kappen 90°', w: txt(t.laenge) + ' mm', d: 'Kopfende gerade anschneiden, dann auf Länge kappen. Beide Enden rechtwinklig.' });
    else S.push({ t: 'Grob kappen', w: txt(t.rohLaenge) + ' mm', d: 'Abschnitt mit Zugabe vom Brett kappen, die genauen Enden folgen weiter unten.' });
    if (gehrung) {
      if (ziel !== null) {
        S.push({ t: 'Nase weg', w: '', d: 'Gerader Längsschnitt am Parallelanschlag, nur die Nase fällt ab. Diese Kante wird die ' + (oben ? 'Leimfuge zum nächsten Brett' : 'Hinterkante') + '.', serie: 'Nase abschneiden' });
        S.push({ t: 'Gehrung 45°', w: txt(ziel) + ' mm', d: 'Sägeblatt auf 45° neigen, Längsschnitt an der anderen Kante. Die Sichtseite ist danach ' + txt(ziel) + ' mm breit, die lange Seite der Gehrung liegt an der Sichtseite.',
          serie: 'Vorderbrett: Gehrung 45°, Sichtseite ' + txt(ziel) + ' mm' });
      } else {
        S.push({ t: 'Gehrung 45°', w: '', d: 'Sägeblatt auf 45° neigen, Längsschnitt an der Vorderkante. Die lange Seite der Gehrung liegt an der Sichtseite.', serie: 'Vorderbrett: Gehrung 45°' });
      }
    } else if (ziel !== null && ziel < v.B - 0.5) {
      S.push({ t: 'Längs gerade', w: txt(ziel) + ' mm', d: 'Parallelanschlag auf dieses Maß, die Nasenseite fällt ab.', serie: 'Längs gerade auf ' + txt(ziel) + ' mm' });
    } else {
      S.push({ t: 'Nase weg', w: '', d: 'Gerader Längsschnitt am Parallelanschlag, nur die Nase fällt ab.' + (ziel === null ? '' : ' Das Brett bleibt ' + txt(v.B) + ' mm breit.'), serie: 'Nase abschneiden' });
    }
    return S.concat(endschnitte(t, { unten: 'Vorderkante', oben: 'Hinterkante' }));
  }

  function seitenName(form, k) {
    var kanten = G.FORMEN[form].kanten, art = kanten[k], gleiche = 0, davor = 0;
    kanten.forEach(function (a, i) { if (a === art) { gleiche++; if (i < k) davor++; } });
    return gleiche > 1 ? ', Teil ' + (davor + 1) : '';
  }

  /* Ein Satz je Kante an Wand oder Setzstufe: welcher Schnitt, welcher Winkel, welche Fuge. */
  function kantenTexte(formId, info) {
    var out = [];
    info.forEach(function (ki, k) {
      if (ki.art === 'vorne') return;
      var teil = seitenName(formId, k), name, schnitt, fuge;
      var innen = ki.grad >= 0 ? 180 - ki.grad : 180 + ki.grad;      // Winkel zwischen Schnitt und Vorderkante, im Brett gemessen
      if (ki.art === 'hinten') {
        name = 'Hinten an der Setzstufe' + teil;
        schnitt = ki.weise === 'gerade' ? 'gerader Längsschnitt, gleichlaufend mit der Vorderkante' : 'Schrägschnitt entlang der Setzstufe, ' + gradTxt(Math.min(innen, 180 - innen)) + ' zur Vorderkante';
      } else {
        name = (ki.seite === 'rechts' ? 'Rechts' : 'Links') + (ki.art === 'offen' ? ', offene Seite' : ' an der Wand') + teil;
        schnitt = (ki.weise === 'gerade' && Math.abs(Math.abs(ki.grad) - 90) < 1e-9) ? 'gerader Schnitt 90°' :
          'Winkelschnitt ' + gradTxt(innen) + ' zur Vorderkante' + (ki.weise === 'ganz' ? ' (auf ganze Grad gerundet)' : ki.weise === 'halb' ? ' (auf halbe Grad gerundet)' : '');
      }
      var lo = num(ki.fugeMin, 0), hi = num(ki.fugeMax, 0);
      if (ki.art === 'offen') fuge = Math.abs(lo + hi) < 0.1 ? 'bündig mit der alten Kante' : 'Überstand ' + txt(-hi) + (hi - lo > 0.25 ? ' bis ' + txt(-lo) : '') + ' mm';
      else fuge = 'Fuge ' + z1(lo) + (z1(hi) !== z1(lo) ? ' bis ' + z1(hi) : '') + ' mm';
      out.push({ k: k, art: ki.art, gerade: ki.weise === 'gerade', name: name, schnitt: schnitt, fuge: fuge, fugeMin: lo, fugeMax: hi });
    });
    return out;
  }
  function z1(v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ',').replace(/^-0,0$/, '0,0'); }

  /* Zuschnittplan einer Stufe.
     F: fertige Trittfläche (lokal, Vorderkante auf der x-Achse), info: G.fertig().kanten, einst: Einstellungen.
     Ergebnis: { ok, grund, reihen, tiefe, laenge, teile, leiste, kanten, rohteile, hinweise }
     teile[i]: { id, name, art: tritt | schuerze | rueck, punkte (Lage in der Stufe, Schürze und Rückkantung abgewickelt darunter),
       lokal (Maße am Teil ab seiner Ecke unten links), kanten, winkel, laenge, breite, rechteck, schnitte, rohLaenge, rohBreite } */
  function plan(formId, F, info, einst) {
    var v = vorgaben(einst), out = { ok: false, teile: [], rohteile: [], hinweise: [], kanten: [] };
    if (!F || F.length < 3 || !(G.flaeche(F) > 0) || !G.konvex(F)) {
      out.grund = 'Die Form dieser Stufe hat eine einspringende Ecke. Dafür gibt es keinen Zuschnittplan, bitte die Maße prüfen.';
      return out;
    }
    info = info || [];
    var T = -Infinity, n = F.length, nutz = v.L - 2 * KOPF;
    F.forEach(function (p) { T = Math.max(T, p.y); });
    if (Math.abs(T - Math.round(T)) < 1e-6) T = Math.round(T);
    var ys = reihen(T, v), tritt = [];
    for (var j = 0; j < ys.length - 1; j++) {
      var poly = streifen(F, ys[j], ys[j + 1]);
      if (poly.length < 3 || G.flaeche(poly) < 1) continue;
      var t = teilAus(poly, F, info, ys[j], ys[j + 1]);
      t.art = 'tritt'; t.reihe = j + 1;
      tritt.push(t);
    }
    tritt.forEach(function (t, i) {
      t.id = String.fromCharCode(65 + i);
      t.name = tritt.length === 1 ? 'Trittbrett' : i === 0 ? 'Vorderbrett' : i === tritt.length - 1 ? 'Hinterbrett' : 'Mittelbrett' + (tritt.length > 3 ? ' ' + i : '');
      var gehrung = i === 0 && v.sch > 0;
      t.gehrung = t.kanten.map(function (k) { return gehrung && k.art === 'vorne'; });
      t.schnitte = schnitteTritt(t, v, gehrung);
      var voll = t.rohBreite >= v.B - 0.5;
      out.rohteile.push({ id: t.id, name: t.name, laenge: t.rohLaenge, breite: t.rohBreite,
        bedarf: voll ? v.B : Math.min(v.B, t.rohBreite + (gehrung ? v.k * Math.SQRT2 : v.k)) });
      out.teile.push(t);
    });

    var Lf = F[1].x, w = G.winkel(F);
    if (v.sch > 0) {
      var sp = [P(0, -v.sch), P(Lf, -v.sch), P(Lf, 0), P(0, 0)];
      var s = { id: 'S', name: 'Schürze', art: 'schuerze', punkte: sp, lokal: sp.map(function (p) { return P(p.x, p.y + v.sch); }), winkel: [90, 90, 90, 90],
        y0: -v.sch, y1: 0, hoehe: v.sch, laenge: Lf, breite: v.sch, schief: false, rechteck: true, rohLaenge: Lf, rohBreite: v.sch,
        gehrung: [v.rk > 0, false, true, false] };
      s.kanten = sp.map(function (a, i) {
        var b = sp[(i + 1) % 4];
        return { a: i, b: (i + 1) % 4, art: i % 2 ? 'ende' : (i === 0 && v.rk <= 0 ? 'gerade' : 'gehrung'), laenge: G.dist(a, b), neigung: i % 2 ? 90 : 0, dx: b.x - a.x, dy: b.y - a.y, schnitt: null };
      });
      s.schnitte = [
        { t: 'Kappen 90°', w: txt(Lf) + ' mm', d: 'Gleich lang wie die Vorderkante des ' + (tritt.length === 1 ? 'Trittbretts' : 'Vorderbretts') + ', beide Enden rechtwinklig.' },
        { t: 'Gehrung 45°', w: txt(v.sch) + ' mm', d: v.rk > 0
          ? 'Sägeblatt auf 45° neigen, beide Längskanten auf Gehrung. Die Sichtseite bleibt ' + txt(v.sch) + ' mm breit, die Rückseite wird schmäler.'
          : 'Sägeblatt auf 45° neigen, nur die obere Längskante auf Gehrung, die untere bleibt gerade. Sichtseite ' + txt(v.sch) + ' mm breit.',
          serie: 'Schürze: Gehrung 45°, Sichtseite ' + txt(v.sch) + ' mm' }
      ];
      [[0, 'links'], [1, 'rechts']].forEach(function (e) {
        if (w[e[0]] < 87) s.schnitte.push({ t: 'Hinterschnitt ' + e[1], w: gradTxt(90 - w[e[0]]), d: 'Die Wand läuft hier schräg nach innen. Sägeblatt um diesen Winkel neigen und das Ende so kappen, dass die Sichtseite ihre Länge behält und die Rückseite kürzer wird. Sonst stößt die Schürze innen an die Wand.' });
      });
      out.rohteile.push({ id: 'S', name: s.name, laenge: Lf, breite: v.sch, bedarf: Math.min(v.B, v.sch + 1 + (v.rk > 0 ? v.k * Math.SQRT2 : v.k)) });
      out.teile.push(s);

      if (v.rk > 0) {
        // Die Rückkantung liegt unter dem vorderen Rand der Trittfläche. Gezeichnet wird sie mit der Sichtseite nach oben:
        // gespiegelt, die Gehrungskante oben, in der Abwicklung unter der Schürze.
        var spiegel = function (p) { return P(p.x, -p.y); };
        var Fm = F.map(spiegel).reverse(), infoM = Fm.map(function (_, i) { return info[(2 * n - 2 - i) % n]; });
        var rp = streifen(Fm, -v.rk, 0);
        if (rp.length >= 3 && G.flaeche(rp) >= 1) {
          var r = teilAus(rp, Fm, infoM, -v.rk, 0);
          r.id = 'R'; r.name = 'Rückkantung'; r.art = 'rueck';
          r.kanten.forEach(function (k) { if (k.art === 'vorne') k.art = 'gehrung'; else if (k.art === 'fuge') k.art = 'gerade'; });
          r.gehrung = r.kanten.map(function (k) { return k.art === 'gehrung'; });
          r.punkte = r.punkte.map(function (p) { return P(p.x, p.y - v.sch); });
          r.rohBreite = v.rk; r.rohLaenge = r.schief ? Math.ceil(r.laenge + ZUGABE) : r.laenge;
          r.schnitte = [
            r.schief ? { t: 'Grob kappen', w: txt(r.rohLaenge) + ' mm', d: 'Abschnitt mit Zugabe kappen, die genauen Enden folgen weiter unten.' }
              : { t: 'Kappen 90°', w: txt(r.laenge) + ' mm', d: 'Gleich lang wie die Schürze, beide Enden rechtwinklig.' },
            { t: 'Gehrung 45°', w: txt(v.rk) + ' mm', d: 'Sägeblatt auf 45° neigen, eine Längskante auf Gehrung, die andere gerade. Sichtseite ' + txt(v.rk) + ' mm breit.',
              serie: 'Rückkantung: Gehrung 45°, Sichtseite ' + txt(v.rk) + ' mm' }
          ].concat(endschnitte(r, { unten: 'geraden Kante', oben: 'Gehrungskante' }));
          out.rohteile.push({ id: 'R', name: r.name, laenge: r.rohLaenge, breite: v.rk, bedarf: Math.min(v.B, v.rk + 1 + v.k) });
          out.teile.push(r);
        }
      }
    }

    var lst = G.leiste(einst || {});
    out.leiste = lst.noetig ? { tiefe: lst.tiefe, hoehe: lst.hoehe, laenge: Lf, mitAlterKante: lst.mitAlterKante } : null;
    out.rohteile.forEach(function (r) {
      if (r.laenge > nutz) out.hinweise.push('Teil ' + r.id + ' ist mit ' + txt(r.laenge) + ' mm länger als ein Brett (nutzbar ' + txt(nutz) + ' mm). Es muss aus zwei Stücken gestoßen werden.');
    });
    out.ok = true; out.reihen = ys; out.tiefe = T; out.laenge = Lf; out.F = F; out.winkel = w;
    out.kanten = kantenTexte(formId, info);
    return out;
  }

  /* Verteilt die Teile aller Stufen auf Bretter.
     liste: [{ nr, plan }]. Ein Abschnitt ist ein Stück Brett in voller Breite, aus dem nebeneinander ein oder mehrere Teile kommen.
     Ergebnis: { bretter: [{ nr, abschnitte: [{ laenge, rest, teile: [{ stufe, id, name, laenge, breite }] }], rest }], anzahl, zuLang, wo } */
  function bretter(liste, einst) {
    var v = vorgaben(einst), nutz = v.L - 2 * KOPF, items = [], abschnitte = [], zuLang = [], out = [], wo = {};
    liste.forEach(function (x) {
      if (!x.plan || !x.plan.ok) return;
      x.plan.rohteile.forEach(function (r) { items.push({ stufe: x.nr, id: r.id, name: r.name, laenge: r.laenge, breite: r.breite, bedarf: r.bedarf }); });
    });
    items.sort(function (a, b) { return (b.laenge - a.laenge) || (b.bedarf - a.bedarf) || (a.stufe - b.stufe) || (a.id < b.id ? -1 : 1); });
    items.forEach(function (it) {
      if (it.laenge > nutz) { zuLang.push(it); return; }
      var ziel = null;
      abschnitte.forEach(function (s) {                    // der Abschnitt, in dem am wenigsten Breite übrig bleibt
        if (s.rest + 1e-9 < it.bedarf || s.laenge + 1e-9 < it.laenge) return;
        if (!ziel || s.rest < ziel.rest - 1e-9 || (Math.abs(s.rest - ziel.rest) <= 1e-9 && s.laenge < ziel.laenge)) ziel = s;
      });
      if (!ziel) { ziel = { laenge: it.laenge, rest: v.B, teile: [] }; abschnitte.push(ziel); }
      ziel.teile.push(it); ziel.rest -= it.bedarf;
    });
    abschnitte.forEach(function (s) {
      var b = null;
      for (var i = 0; i < out.length && !b; i++) if (out[i].rest + 1e-9 >= s.laenge) b = out[i];
      if (!b) { b = { nr: out.length + 1, abschnitte: [], rest: nutz }; out.push(b); }
      b.abschnitte.push(s); b.rest -= s.laenge + v.k;
      s.teile.forEach(function (it) { wo[it.stufe + ':' + it.id] = b.nr; });
    });
    out.forEach(function (b) { b.rest = Math.max(0, b.rest); });
    return { bretter: out, anzahl: out.length, zuLang: zuLang, wo: wo, nutz: nutz, breite: v.B, laenge: v.L };
  }

  /* Schnitte, die mit derselben Einstellung der Säge für mehrere Teile gelten. liste: [{ nr, plan }] */
  function serien(liste) {
    var map = {}, out = [];
    liste.forEach(function (x) {
      if (!x.plan || !x.plan.ok) return;
      x.plan.teile.forEach(function (t) {
        t.schnitte.forEach(function (s) {
          if (!s.serie) return;
          if (!map[s.serie]) { map[s.serie] = { text: s.serie, anzahl: 0, stufen: [] }; out.push(map[s.serie]); }
          map[s.serie].anzahl++;
          if (map[s.serie].stufen.indexOf(x.nr) < 0) map[s.serie].stufen.push(x.nr);
        });
      });
    });
    out.sort(function (a, b) { return b.anzahl - a.anzahl || (a.text < b.text ? -1 : 1); });
    return out;
  }

  return { VORGABE: VORGABE, KOPF: KOPF, vorgaben: vorgaben, reihen: reihen, streifen: streifen, plan: plan, bretter: bretter, serien: serien,
    txt: txt, grad: gradTxt, z1: z1 };
});
