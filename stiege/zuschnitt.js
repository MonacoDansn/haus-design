/* Stiege aufmessen: Zuschnittplan. Teilt jede fertige Trittfläche in Reihen aus Parkettbrettern, beschreibt
   jedes Teil und jeden Schnitt für die Tischkreissäge und verteilt die Teile auf die Bretter.
   Braucht geometrie.js, aber keinen Bildschirmzugriff. Alle Längen in Millimeter.
   Die Bretter laufen immer gleich mit der Vorderkante der Stufe, Reihe 1 liegt vorne.
   Das erste Brett ist das Faltbrett: Aus ihm kommen nebeneinander das Vorderbrett, die Schürze und die Rückkantung.
   Jeder Schnitt kostet die Breite des Sägeblatts, ein Gehrungsschnitt mit 45° das 1,41-fache. */
(function (root, factory) {
  var G = root.StiegeGeo || (typeof require === 'function' ? require('./geometrie.js') : null);
  var api = factory(G);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StiegeZuschnitt = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (G) {
  'use strict';

  var VORGABE = { brettBreite: 170, brettLaenge: 1800, blatt: 5, vorderbrett: 0 };
  var MIN_STREIFEN = 30;   // schmäler soll keine Reihe werden
  var RK_MIN = 8;          // schmäler lohnt eine Rückkantung nicht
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
    var k = num(e.blatt, 0); if (!(k > 0 && k <= 10)) k = VORGABE.blatt;
    var fest = num(e.vorderbrett, 0); if (!(fest >= MIN_STREIFEN)) fest = 0;      // 0 = die Seite wählt die Breite selbst
    var sch = Math.max(0, num(e.schuerze, 0));
    return { B: B, L: L, k: k, g: k * Math.SQRT2, fest: Math.min(fest, B), sch: sch, rk: sch > 0 ? Math.max(0, num(e.rueckkantung, 0)) : 0,
      st: Math.max(0, num(e.staerke, 0)) };
  }

  /* Was aus dem Faltbrett wird, wenn das Vorderbrett f breit ist.
     art: flach (keine Schürze), falt (Schürze aus demselben Brett), getrennt (Schürze passt nicht mehr daneben).
     rk: Breite der Rückkantung, rkEigen: sie kommt aus einem eigenen Streifen, rest: was vom Brett übrig bleibt. */
  function faltung(v, f) {
    if (v.sch <= 0) return { art: 'flach', rk: 0, rkEigen: false, rest: Math.max(0, v.B - f) };
    var platz = v.B - f - v.g - v.sch;                    // nach Vorderbrett, Gehrungsschnitt und Schürze
    if (platz < -0.01) return { art: 'getrennt', rk: v.rk, rkEigen: v.rk > 0, rest: Math.max(0, v.B - f - v.g) };
    if (v.rk <= 0) return { art: 'falt', rk: 0, rkEigen: false, rest: Math.max(0, platz) };
    var rk = Math.min(v.rk, platz - v.g);
    if (rk < RK_MIN) return { art: 'falt', rk: v.rk, rkEigen: true, rest: Math.max(0, platz) };
    return { art: 'falt', rk: rk, rkEigen: false, rest: Math.max(0, platz - v.g - rk), gekuerzt: rk < v.rk - 0.25 };
  }

  /* Breite des Vorderbretts, auf allen Stufen gleich. tiefen: größte Tiefe jeder gemessenen Stufe.
     Ohne feste Vorgabe so schmal, dass die Rückkantung ihre gewünschte Breite bekommt, und nur so viel breiter,
     dass jede Stufe, die aus zwei Brettern gehen kann, auch aus zwei Brettern geht. Die Rückkantung wird dann schmäler.
     Sind die meisten Stufen dafür zu tief, bekommen sie zwei gleich breite Reihen, Schürze und Rückkantung eigene Streifen. */
  function vorderbreite(tiefen, v) {
    if (v.fest > 0) return v.fest;
    tiefen = tiefen || [];
    function halb(liste) {                                 // zwei gleich breite Reihen bei der üblichen Tiefe
      var t = liste.slice().sort(function (a, b) { return a - b; });
      return t.length ? Math.min(v.B, Math.round(t[Math.floor((t.length - 1) / 2)] / 2)) : Math.min(v.B, 140);
    }
    var zweiReihig = tiefen.filter(function (x) { return x > v.B + 0.5 && x <= 2 * v.B; });
    if (v.sch <= 0) return halb(zweiReihig);
    var kanten = v.sch + (v.rk > 0 ? 2 * v.g : v.g);
    var voll = Math.floor(v.B - kanten - v.rk), hoch = Math.floor(v.B - kanten - (v.rk > 0 ? Math.min(v.rk, RK_MIN) : 0));
    if (voll < MIN_STREIFEN) return halb(zweiReihig);     // Schürze und Rückkantung brauchen fast das ganze Brett
    var passt = [], zuTief = [];
    tiefen.forEach(function (T) { if (T - v.B <= hoch + 1e-6) passt.push(T); else if (T <= 2 * v.B) zuTief.push(T); });
    if (zuTief.length > passt.length) return halb(zuTief);
    var f = voll;
    passt.forEach(function (T) { f = Math.max(f, Math.ceil(T - v.B - 1e-6)); });
    return f;
  }

  /* Grenzen der Reihen von der Vorderkante (0) bis zur größten Tiefe T. Reihe 1 ist f breit, der Rest wird in gleich
     breite Reihen geteilt. einzeln: Die Stufe darf aus einem einzigen Brett bestehen, wenn sie hineinpasst. */
  function reihen(T, v, f, einzeln) {
    if (einzeln ? T <= v.B + 0.5 : T <= f + 0.5) return [0, T];
    var rest = T - f, m = Math.ceil(rest / v.B - 1e-9), y = [0], j;
    if (rest / m < MIN_STREIFEN) {                       // sonst bliebe hinten nur ein Splitter: alle Reihen gleich breit
      for (j = 1; j <= m; j++) y.push(Math.round(T * j / (m + 1)));
      y.push(T);
      return y;
    }
    y.push(f);
    for (j = 1; j < m; j++) y.push(f + Math.round(rest * j / m));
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
    var S = [], vor = worte.vor || '';
    if (!t.schief) return S;
    t.kanten.forEach(function (k) {
      if (!k.schnitt || k.schnitt === 'parallel') return;
      var wo = k.art === 'hinten' ? 'hinten' : k.dy > 0 ? 'rechts' : 'links', pkt = 'Punkt ' + (k.a + 1) + ' nach Punkt ' + (k.b + 1);
      if (k.schnitt === 'quer') {
        S.push({ t: vor + 'Ende ' + wo + ' 90°', w: '', d: 'Gerader Schnitt am Queranschlag, von ' + pkt + '.' });
      } else if (k.schnitt === 'winkel') {
        S.push({ t: vor + 'Winkelschnitt ' + wo, w: gradTxt(90 - k.neigung), d: 'Queranschlag auf ' + gradTxt(90 - k.neigung) + ' stellen, Schnitt von ' + pkt +
          '. Auf ' + txt(Math.abs(k.dy)) + ' mm Breite läuft er um ' + txt(Math.abs(k.dx)) + ' mm schräg, an der ' + (k.dx > 0 ? worte.oben : worte.unten) + ' ist das Teil hier länger.' });
      } else {
        S.push({ t: vor + 'Schrägschnitt ' + wo, w: gradTxt(k.neigung), d: 'Von ' + pkt + ' anreißen und am Riss schneiden, mit Keilschablone oder Führungsschiene. Der Schnitt läuft ' +
          gradTxt(k.neigung) + ' schräg zur Brettkante.' });
      }
    });
    return S;
  }

  /* Maße eines Bretts der Trittfläche: Breite, auf die es geschnitten wird, und Rohlänge. */
  function rohmasse(t) {
    var oben = false, par = false;
    t.kanten.forEach(function (k) {
      if (k.art === 'fuge' && t.lokal[k.a].y > t.hoehe - 1e-6 && t.lokal[k.b].y > t.hoehe - 1e-6) oben = true;
      if (k.schnitt === 'parallel') par = true;
    });
    t.ziel = oben ? t.hoehe : par ? t.breite : null;       // null: die hintere Kante entsteht erst durch einen Schrägschnitt
    t.fugeOben = oben;
    t.rohBreite = t.ziel !== null ? t.ziel : t.breite;
    t.rohLaenge = t.schief ? Math.ceil(t.laenge + ZUGABE) : t.laenge;
  }

  /* Schnittfolge für ein Brett der Trittfläche, das allein aus seinem Brett kommt. gehrung: Vorderkante auf Gehrung. */
  function schnitteTritt(t, v, gehrung) {
    var S = [], ziel = t.ziel;
    if (!t.schief) S.push({ t: 'Kappen 90°', w: txt(t.laenge) + ' mm', d: 'Kopfende gerade anschneiden, dann auf Länge kappen. Beide Enden rechtwinklig.' });
    else S.push({ t: 'Grob kappen', w: txt(t.rohLaenge) + ' mm', d: 'Abschnitt mit Zugabe vom Brett kappen, die genauen Enden folgen weiter unten.' });
    if (gehrung) {
      if (ziel !== null) {
        S.push({ t: 'Nase weg', w: '', d: 'Gerader Längsschnitt am Parallelanschlag, nur die Nase fällt ab. Diese Kante wird die ' + (t.fugeOben ? 'Leimfuge zum nächsten Brett' : 'Hinterkante') + '.', serie: 'Nase abschneiden' });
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

  /* Schnittfolge für das Faltbrett: Vorderbrett A, Schürze S und (wenn Platz ist) Rückkantung R nebeneinander aus einem Brett. */
  function schnitteFaltbrett(A, S0, R, v, fa) {
    var S = [], gerade = !A.schief && !(R && R.schief), f = A.rohBreite, mitR = !!R;
    var lang = Math.max(A.rohLaenge, S0.rohLaenge, R ? R.rohLaenge : 0);
    if (gerade) S.push({ t: 'Kappen 90°', w: txt(A.laenge) + ' mm', d: 'Kopfende gerade anschneiden, dann das ganze Brettstück auf Länge kappen. So werden Vorderbrett, Schürze' + (mitR ? ' und Rückkantung' : '') + ' von selbst gleich lang.' });
    else S.push({ t: 'Grob kappen', w: txt(lang) + ' mm', d: 'Brettstück mit Zugabe kappen. Die genauen Enden schneidest du nach dem Auftrennen an jedem Teil einzeln, sie stehen weiter unten.' });
    S.push({ t: 'Nase weg', w: txt(v.B) + ' mm', d: 'Gerader Längsschnitt am Parallelanschlag, nur die Nase fällt ab. Diese Kante wird die ' + (A.fugeOben ? 'Leimfuge zum nächsten Brett' : 'Hinterkante') + '.', serie: 'Nase abschneiden' });
    S.push({ t: 'Gehrung 45°: Vorderbrett A', w: txt(f) + ' mm', d: 'Sägeblatt auf 45° neigen und das Vorderbrett abtrennen. Seine Sichtseite ist ' + txt(f) + ' mm breit, die lange Seite der Gehrung liegt an der Sichtseite. Der Schnitt kostet rund ' + txt(v.g) + ' mm.',
      serie: 'Vorderbrett: Gehrung 45°, Sichtseite ' + txt(f) + ' mm' });
    S.push({ t: 'Gegengehrung am Rest', w: '', d: 'Am Reststück die frische Kante in die andere Richtung auf 45° nachschneiden, so knapp wie möglich. Auch hier liegt die lange Seite an der Sichtseite.' });
    if (v.rk > 0) {
      S.push({ t: 'Gehrung 45°: Schürze S', w: txt(v.sch) + ' mm', d: 'Die Schürze abtrennen. Ihre Sichtseite ist ' + txt(v.sch) + ' mm breit, beide Längskanten haben jetzt eine Gehrung.',
        serie: 'Schürze: Gehrung 45°, Sichtseite ' + txt(v.sch) + ' mm' });
      if (mitR) {
        S.push({ t: 'Gegengehrung: Rückkantung R', w: 'ca. ' + txt(R.rohBreite) + ' mm', d: 'Am letzten Reststück die Kante auf 45° nachschneiden. Was bleibt, ist die Rückkantung, etwa ' + txt(R.rohBreite) + ' mm breit.' +
          (fa.rest > v.k + 1 ? ' Danach gerade auf dieses Maß besäumen (Sägeblatt wieder auf 90°), es bleiben rund ' + txt(fa.rest - v.k) + ' mm Rest.' : ' Die hintere Kante bleibt, wie sie ist: Auf einen Millimeter kommt es dort nicht an.') });
      }
    } else {
      S.push({ t: 'Längs gerade: Schürze S', w: txt(v.sch) + ' mm', d: 'Sägeblatt wieder auf 90°. Die Schürze auf ' + txt(v.sch) + ' mm Sichtseite abtrennen, ihre untere Kante bleibt gerade.', serie: 'Schürze: gerade auf ' + txt(v.sch) + ' mm' });
    }
    if (!gerade) {
      if (A.schief) S = S.concat(endschnitte(A, { unten: 'Vorderkante', oben: 'Hinterkante', vor: 'A: ' }));
      else S.push({ t: 'A: Kappen 90°', w: txt(A.laenge) + ' mm', d: 'Vorderbrett auf Länge, beide Enden rechtwinklig.' });
    }
    if (!gerade) S.push({ t: 'S: Kappen 90°', w: txt(S0.laenge) + ' mm', d: 'Schürze so lang wie die Vorderkante des Vorderbretts, beide Enden rechtwinklig.' });
    S = S.concat(S0.zusatz);
    if (!gerade && mitR) {
      if (R.schief) S = S.concat(endschnitte(R, { unten: 'geraden Kante', oben: 'Gehrungskante', vor: 'R: ' }));
      else S.push({ t: 'R: Kappen 90°', w: txt(R.laenge) + ' mm', d: 'Rückkantung auf Länge, beide Enden rechtwinklig.' });
    }
    return S;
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
     F: fertige Trittfläche (lokal, Vorderkante auf der x-Achse), info: G.fertig().kanten, einst: Einstellungen,
     opt.f: Breite des Vorderbretts, für alle Stufen gemeinsam bestimmt (vorderbreite). Ohne Angabe gilt nur diese Stufe.
     Ergebnis: { ok, grund, reihen, tiefe, laenge, f, faltung, teile, bretter, leiste, kanten, rohteile, hinweise }
     teile[i]: { id, name, art: tritt | schuerze | rueck, punkte (Lage in der Stufe, Schürze und Rückkantung abgewickelt darunter),
       lokal (Maße am Teil ab seiner Ecke unten links), kanten, winkel, laenge, breite, rechteck, rohLaenge, rohBreite }
     bretter[i]: ein Stück Brett in voller Breite mit dem, was daraus wird:
       { titel, teile: [id], laenge, segmente: [{ art: teil | schnitt | rest, id, breite, gehrung, links, rechts }], schnitte: [{ t, w, d }] } */
  function plan(formId, F, info, einst, opt) {
    var v = vorgaben(einst), out = { ok: false, teile: [], bretter: [], rohteile: [], hinweise: [], kanten: [] };
    if (!F || F.length < 3 || !(G.flaeche(F) > 0) || !G.konvex(F)) {
      out.grund = 'Die Form dieser Stufe hat eine einspringende Ecke. Dafür gibt es keinen Zuschnittplan, bitte die Maße prüfen.';
      return out;
    }
    info = info || [];
    var T = -Infinity, n = F.length, nutz = v.L - 2 * KOPF;
    F.forEach(function (p) { T = Math.max(T, p.y); });
    if (Math.abs(T - Math.round(T)) < 1e-6) T = Math.round(T);
    var f = (opt && opt.f > 0) ? Math.min(opt.f, v.B) : vorderbreite([T], v);
    var ys = reihen(T, v, f, faltung(v, f).art !== 'falt'), tritt = [];
    for (var j = 0; j < ys.length - 1; j++) {
      var poly = streifen(F, ys[j], ys[j + 1]);
      if (poly.length < 3 || G.flaeche(poly) < 1) continue;
      var t = teilAus(poly, F, info, ys[j], ys[j + 1]);
      t.art = 'tritt'; t.reihe = j + 1;
      rohmasse(t);
      tritt.push(t);
    }
    var fa = faltung(v, ys[1] - ys[0]);                    // gilt für die wirkliche Breite der ersten Reihe
    tritt.forEach(function (t, i) {
      t.id = String.fromCharCode(65 + i);
      t.name = tritt.length === 1 ? 'Trittbrett' : i === 0 ? 'Vorderbrett' : i === tritt.length - 1 ? 'Hinterbrett' : 'Mittelbrett' + (tritt.length > 3 ? ' ' + i : '');
      t.gehrung = t.kanten.map(function (k) { return i === 0 && v.sch > 0 && k.art === 'vorne'; });
      out.teile.push(t);
    });

    var Lf = F[1].x, w = G.winkel(F), s = null, r = null, A = tritt[0];
    if (v.sch > 0) {
      var sp = [P(0, -v.sch), P(Lf, -v.sch), P(Lf, 0), P(0, 0)];
      s = { id: 'S', name: 'Schürze', art: 'schuerze', punkte: sp, lokal: sp.map(function (p) { return P(p.x, p.y + v.sch); }), winkel: [90, 90, 90, 90],
        y0: -v.sch, y1: 0, hoehe: v.sch, laenge: Lf, breite: v.sch, unten: Lf, oben: Lf, schief: false, rechteck: true, rohLaenge: Lf, rohBreite: v.sch,
        gehrung: [fa.rk > 0, false, true, false], zusatz: [] };
      s.kanten = sp.map(function (a, i) {
        var b = sp[(i + 1) % 4];
        return { a: i, b: (i + 1) % 4, art: i % 2 ? 'ende' : (i === 0 && fa.rk <= 0 ? 'gerade' : 'gehrung'), laenge: G.dist(a, b), neigung: i % 2 ? 90 : 0, dx: b.x - a.x, dy: b.y - a.y, schnitt: null };
      });
      [[0, 'links'], [1, 'rechts']].forEach(function (e) {
        if (w[e[0]] < 87) s.zusatz.push({ t: 'S: Hinterschnitt ' + e[1], w: gradTxt(90 - w[e[0]]), d: 'Die Wand läuft hier schräg nach innen. Sägeblatt um diesen Winkel neigen und das Ende der Schürze so kappen, dass die Sichtseite ihre Länge behält und die Rückseite kürzer wird. Sonst stößt die Schürze innen an die Wand.' });
      });
      out.teile.push(s);
      if (fa.rk > 0) {
        // Die Rückkantung liegt unter dem vorderen Rand der Trittfläche. Gezeichnet wird sie mit der Sichtseite nach oben:
        // gespiegelt, die Gehrungskante oben, in der Abwicklung unter der Schürze.
        var spiegel = function (p) { return P(p.x, -p.y); };
        var Fm = F.map(spiegel).reverse(), infoM = Fm.map(function (_, i) { return info[(2 * n - 2 - i) % n]; });
        var rp = streifen(Fm, -fa.rk, 0);
        if (rp.length >= 3 && G.flaeche(rp) >= 1) {
          r = teilAus(rp, Fm, infoM, -fa.rk, 0);
          r.id = 'R'; r.name = 'Rückkantung'; r.art = 'rueck';
          r.kanten.forEach(function (k) { if (k.art === 'vorne') k.art = 'gehrung'; else if (k.art === 'fuge') k.art = 'gerade'; });
          r.gehrung = r.kanten.map(function (k) { return k.art === 'gehrung'; });
          r.punkte = r.punkte.map(function (p) { return P(p.x, p.y - v.sch); });
          r.rohBreite = fa.rk; r.rohLaenge = r.schief ? Math.ceil(r.laenge + ZUGABE) : r.laenge;
          out.teile.push(r);
        }
      }
    }

    // ---------- Bretter: was aus welchem Stück Brett geschnitten wird ----------
    function teilSeg(t, links, rechts) { return { art: 'teil', id: t.id, breite: t.rohBreite, links: !!links, rechts: !!rechts }; }
    function brett(titel, teile, segmente, schnitte, bedarf) {
      var lang = 0;
      teile.forEach(function (t) { lang = Math.max(lang, t.rohLaenge); });
      var b = { titel: titel, teile: teile.map(function (t) { return t.id; }), laenge: lang, segmente: segmente, schnitte: schnitte };
      out.bretter.push(b);
      out.rohteile.push({ id: b.teile.join('+'), name: titel, laenge: lang, breite: Math.min(v.B, bedarf), bedarf: Math.min(v.B, bedarf) });
      if (lang > nutz) out.hinweise.push(titel + ' (' + b.teile.join(', ') + ') ist mit ' + txt(lang) + ' mm länger als ein Brett (nutzbar ' + txt(nutz) + ' mm). Es muss aus zwei Stücken gestoßen werden.');
    }
    /* Bringt die Stücke auf die Brettbreite: Ein Schnitt am Brettrand nimmt nur weg, was noch da ist, was übrig bleibt, ist Rest. */
    function restSeg(seg) {
      var summe = 0, out2 = [];
      seg.forEach(function (x) {
        if (x.art === 'schnitt') x.breite = Math.min(x.breite, v.B - summe);
        if (x.breite <= 0.01) return;
        summe += x.breite; out2.push(x);
      });
      if (v.B - summe > 0.5) out2.push({ art: 'rest', breite: v.B - summe });
      return out2;
    }
    var faltR = (fa.art === 'falt' && r && !fa.rkEigen) ? r : null, eigen = [];
    if (fa.art === 'falt') {
      var seg = [teilSeg(A, false, true), { art: 'schnitt', breite: v.g, gehrung: true }, teilSeg(s, true, fa.rk > 0)];
      if (faltR) { seg.push({ art: 'schnitt', breite: v.g, gehrung: true }); seg.push(teilSeg(faltR, true, false)); }
      else if (fa.rk > 0) seg.push({ art: 'schnitt', breite: v.g, gehrung: true });
      else if (fa.rest > 0.5) seg.push({ art: 'schnitt', breite: Math.min(v.k, fa.rest), gehrung: false });
      if (faltR && fa.rest > v.k + 1) seg.push({ art: 'schnitt', breite: v.k, gehrung: false });
      brett('Faltbrett', [A, s].concat(faltR ? [faltR] : []), restSeg(seg), schnitteFaltbrett(A, s, faltR, v, fa), v.B);
      if (r && !faltR) eigen.push(r);
    } else {
      var gehr = v.sch > 0, voll = A.rohBreite >= v.B - 0.5;
      brett(A.name, [A], restSeg([teilSeg(A, false, gehr)].concat(voll ? [] : [{ art: 'schnitt', breite: gehr ? v.g : v.k, gehrung: gehr }])),
        schnitteTritt(A, v, gehr), voll ? v.B : A.rohBreite + (gehr ? v.g : v.k));
      if (s) eigen.push(s);
      if (r) eigen.push(r);
    }
    tritt.slice(1).forEach(function (t) {
      var voll = t.rohBreite >= v.B - 0.5;
      brett(t.name, [t], restSeg([teilSeg(t, false, false)].concat(voll ? [] : [{ art: 'schnitt', breite: Math.min(v.k, v.B - t.rohBreite), gehrung: false }])),
        schnitteTritt(t, v, false), voll ? v.B : t.rohBreite + v.k);
    });
    eigen.forEach(function (t) {                           // Schürze oder Rückkantung aus einem eigenen Streifen
      var beide = t.art === 'schuerze' && fa.rk > 0, S = [];
      S.push(t.schief ? { t: 'Grob kappen', w: txt(t.rohLaenge) + ' mm', d: 'Streifen mit Zugabe kappen, die genauen Enden folgen weiter unten.' }
        : { t: 'Kappen 90°', w: txt(t.laenge) + ' mm', d: 'So lang wie die Vorderkante des Vorderbretts, beide Enden rechtwinklig.' });
      S.push({ t: 'Gehrung 45°', w: txt(t.rohBreite) + ' mm', d: 'Sägeblatt auf 45° neigen. ' + (beide ? 'Beide Längskanten auf Gehrung' : 'Eine Längskante auf Gehrung, die andere gerade') +
        ', Sichtseite ' + txt(t.rohBreite) + ' mm breit, die lange Seite der Gehrung an der Sichtseite.', serie: t.name + ': Gehrung 45°, Sichtseite ' + txt(t.rohBreite) + ' mm' });
      if (t.art === 'schuerze') S = S.concat(t.zusatz); else S = S.concat(endschnitte(t, { unten: 'geraden Kante', oben: 'Gehrungskante' }));
      var bedarf = t.rohBreite + 1 + (beide ? v.g : v.k);
      brett(t.name + ' aus eigenem Streifen', [t], restSeg([teilSeg(t, true, beide), { art: 'schnitt', breite: beide ? v.g : v.k, gehrung: beide }]), S, bedarf);
    });

    if (fa.art === 'falt' && faltR && fa.gekuerzt) {
      out.hinweise.push('Die Rückkantung wird etwa ' + txt(fa.rk) + ' mm breit statt ' + txt(v.rk) + ' mm: Mehr bleibt vom Faltbrett nicht, wenn das Vorderbrett ' + txt(A.rohBreite) + ' mm breit ist und die Schnitte abgezogen sind. Stell die Rückkantung beim Stufenprofil auf ' + Math.floor(fa.rk) + ', dann zeigen auch die Zeichnungen weiter unten dieses Maß.');
    }
    if (fa.art === 'falt' && r && fa.rkEigen) out.hinweise.push('Für die Rückkantung bleibt neben Vorderbrett und Schürze kein Platz im Faltbrett, sie kommt aus einem eigenen Streifen.');
    if (fa.art === 'getrennt') out.hinweise.push('Das Vorderbrett ist mit ' + txt(A.rohBreite) + ' mm so breit, dass die Schürze nicht mehr aus demselben Brett kommt. Schürze' + (r ? ' und Rückkantung kommen' : ' kommt') + ' aus eigenen Streifen.');

    var lst = G.leiste(einst || {});
    out.leiste = lst.noetig ? { tiefe: lst.tiefe, hoehe: lst.hoehe, laenge: Lf, mitAlterKante: lst.mitAlterKante } : null;
    out.ok = true; out.reihen = ys; out.tiefe = T; out.laenge = Lf; out.F = F; out.winkel = w; out.f = ys[1] - ys[0]; out.faltung = fa; out.v = v;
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
      x.plan.bretter.forEach(function (b) {
        b.schnitte.forEach(function (s) {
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

  return { VORGABE: VORGABE, KOPF: KOPF, vorgaben: vorgaben, faltung: faltung, vorderbreite: vorderbreite, reihen: reihen, streifen: streifen,
    kantenTexte: kantenTexte, plan: plan, bretter: bretter, serien: serien,
    txt: txt, grad: gradTxt, z1: z1 };
});
