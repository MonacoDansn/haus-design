/* Stiege aufmessen: Bauplan für den Zuschnitt. Zeichnet den Zusammenbau jeder Stufe und jedes Teil,
   listet die Schnitte der Reihe nach und merkt sich am Gerät, welche schon erledigt sind.
   Braucht geometrie.js und zuschnitt.js. Die Zeichnungen und der Text entstehen ohne Bildschirmzugriff. */
(function (root, factory) {
  var G = root.StiegeGeo || (typeof require === 'function' ? require('./geometrie.js') : null);
  var ZS = root.StiegeZuschnitt || (typeof require === 'function' ? require('./zuschnitt.js') : null);
  var api = factory(root, G, ZS);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StiegeBauplan = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, G, ZS) {
  'use strict';

  var HAKEN = 'stiege-bauplan-erledigt';
  function n1(v) { return String(Math.round(v * 10) / 10); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pfad(pts) { return pts.map(function (p) { return n1(p.x) + ',' + n1(p.y); }).join(' '); }
  function zw(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
  function plus(p, v, k) { return { x: p.x + v.x * k, y: p.y + v.y * k }; }
  function einheit(a, b) { var l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; }
  function mitte(pts) { var x = 0, y = 0; pts.forEach(function (p) { x += p.x; y += p.y; }); return { x: x / pts.length, y: y / pts.length }; }
  /* Schwerpunkt der Fläche, damit die Kennung auch in Keilen im Teil sitzt. */
  function schwerpunkt(pts) {
    var a = 0, x = 0, y = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length], k = p.x * q.y - q.x * p.y;
      a += k; x += (p.x + q.x) * k; y += (p.y + q.y) * k;
    }
    return Math.abs(a) < 1e-9 ? mitte(pts) : { x: x / (3 * a), y: y / (3 * a) };
  }
  /* Normale der Strecke a-b, die vom Punkt c weg zeigt. */
  function aussen(a, b, c) {
    var d = einheit(a, b), n = { x: d.y, y: -d.x }, m = zw(a, b, 0.5);
    if (n.x * (m.x - c.x) + n.y * (m.y - c.y) < 0) n = { x: -n.x, y: -n.y };
    return n;
  }
  function eckeAussen(S, i, c) {
    var n = S.length, a = aussen(S[(i - 1 + n) % n], S[i], c), b = aussen(S[i], S[(i + 1) % n], c);
    var v = { x: a.x + b.x, y: a.y + b.y }, l = Math.hypot(v.x, v.y);
    return l < 0.2 ? b : { x: v.x / l, y: v.y / l };
  }
  /* So weit innen steht die Winkelzahl, damit sie auch in spitzen Ecken zwischen den Kanten Platz hat. */
  function winkelAbstand(grad) { return Math.max(22, Math.min(64, 11 / Math.sin(Math.max(grad, 4) * Math.PI / 360))); }
  /* Schiebt Beschriftungen auseinander, die sich überdecken würden. */
  function entzerren(pos, abst) {
    for (var lauf = 0; lauf < 8; lauf++) {
      for (var a = 0; a < pos.length; a++) for (var b = a + 1; b < pos.length; b++) {
        var dx = pos[b].x - pos[a].x, dy = pos[b].y - pos[a].y;
        if (Math.abs(dx) >= 34 || Math.abs(dy) >= abst) continue;
        var schub = (abst - Math.abs(dy)) / 2, r = dy >= 0 ? 1 : -1;
        pos[a].y -= r * schub; pos[b].y += r * schub;
      }
    }
    return pos;
  }
  function text(x, y, inhalt, klasse, extra) {
    return '<text x="' + n1(x) + '" y="' + n1(y) + '" class="' + klasse + '"' + (extra || '') + '>' + esc(inhalt) + '</text>';
  }
  var MITTIG = ' text-anchor="middle" dominant-baseline="central"';

  /* Passt Punkte (mm, y nach oben) in die Breite W ein. minH: flache Teile werden in der Höhe überzeichnet. */
  function einpassen(pts, W, pad, maxH, minH) {
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach(function (p) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
    var bw = Math.max(maxX - minX, 1), bh = Math.max(maxY - minY, 1), frei = W - pad.l - pad.r;
    var sx = Math.min(frei / bw, maxH / bh), sy = sx;
    if (minH && bh * sy < minH) sy = minH / bh;
    var ox = pad.l + (frei - bw * sx) / 2;
    return { W: W, H: bh * sy + pad.t + pad.b, sx: sx, sy: sy, verzerrt: sy > sx * 1.02,
      T: function (p) { return { x: ox + (p.x - minX) * sx, y: pad.t + (maxY - p.y) * sy }; } };
  }

  /* Zusammenbau einer Stufe von oben: Reihen der Trittfläche, darunter abgewickelt Schürze und Rückkantung. */
  function zusammenbau(plan, opt) {
    opt = opt || {};
    var W = opt.W || 360, alle = [], o = [];
    plan.teile.forEach(function (t) { t.punkte.forEach(function (p) { alle.push(p); }); });
    var R = einpassen(alle, W, { l: 12, r: 58, t: 26, b: 26 }, opt.maxH || 300, 0);
    var F = plan.F.map(R.T), CF = mitte(F), rechts = -Infinity;
    alle.forEach(function (p) { rechts = Math.max(rechts, R.T(p).x); });
    o.push('<svg class="bp-bild" viewBox="0 0 ' + W + ' ' + n1(R.H) + '" role="img" aria-label="Zusammenbau der Stufe aus ihren Teilen">');
    var marken = [], zweite = false;
    plan.teile.forEach(function (t) {
      var S = t.punkte.map(R.T), c = schwerpunkt(S), oben = Infinity, unten = -Infinity;
      S.forEach(function (p) { oben = Math.min(oben, p.y); unten = Math.max(unten, p.y); });
      o.push('<polygon class="bp-fl bp-' + t.art + (t.art === 'tritt' && zweite ? ' bp-zwei' : '') + '" points="' + pfad(S) + '"/>');
      if (t.art === 'tritt') zweite = !zweite;
      marken.push({ t: t, c: c, y: (oben + unten) / 2, hoch: unten - oben });
    });
    plan.teile.forEach(function (t) {
      var S = t.punkte.map(R.T);
      t.kanten.forEach(function (k, i) {
        if (!t.gehrung[i] || t.art === 'rueck' || (t.art === 'schuerze' && i === 2)) return;   // jede Gehrungslinie nur einmal zeichnen
        o.push('<line class="bp-geh" x1="' + n1(S[k.a].x) + '" y1="' + n1(S[k.a].y) + '" x2="' + n1(S[k.b].x) + '" y2="' + n1(S[k.b].y) + '"/>');
      });
    });
    o.push('<polygon class="bp-kontur" points="' + pfad(F) + '"/>');

    // Winkel der Trittfläche, wo sie vom rechten Winkel abweichen
    var wz = [];
    plan.winkel.forEach(function (w, i) {
      if (Math.abs(w - 90) < 0.05) return;
      var p = plus(F[i], eckeAussen(F, i, CF), -winkelAbstand(w));
      wz.push({ x: p.x, y: p.y, txt: ZS.grad(w) });
    });
    entzerren(wz, 12).forEach(function (p) { o.push(text(p.x, p.y, p.txt, 'bp-winkel', MITTIG)); });
    // Kennung in jedem Teil, schmale Streifen bekommen sie nur am Rand
    marken.forEach(function (m) {
      if (m.hoch < 17) return;
      o.push('<circle class="bp-idk" cx="' + n1(m.c.x) + '" cy="' + n1(m.c.y) + '" r="9"/>' + text(m.c.x, m.c.y, m.t.id, 'bp-idt', MITTIG));
    });
    // Rechts: Kennung und Breite jeder Reihe, bei Bedarf auseinandergeschoben
    var zeilen = marken.map(function (m) { return { y: m.y, txt: m.t.id + ' ' + ZS.txt(m.t.art === 'tritt' ? m.t.hoehe : m.t.breite) }; });
    zeilen.sort(function (a, b) { return a.y - b.y; });
    for (var lauf = 0; lauf < 6; lauf++) {
      for (var i = 1; i < zeilen.length; i++) {
        var d = zeilen[i].y - zeilen[i - 1].y;
        if (d < 13) { zeilen[i - 1].y -= (13 - d) / 2; zeilen[i].y += (13 - d) / 2; }
      }
    }
    zeilen.forEach(function (z) { o.push(text(rechts + 8, z.y, z.txt, 'bp-txt bp-fett', ' dominant-baseline="central"')); });
    // Oben die Hinterkante, unten die Vorderkante
    plan.kanten.forEach(function (k) {
      var A = F[k.k], B = F[(k.k + 1) % F.length];
      if (k.art !== 'hinten' || Math.hypot(B.x - A.x, B.y - A.y) < 60) return;
      var p = plus(zw(A, B, 0.5), aussen(A, B, CF), 11);
      o.push(text(p.x, p.y, 'hinten ' + ZS.txt(G.dist(plan.F[k.k], plan.F[(k.k + 1) % plan.F.length])), 'bp-txt', MITTIG));
    });
    var v0 = R.T(plan.F[0]), v1 = R.T(plan.F[1]);
    o.push(text((v0.x + v1.x) / 2, R.H - 10, 'Vorderkante ' + ZS.txt(plan.laenge), 'bp-txt bp-fett', MITTIG));
    o.push('</svg>');
    return o.join('');
  }

  /* Ein einzelnes Teil mit der Sichtseite nach oben: Längen aller Kanten, Winkel, nummerierte Punkte. */
  function teilbild(t, opt) {
    opt = opt || {};
    var W = opt.W || 340, R = einpassen(t.lokal, W, { l: 34, r: 34, t: 28, b: 42 }, 190, 46);
    var S = t.lokal.map(R.T), C = mitte(S), n = S.length, o = [], wz = [];
    o.push('<svg class="bp-bild bp-teilbild" viewBox="0 0 ' + W + ' ' + n1(R.H) + '" role="img" aria-label="Teil ' + esc(t.id) + ' mit Maßen">');
    o.push('<polygon class="bp-fl bp-' + t.art + '" points="' + pfad(S) + '"/>');
    o.push('<polygon class="bp-kontur" points="' + pfad(S) + '"/>');
    t.kanten.forEach(function (k, i) {
      var A = S[k.a], B = S[k.b], lang = Math.hypot(B.x - A.x, B.y - A.y), nr = aussen(A, B, C), m = zw(A, B, 0.5);
      if (t.gehrung[i]) o.push('<line class="bp-geh2" x1="' + n1(A.x) + '" y1="' + n1(A.y) + '" x2="' + n1(B.x) + '" y2="' + n1(B.y) + '"/>');
      if (lang < 26) return;
      var p = plus(m, nr, 11), anker = Math.abs(nr.x) > 0.8 ? (nr.x > 0 ? 'start' : 'end') : 'middle';
      if (anker !== 'middle') p = plus(m, nr, 6);
      o.push(text(p.x, p.y, ZS.txt(k.laenge) + (t.gehrung[i] ? ' Gehrung' : ''), 'bp-txt', ' text-anchor="' + anker + '" dominant-baseline="central"'));
    });
    for (var e = 0; e < n; e++) {
      var ea = eckeAussen(S, e, C), np = plus(S[e], ea, 11);
      o.push('<circle class="bp-nrk" cx="' + n1(np.x) + '" cy="' + n1(np.y) + '" r="7"/>' + text(np.x, np.y, String(e + 1), 'bp-nr', MITTIG));
      if (Math.abs(t.winkel[e] - 90) >= 0.05) {
        var wp = plus(S[e], ea, -winkelAbstand(t.winkel[e]));
        wz.push({ x: wp.x, y: wp.y, txt: ZS.grad(t.winkel[e]) });
      }
    }
    entzerren(wz, 12).forEach(function (p) { o.push(text(p.x, p.y, p.txt, 'bp-winkel', MITTIG)); });
    if (R.verzerrt) o.push(text(W / 2, R.H - 7, 'Höhe überzeichnet, die Zahlen gelten', 'bp-txt bp-leise', MITTIG));
    o.push('</svg>');
    return o.join('');
  }

  function schluessel(nr, t, i, s) { return nr + '|' + t.id + '|' + i + '|' + s.t + '|' + s.w; }

  /* Hauptmaße eines Teils: Rechteck als Länge × Breite, Teile mit schrägen Enden mit beiden Längskanten. */
  function massText(t) {
    if (t.rechteck) return ZS.txt(t.laenge) + ' × ' + ZS.txt(t.breite) + ' mm';
    if (t.unten > 0 && t.oben > 0) {
      return (t.art === 'rueck' ? 'Gehrungskante ' + ZS.txt(t.oben) + ' · gerade Kante ' + ZS.txt(t.unten) : 'vorne ' + ZS.txt(t.unten) + ' · hinten ' + ZS.txt(t.oben)) +
        ' · breit ' + ZS.txt(t.breite) + ' mm';
    }
    return 'Rohteil ' + ZS.txt(t.rohLaenge) + ' × ' + ZS.txt(t.rohBreite) + ' mm';
  }

  function teilHtml(st, t, wo, haken) {
    var h = '<section class="bp-teil"><h4><span class="bp-id">' + esc(t.id) + '</span><span class="bp-name">' + esc(t.name) + '</span>' +
      '<span class="bp-mass">' + massText(t) + '</span>' +
      (wo ? '<small>aus Brett ' + wo + '</small>' : '') + '</h4>';
    if (!t.rechteck) {
      h += teilbild(t, {});
      h += '<table class="bp-punkte"><thead><tr><th>Punkt</th>' + t.lokal.map(function (_, i) { return '<th class="r">' + (i + 1) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        '<tr><td>X</td>' + t.lokal.map(function (p) { return '<td class="r">' + ZS.txt(p.x) + '</td>'; }).join('') + '</tr>' +
        '<tr><td>Y</td>' + t.lokal.map(function (p) { return '<td class="r">' + ZS.txt(p.y) + '</td>'; }).join('') + '</tr></tbody></table>' +
        '<p class="klein">X ab dem linken Ende des Rohteils, Y ab der ' + (t.art === 'rueck' ? 'geraden Kante. Die Gehrungskante liegt oben, die Sichtseite schaut zu dir' : 'vorderen Kante des Teils. Sichtseite oben') + '.</p>';
    }
    h += '<ol class="bp-schnitte">' + t.schnitte.map(function (s, i) {
      var key = schluessel(st.nr, t, i, s), an = !!haken[key];
      return '<li><button type="button" class="bp-schnitt' + (an ? ' erledigt' : '') + '" data-haken="' + esc(key) + '" aria-pressed="' + (an ? 'true' : 'false') + '">' +
        '<span class="nr">' + (i + 1) + '</span><span class="t">' + esc(s.t) + '</span><span class="w">' + esc(s.w) + '</span><span class="d">' + esc(s.d) + '</span></button></li>';
    }).join('') + '</ol></section>';
    return h;
  }

  /* Bauplan einer Stufe. st: { nr, name, form, status, statusText, notiz, maxAbw, kontrolle, plan } */
  function stufeHtml(st, br, haken) {
    var p = st.plan, h = '<article class="karte bp-stufe ' + esc(st.status || '') + '"><header><h3>Stufe ' + st.nr + ' <small>' + esc(st.name || '') + '</small></h3>';
    if (!p) return h + '</header><p class="leerHinweis">Diese Stufe ist noch nicht vollständig gemessen (' + esc(st.statusText || 'offen') + '). Der Bauplan erscheint, sobald alle Pflichtmaße eingetragen sind.</p></article>';
    if (!p.ok) return h + '</header><p class="schlecht">' + esc(p.grund) + '</p></article>';
    var tritt = p.teile.filter(function (t) { return t.art === 'tritt'; });
    h += '<p>Trittfläche fertig <b>' + ZS.txt(p.laenge) + ' × ' + ZS.txt(p.tiefe) + ' mm</b>, ' + tritt.length + (tritt.length === 1 ? ' Reihe' : ' Reihen') + ', ' + p.teile.length + ' Teile aus Parkett.</p></header>';
    h += '<ul class="bp-kanten">' + p.kanten.map(function (k) {
      return '<li class="' + (k.gerade ? 'gerade' : 'winkel') + '"><b>' + esc(k.name) + ':</b> ' + esc(k.schnitt) + ', ' + esc(k.fuge) + '</li>';
    }).join('') + '</ul>';
    var eng = Infinity;
    p.kanten.forEach(function (k) { if (k.art === 'wand') eng = Math.min(eng, k.fugeMin); });
    if (st.status === 'schlecht') h += '<p class="schlecht">Die Kontrolle dieser Stufe weicht stark ab. Vor dem Zuschnitt nachmessen.</p>';
    else if (st.kontrolle && isFinite(eng) && st.maxAbw > eng + 0.05) h += '<p class="pruefen">Die Kontrolle dieser Stufe weicht um ' + ZS.z1(st.maxAbw) + ' mm ab, die engste geplante Wandfuge hat nur ' + ZS.z1(eng) + ' mm. Besser nachmessen oder die Teile trocken einpassen, bevor du klebst.</p>';
    else if (!st.kontrolle) h += '<p class="pruefen">Ohne Kontrollmaß gemessen. Trag die letzte Diagonale ein, bevor du zuschneidest.</p>';
    p.hinweise.forEach(function (x) { h += '<p class="pruefen">' + esc(x) + '</p>'; });
    if (st.notiz) h += '<p class="klein">Notiz: ' + esc(st.notiz) + '</p>';
    h += '<div class="bp-rahmen">' + zusammenbau(p, {}) + '</div>' +
      '<p class="klein">Blick von oben, die Vorderkante ist unten. Rechts stehen Kennung und Breite jeder Reihe. ' +
      (p.teile.some(function (t) { return t.art === 'schuerze'; }) ? 'Unter der Vorderkante liegen aufgeklappt die Schürze S und die Rückkantung R, gestrichelt in Orange die Gehrungen.' : '') + '</p>';
    p.teile.forEach(function (t) { h += teilHtml(st, t, br && br.wo[st.nr + ':' + t.id], haken); });
    if (p.leiste) {
      h += '<section class="bp-teil"><h4><span class="bp-id bp-fremd">L</span><span class="bp-name">Leiste zur Hinterfütterung</span><span class="bp-mass">' + ZS.txt(p.leiste.laenge) + ' mm</span><small>Weichholz, kein Parkett</small></h4>' +
        '<p class="klein">Querschnitt des Hohlraums ' + ZS.z1(p.leiste.tiefe) + ' × ' + ZS.z1(p.leiste.hoehe) + ' mm (Tiefe × Höhe), etwa 1 mm kleiner hobeln. Länge wie die Vorderkante, Enden nach dem Wandwinkel.</p></section>';
    }
    var erledigt = 0;
    p.teile.forEach(function (t) { t.schnitte.forEach(function (s, i) { if (haken[schluessel(st.nr, t, i, s)]) erledigt++; }); });
    if (erledigt) h += '<div class="knoepfe"><button type="button" data-bp="hakenWeg" data-nr="' + st.nr + '">Haken dieser Stufe entfernen</button></div>';
    return h + '</article>';
  }

  /* Ganzer Abschnitt. daten: { einst, aktiv, stufen: [{ nr, name, form, status, statusText, notiz, maxAbw, kontrolle, fertig }] }
     ansicht: { alle, offen: { serien, bretter } } */
  function html(daten, haken, ansicht) {
    haken = haken || {}; ansicht = ansicht || {};
    var offen = ansicht.offen || {};
    var stufen = daten.stufen.map(function (s) {
      var c = {}; Object.keys(s).forEach(function (k) { c[k] = s[k]; });
      c.plan = s.fertig ? ZS.plan(s.form, s.fertig.punkte, s.fertig.kanten, daten.einst) : null;
      return c;
    });
    var liste = stufen.filter(function (s) { return s.plan && s.plan.ok; }), n = stufen.length, h = '';
    if (!liste.length) {
      return '<p class="leerHinweis">Sobald eine Stufe vollständig gemessen ist, erscheint hier ihr Bauplan: Teile, Maße und jeder Schnitt der Reihe nach.</p>';
    }
    var br = ZS.bretter(liste, daten.einst), se = ZS.serien(liste).filter(function (s) { return s.anzahl > 1; });
    h += '<p class="bp-material">Für ' + (liste.length === n ? 'alle ' + n + ' Stufen' : liste.length + ' von ' + n + ' Stufen') + ': <b>' + br.anzahl + (br.anzahl === 1 ? ' Brett' : ' Bretter') + '</b> mit ' + ZS.txt(br.laenge) + ' mm Länge.' +
      (liste.length < n ? ' Die übrigen Stufen sind noch nicht gemessen.' : '') + '</p>';
    // Empfehlung für die Breite des Vorderbretts: bei den Stufen mit zwei Reihen sollen beide gleich breit sein
    var tiefen = liste.filter(function (s) { return s.plan.reihen.length === 3; }).map(function (s) { return s.plan.tiefe; }).sort(function (a, b) { return a - b; });
    if (tiefen.length) {
      var v = ZS.vorgaben(daten.einst), halb = Math.round(tiefen[Math.floor((tiefen.length - 1) / 2)] / 2);
      if (Math.abs(halb - v.f) >= 3 && halb <= v.B) {
        h += '<p class="klein">Tipp: Deine Stufen mit zwei Reihen sind meist ' + ZS.txt(tiefen[Math.floor((tiefen.length - 1) / 2)]) + ' mm tief. Mit ' + halb + ' mm bei „Breite Vorderbrett“ (Einstellungen oben) werden dort beide Reihen gleich breit, jetzt sind es ' + ZS.txt(v.f) + ' mm vorne.</p>';
      }
    }
    if (br.zuLang.length) h += '<p class="pruefen">Länger als ein Brett und deshalb nicht eingeteilt: ' + br.zuLang.map(function (t) { return 'Stufe ' + t.stufe + ' Teil ' + esc(t.id); }).join(', ') + '.</p>';
    if (se.length) h += '<details class="bp-mehr" data-auf="serien"' + (offen.serien ? ' open' : '') + '><summary>Serienschnitte: einmal einstellen, alle Teile schneiden</summary><ul>' +
      se.map(function (s) { return '<li><b>' + s.anzahl + ' ×</b> ' + esc(s.text) + ' <span class="klein">(Stufe ' + s.stufen.join(', ') + ')</span></li>'; }).join('') +
      '</ul><p class="klein">Diese Längsschnitte haben auf allen genannten Stufen dasselbe Maß. Stell den Parallelanschlag einmal ein und schneid alle Teile hintereinander, das macht die Stufen gleich.</p></details>';
    h += '<details class="bp-mehr" data-auf="bretter"' + (offen.bretter ? ' open' : '') + '><summary>Brettliste: welches Teil aus welchem Brett</summary><ol class="bp-bretter">' +
      br.bretter.map(function (b) {
        return '<li>' + b.abschnitte.map(function (a) {
          return '<b>' + ZS.txt(a.laenge) + ' mm</b> für ' + a.teile.map(function (t) { return 'Stufe ' + t.stufe + ' ' + esc(t.id); }).join(', ');
        }).join(' · ') + ' <span class="klein">Rest ' + ZS.txt(b.rest) + ' mm</span></li>';
      }).join('') + '</ol><p class="klein">Ein Vorschlag mit wenig Verschnitt: Jeder Eintrag ist ein Abschnitt in voller Brettbreite, aus dem die genannten Teile nebeneinander geschnitten werden. Von jedem Brettende fallen ' + ZS.KOPF + ' mm mit dem Kopfprofil weg. Die Nummern ändern sich, wenn weitere Stufen dazukommen: erst alles messen, dann die Bretter nummerieren.</p></details>';
    h += '<div class="bp-chips" role="group" aria-label="Stufe für den Bauplan wählen">' + stufen.map(function (s) {
      return '<button type="button" class="chip ' + esc(s.status || '') + (s.nr - 1 === daten.aktiv ? ' an' : '') + '" data-stufe="' + (s.nr - 1) + '" aria-label="Bauplan Stufe ' + s.nr + '">' + s.nr + '</button>';
    }).join('') + '</div>';
    h += '<div class="knoepfe bp-wahl"><button type="button" data-bp="alle" aria-pressed="' + (ansicht.alle ? 'true' : 'false') + '">' + (ansicht.alle ? 'Nur die gewählte Stufe zeigen' : 'Alle Stufen untereinander zeigen') + '</button></div>';
    (ansicht.alle ? stufen : stufen.filter(function (s) { return s.nr - 1 === daten.aktiv; })).forEach(function (s) { h += stufeHtml(s, br, haken); });
    return h;
  }

  /* Ein Satz für das Aufmaß: welche Schnitte diese Stufe an Wand und Setzstufe bekommt. */
  function kurz(form, fertig, einst) {
    if (!fertig || !fertig.kanten) return '';
    var p = ZS.plan(form, fertig.punkte, fertig.kanten, einst);
    if (!p.ok) return '<p class="schlecht">' + esc(p.grund) + '</p>';
    return '<p>Schnitte: ' + p.kanten.map(function (k) { return '<b>' + esc(k.name) + '</b> ' + esc(k.schnitt) + ', ' + esc(k.fuge); }).join('. ') +
      '. Teile und Schnittfolge stehen unten im Bauplan.</p>';
  }

  /* ---------- Anzeige im Browser ---------- */
  var ansicht = { alle: false, offen: {} }, letzte = null, ziel = null;
  function hakenLesen() {
    try { var h = JSON.parse(root.localStorage.getItem(HAKEN) || '{}'); return (h && typeof h === 'object') ? h : {}; } catch (e) { return {}; }
  }
  function hakenSchreiben(h) { try { root.localStorage.setItem(HAKEN, JSON.stringify(h)); } catch (e) { /* bleibt bis zum Neuladen sichtbar */ } }
  function malen() { if (ziel && letzte) ziel.innerHTML = html(letzte, hakenLesen(), ansicht); }
  function zeigen(el, daten) {
    if (!el) return;
    if (ziel !== el) {
      ziel = el;
      el.addEventListener('click', function (ev) {
        var s = ev.target.closest('[data-haken]');
        if (s) {
          var h = hakenLesen(), k = s.getAttribute('data-haken'), an = !h[k];
          if (an) h[k] = 1; else delete h[k];
          hakenSchreiben(h);
          malen();
          return;
        }
        var b = ev.target.closest('[data-bp]');
        if (!b) return;
        if (b.getAttribute('data-bp') === 'alle') { ansicht.alle = !ansicht.alle; malen(); }
        else if (b.getAttribute('data-bp') === 'hakenWeg') {
          var alt = hakenLesen(), vor = b.getAttribute('data-nr') + '|';
          Object.keys(alt).forEach(function (key) { if (key.indexOf(vor) === 0) delete alt[key]; });
          hakenSchreiben(alt); malen();
        }
      });
      el.addEventListener('toggle', function (ev) {          // offene Listen über das nächste Neuzeichnen hinweg merken
        var d = ev.target;
        if (d && d.getAttribute && d.getAttribute('data-auf')) ansicht.offen[d.getAttribute('data-auf')] = d.open;
      }, true);
    }
    letzte = daten;
    malen();
  }

  return { zusammenbau: zusammenbau, teilbild: teilbild, stufeHtml: stufeHtml, html: html, kurz: kurz, zeigen: zeigen };
});
