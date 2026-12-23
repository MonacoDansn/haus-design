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

  function punkt(p) { return n1(p.x) + ',' + n1(p.y); }
  function linie(a, b, klasse) { return '<line class="' + klasse + '" x1="' + n1(a.x) + '" y1="' + n1(a.y) + '" x2="' + n1(b.x) + '" y2="' + n1(b.y) + '"/>'; }
  function kennung(x, y, id) { return '<circle class="bp-idk" cx="' + n1(x) + '" cy="' + n1(y) + '" r="9"/>' + text(x, y, id, 'bp-idt', MITTIG); }

  /* Schnitt durch die Stufe von der Seite, an ihrer tiefsten Stelle: Bretter der Trittfläche mit ihren Leimfugen,
     Schürze und Rückkantung mit den Gehrungen, dahinter die alte Stufe und die Leiste. Vorne ist links. */
  function schnittbild(plan, einst) {
    einst = einst || {};
    var v = plan.v, st = v.st > 0 ? v.st : 11, sch = v.sch, T = plan.tiefe, ys = plan.reihen, z = G.zugabeVorne(einst);
    var hatR = plan.teile.some(function (t) { return t.art === 'rueck'; }), rk = hatR ? plan.faltung.rk : 0;
    var W = 360, pad = { l: 50, r: 14, t: 48, b: 46 }, unten = Math.max(sch, st) + 30;
    var s = Math.min((W - pad.l - pad.r) / (T + 16), 150 / unten), H = pad.t + unten * s + pad.b, o = [];
    function X(x) { return pad.l + x * s; }
    function Y(y) { return pad.t + y * s; }
    function poly(pts, klasse) { return '<polygon class="' + klasse + '" points="' + pts.map(function (q) { return n1(X(q[0])) + ',' + n1(Y(q[1])); }).join(' ') + '"/>'; }
    o.push('<svg class="bp-bild bp-schnittbild" viewBox="0 0 ' + W + ' ' + n1(H) + '" role="img" aria-label="Schnitt durch die Stufe von der Seite">');
    var alt = Math.max(z, st), tief = unten - 4;
    o.push(poly([[alt, st], [T + 16, st], [T + 16, tief], [alt, tief]], 'bp-alt'));
    o.push(poly([[T + 2, -30], [T + 16, -30], [T + 16, st], [T + 2, st]], 'bp-alt'));
    if (plan.leiste && sch > 0) o.push(poly([[st, st], [z, st], [z, sch - (rk > 0 ? st : 0)], [st, sch - (rk > 0 ? st : 0)]], 'bp-leiste'));
    for (var j = 0; j < ys.length - 1; j++) {
      var a = ys[j], b = ys[j + 1];
      o.push(poly(j === 0 && sch > 0 ? [[0, 0], [b, 0], [b, st], [st, st]] : [[a, 0], [b, 0], [b, st], [a, st]], 'bp-fl bp-tritt' + (j % 2 ? ' bp-zwei' : '')));
    }
    if (sch > 0) {
      o.push(poly([[0, 0], [st, st], [st, sch - (rk > 0 ? st : 0)], [0, sch]], 'bp-fl bp-schuerze'));
      if (rk > 0) o.push(poly([[0, sch], [st, sch - st], [rk, sch - st], [rk, sch]], 'bp-fl bp-rueck'));
      o.push(linie({ x: X(0), y: Y(0) }, { x: X(st), y: Y(st) }, 'bp-geh2'));
      if (rk > 0) o.push(linie({ x: X(0), y: Y(sch) }, { x: X(st), y: Y(sch - st) }, 'bp-geh2'));
    }
    // Breite jeder Reihe mit Kennung, Leimfugen als Dreieck
    var tritt = plan.teile.filter(function (t) { return t.art === 'tritt'; });
    for (var k = 0; k < ys.length - 1; k++) {
      var xm = (X(ys[k]) + X(ys[k + 1])) / 2, bez = (tritt[k] ? tritt[k].id + ' ' : '') + ZS.txt(ys[k + 1] - ys[k]);
      o.push(text(xm, Y(0) - 13, bez, 'bp-txt bp-fett', MITTIG));
      if (k > 0) {
        var xf = X(ys[k]);
        o.push('<path class="bp-fuge" d="M' + n1(xf) + ' ' + n1(Y(0) - 1) + 'l-5 -8h10z"/>');
        o.push(linie({ x: xf, y: Y(0) }, { x: xf, y: Y(st) }, 'bp-fugenlinie'));
      }
    }
    var yG = Y(0) - 32;
    o.push('<path class="bp-bem" d="M' + n1(X(0)) + ' ' + n1(yG - 4) + 'v8M' + n1(X(T)) + ' ' + n1(yG - 4) + 'v8M' + n1(X(0)) + ' ' + n1(yG) + 'H' + n1(X(T)) + '"/>');
    o.push(text((X(0) + X(T)) / 2, yG - 9, 'Tiefe ' + ZS.txt(T), 'bp-txt', MITTIG));
    if (sch > 0) {
      o.push(text(X(0) - 6, Y(sch / 2), 'S ' + ZS.txt(sch), 'bp-txt bp-fett', ' text-anchor="end" dominant-baseline="central"'));
      o.push(text(X(0) - 6, Y(0) - 2, '45°', 'bp-winkel bp-frei', ' text-anchor="end" dominant-baseline="central"'));
      if (rk > 0) {
        o.push(text(X(0) - 6, Y(sch) + 2, '45°', 'bp-winkel bp-frei', ' text-anchor="end" dominant-baseline="central"'));
        o.push(text(X(0), Y(sch) + 15, 'R ca. ' + ZS.txt(rk), 'bp-txt bp-fett', ' dominant-baseline="central"'));
      }
    }
    if (z > 0.5) {
      var yU = Y(sch) + 31;
      o.push('<path class="bp-bem" d="M' + n1(X(0)) + ' ' + n1(yU - 4) + 'v8M' + n1(X(z)) + ' ' + n1(yU - 4) + 'v8M' + n1(X(0)) + ' ' + n1(yU) + 'H' + n1(X(z)) + '"/>');
      o.push(text(X(z) + 6, yU, 'Überstand ' + ZS.txt(z), 'bp-txt', ' dominant-baseline="central"'));
    }
    o.push(text(X(T + 16) - 4, Y(tief) - 9, 'alte Stufe', 'bp-txt bp-leise', ' text-anchor="end" dominant-baseline="central"'));
    o.push('</svg>');
    return o.join('');
  }

  /* Die Trittfläche von oben: Reihen mit Kennung, alle Winkel der Ecken, alle Kantenlängen. Die Vorderkante ist unten. */
  function draufsicht(plan, opt) {
    opt = opt || {};
    var W = opt.W || 360, R = einpassen(plan.F, W, { l: 40, r: 74, t: 26, b: 30 }, opt.maxH || 290, 62);
    var F = plan.F.map(R.T), CF = mitte(F), n = F.length, rechts = -Infinity, o = [], zweite = false, marken = [];
    F.forEach(function (p) { rechts = Math.max(rechts, p.x); });
    o.push('<svg class="bp-bild" viewBox="0 0 ' + W + ' ' + n1(R.H) + '" role="img" aria-label="Trittfläche von oben mit Winkeln und Maßen">');
    plan.teile.forEach(function (t) {
      if (t.art !== 'tritt') return;
      var S = t.punkte.map(R.T), oben = Infinity, unten = -Infinity;
      S.forEach(function (p) { oben = Math.min(oben, p.y); unten = Math.max(unten, p.y); });
      o.push('<polygon class="bp-fl bp-tritt' + (zweite ? ' bp-zwei' : '') + '" points="' + pfad(S) + '"/>');
      zweite = !zweite;
      marken.push({ t: t, c: schwerpunkt(S), y: (oben + unten) / 2, hoch: unten - oben });
    });
    o.push('<polygon class="bp-kontur" points="' + pfad(F) + '"/>');
    o.push(linie(F[0], F[1], 'bp-geh2'));
    marken.forEach(function (m) { if (m.hoch >= 20) o.push(kennung(m.c.x, m.c.y, m.t.id)); });
    var wz = [];
    plan.winkel.forEach(function (w, i) {
      var p = plus(F[i], eckeAussen(F, i, CF), -winkelAbstand(w));
      wz.push({ x: p.x, y: p.y, txt: ZS.grad(w) });
    });
    entzerren(wz, 12).forEach(function (p) { o.push(text(p.x, p.y, p.txt, 'bp-winkel', MITTIG)); });
    for (var i = 0; i < n; i++) {
      var A = F[i], B = F[(i + 1) % n], lang = Math.hypot(B.x - A.x, B.y - A.y);
      if (lang < 34) continue;
      var nr = aussen(A, B, CF), m = zw(A, B, 0.5), seitlich = Math.abs(nr.x) > 0.8, p = plus(m, nr, seitlich ? 6 : 11);
      var bez = (i === 0 ? 'vorne ' : '') + ZS.txt(G.dist(plan.F[i], plan.F[(i + 1) % n]));
      o.push(text(p.x, p.y, bez, 'bp-txt' + (i === 0 ? ' bp-fett' : ''), ' text-anchor="' + (seitlich ? (nr.x > 0 ? 'start' : 'end') : 'middle') + '" dominant-baseline="central"'));
    }
    var zeilen = marken.map(function (m) { return { y: m.y, txt: m.t.id + ' ' + ZS.txt(m.t.hoehe) }; }).sort(function (a, b) { return a.y - b.y; });
    for (var lauf = 0; lauf < 6; lauf++) for (var q = 1; q < zeilen.length; q++) {
      var d = zeilen[q].y - zeilen[q - 1].y;
      if (d < 13) { zeilen[q - 1].y -= (13 - d) / 2; zeilen[q].y += (13 - d) / 2; }
    }
    zeilen.forEach(function (zl) { o.push(text(W - 4, zl.y, zl.txt, 'bp-txt bp-fett', ' text-anchor="end" dominant-baseline="central"')); });
    if (R.verzerrt) o.push(text(W / 2, R.H - 8, 'Höhe überzeichnet, die Zahlen gelten', 'bp-txt bp-leise', MITTIG));
    o.push('</svg>');
    return o.join('');
  }

  /* So teilt sich ein Brett: Querschnitt über die Breite, Sichtseite oben. Links die Kante, an der die Nase war.
     Teile in Holzfarbe mit ihren Gehrungen, dazwischen die Schnitte, die das Sägeblatt wegnimmt, rechts der Rest. */
  function brettbild(b, plan) {
    var v = plan.v, st = v.st > 0 ? v.st : 11, W = 360, nase = 5;
    var s = (W - 28) / (v.B + nase), h = Math.max(st * s, 16), x0 = 14 + nase * s, y0 = 34, H = y0 + h + 44, o = [], x = x0, unten = [];
    o.push('<svg class="bp-bild bp-brettbild" viewBox="0 0 ' + W + ' ' + n1(H) + '" role="img" aria-label="Aufteilung des Bretts ' + esc(b.titel) + '">');
    o.push('<rect class="bp-roh" x="' + n1(x0) + '" y="' + n1(y0) + '" width="' + n1(v.B * s) + '" height="' + n1(h) + '"/>');
    o.push('<rect class="bp-nase" x="' + n1(x0 - nase * s) + '" y="' + n1(y0 + h * 0.45) + '" width="' + n1(nase * s) + '" height="' + n1(h * 0.55) + '"/>');
    b.segmente.forEach(function (g) {
      var w = g.breite * s, xm = x + w / 2;
      if (g.art === 'teil') {
        var ul = x + (g.links ? h : 0), ur = x + w - (g.rechts ? h : 0);
        if (ul > ur) ul = ur = (ul + ur) / 2;
        var t = plan.teile.filter(function (q) { return q.id === g.id; })[0];
        o.push('<polygon class="bp-fl bp-' + (t ? t.art : 'tritt') + '" points="' + n1(x) + ',' + n1(y0) + ' ' + n1(x + w) + ',' + n1(y0) + ' ' + n1(ur) + ',' + n1(y0 + h) + ' ' + n1(ul) + ',' + n1(y0 + h) + '"/>');
        if (g.links) o.push(linie({ x: x, y: y0 }, { x: ul, y: y0 + h }, 'bp-geh2'));
        if (g.rechts) o.push(linie({ x: x + w, y: y0 }, { x: ur, y: y0 + h }, 'bp-geh2'));
        o.push(text(xm, y0 - 11, (t && t.art === 'rueck' && plan.faltung.gekuerzt ? 'ca. ' : '') + ZS.txt(g.breite), 'bp-txt bp-fett', MITTIG));
        unten.push({ x: xm, txt: g.id, fett: true });
      } else if (g.art === 'schnitt') {
        o.push(linie({ x: xm, y: y0 - 4 }, { x: xm, y: y0 + h + 4 }, 'bp-saege'));
        unten.push({ x: xm, txt: ZS.txt(g.breite), fett: false });
      } else {
        o.push('<rect class="bp-rest" x="' + n1(x) + '" y="' + n1(y0) + '" width="' + n1(w) + '" height="' + n1(h) + '"/>');
        if (w >= 30) o.push(text(xm, y0 + h / 2, 'Rest ' + ZS.txt(g.breite), 'bp-txt bp-leise', MITTIG));
        else unten.push({ x: xm, txt: 'Rest ' + ZS.txt(g.breite), fett: false });
      }
      x += w;
    });
    // Beschriftung unter dem Brett in zwei Zeilen, damit schmale Stücke nebeneinander Platz haben
    unten.forEach(function (u, i) {
      var eng = i > 0 && Math.abs(u.x - unten[i - 1].x) < 24 && !unten[i - 1].tief;
      u.tief = eng;
      o.push(text(u.x, y0 + h + (eng ? 27 : 13), u.txt, u.fett ? 'bp-txt bp-fett' : 'bp-txt bp-leise', MITTIG));
    });
    o.push(text(14, y0 + h + 13, 'Nase', 'bp-txt bp-leise', ' dominant-baseline="central"'));
    o.push(text(W - 14, 12, 'Brett ' + ZS.txt(v.B) + ' breit, Sichtseite oben', 'bp-txt bp-leise', ' text-anchor="end" dominant-baseline="central"'));
    o.push('</svg>');
    return o.join('');
  }

  /* Ein einzelnes Teil mit der Sichtseite nach oben: Längen aller Kanten, alle Winkel, nummerierte Punkte. */
  function teilbild(t, opt) {
    opt = opt || {};
    var W = opt.W || 340, R = einpassen(t.lokal, W, { l: 34, r: 34, t: 28, b: 42 }, 190, 50);
    var S = t.lokal.map(R.T), C = mitte(S), n = S.length, o = [], wz = [];
    o.push('<svg class="bp-bild bp-teilbild" viewBox="0 0 ' + W + ' ' + n1(R.H) + '" role="img" aria-label="Teil ' + esc(t.id) + ' mit Maßen und Winkeln">');
    o.push('<polygon class="bp-fl bp-' + t.art + '" points="' + pfad(S) + '"/>');
    o.push('<polygon class="bp-kontur" points="' + pfad(S) + '"/>');
    t.kanten.forEach(function (k, i) {
      var A = S[k.a], B = S[k.b], lang = Math.hypot(B.x - A.x, B.y - A.y), nr = aussen(A, B, C), m = zw(A, B, 0.5);
      if (t.gehrung[i]) o.push(linie(A, B, 'bp-geh2'));
      if (lang < 26) return;
      var p = plus(m, nr, 11), anker = Math.abs(nr.x) > 0.8 ? (nr.x > 0 ? 'start' : 'end') : 'middle';
      if (anker !== 'middle') p = plus(m, nr, 6);
      o.push(text(p.x, p.y, ZS.txt(k.laenge) + (t.gehrung[i] ? ' Gehrung 45°' : ''), 'bp-txt', ' text-anchor="' + anker + '" dominant-baseline="central"'));
    });
    for (var e = 0; e < n; e++) {
      var ea = eckeAussen(S, e, C), np = plus(S[e], ea, 11), wp = plus(S[e], ea, -winkelAbstand(t.winkel[e]));
      o.push('<circle class="bp-nrk" cx="' + n1(np.x) + '" cy="' + n1(np.y) + '" r="7"/>' + text(np.x, np.y, String(e + 1), 'bp-nr', MITTIG));
      wz.push({ x: wp.x, y: wp.y, txt: ZS.grad(t.winkel[e]) });
    }
    entzerren(wz, 12).forEach(function (p) { o.push(text(p.x, p.y, p.txt, 'bp-winkel', MITTIG)); });
    if (R.verzerrt) o.push(text(W / 2, R.H - 7, 'Höhe überzeichnet, die Zahlen gelten', 'bp-txt bp-leise', MITTIG));
    o.push('</svg>');
    return o.join('');
  }

  function schluessel(nr, bi, i, s) { return nr + '|' + bi + '|' + i + '|' + s.t + '|' + s.w; }

  /* Hauptmaße eines Teils: Rechteck als Länge × Breite, Teile mit schrägen Enden mit beiden Längskanten. */
  function massText(t) {
    var ca = t.art === 'rueck' ? 'ca. ' : '';
    if (t.rechteck) return ZS.txt(t.laenge) + ' × ' + ca + ZS.txt(t.breite) + ' mm';
    if (t.unten > 0 && t.oben > 0) {
      return (t.art === 'rueck' ? 'Gehrungskante ' + ZS.txt(t.oben) + ' · gerade Kante ' + ZS.txt(t.unten) : 'vorne ' + ZS.txt(t.unten) + ' · hinten ' + ZS.txt(t.oben)) +
        ' · breit ' + ca + ZS.txt(t.breite) + ' mm';
    }
    return 'Rohteil ' + ZS.txt(t.rohLaenge) + ' × ' + ZS.txt(t.rohBreite) + ' mm';
  }

  function teilHtml(t) {
    var h = '<section class="bp-teil"><h5><span class="bp-id">' + esc(t.id) + '</span><span class="bp-name">' + esc(t.name) + '</span>' +
      '<span class="bp-mass">' + massText(t) + '</span></h5>' + teilbild(t, {});
    if (!t.rechteck) {
      h += '<table class="bp-punkte"><thead><tr><th>Punkt</th>' + t.lokal.map(function (_, i) { return '<th class="r">' + (i + 1) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        '<tr><td>X</td>' + t.lokal.map(function (p) { return '<td class="r">' + ZS.txt(p.x) + '</td>'; }).join('') + '</tr>' +
        '<tr><td>Y</td>' + t.lokal.map(function (p) { return '<td class="r">' + ZS.txt(p.y) + '</td>'; }).join('') + '</tr></tbody></table>' +
        '<p class="klein">X ab dem linken Ende des Rohteils, Y ab der ' + (t.art === 'rueck' ? 'geraden Kante. Die Gehrungskante liegt oben, die Sichtseite schaut zu dir' : 'vorderen Kante des Teils. Sichtseite oben') + '.</p>';
    }
    return h + '</section>';
  }

  function brettHtml(st, b, bi, plan, wo, haken) {
    var h = '<section class="bp-brett"><h5><span class="bp-bnr">' + (bi + 1) + '</span><span class="bp-name">' + esc(b.titel) + '</span>' +
      '<span class="bp-mass">' + b.teile.map(esc).join(' + ') + ' · ' + ZS.txt(b.laenge) + ' mm lang</span>' + (wo ? '<small>aus Brett ' + wo + ' der Brettliste</small>' : '') + '</h5>';
    h += brettbild(b, plan);
    h += '<ol class="bp-schnitte">' + b.schnitte.map(function (s, i) {
      var key = schluessel(st.nr, bi, i, s), an = !!haken[key];
      return '<li><button type="button" class="bp-schnitt' + (an ? ' erledigt' : '') + '" data-haken="' + esc(key) + '" aria-pressed="' + (an ? 'true' : 'false') + '">' +
        '<span class="nr">' + (i + 1) + '</span><span class="t">' + esc(s.t) + '</span><span class="w">' + esc(s.w) + '</span><span class="d">' + esc(s.d) + '</span></button></li>';
    }).join('') + '</ol></section>';
    return h;
  }

  /* Bauplan einer Stufe. st: { nr, name, form, status, statusText, notiz, maxAbw, kontrolle, plan }, einst: Einstellungen */
  function stufeHtml(st, br, haken, einst) {
    var p = st.plan, h = '<article class="karte bp-stufe ' + esc(st.status || '') + '"><header><h3>Stufe ' + st.nr + ' <small>' + esc(st.name || '') + '</small></h3>';
    if (!p) return h + '</header><p class="leerHinweis">Diese Stufe ist noch nicht vollständig gemessen (' + esc(st.statusText || 'offen') + '). Der Bauplan erscheint, sobald alle Pflichtmaße eingetragen sind.</p></article>';
    if (!p.ok) return h + '</header><p class="schlecht">' + esc(p.grund) + '</p></article>';
    h += '<p>Trittfläche fertig <b>' + ZS.txt(p.laenge) + ' × ' + ZS.txt(p.tiefe) + ' mm</b>, ' + p.bretter.length + (p.bretter.length === 1 ? ' Brett' : ' Bretter') + ', ' + p.teile.length + ' Teile.</p></header>';
    h += '<ul class="bp-kanten">' + p.kanten.map(function (k) {
      return '<li class="' + (k.gerade ? 'gerade' : 'winkel') + '"><b>' + esc(k.name) + ':</b> ' + esc(k.schnitt) + ', ' + esc(k.fuge) + '</li>';
    }).join('') + '</ul>';
    var eng = Infinity;
    p.kanten.forEach(function (k) { if (k.art === 'wand') eng = Math.min(eng, k.fugeMin); });
    if (st.status === 'schlecht') h += '<p class="schlecht">Die Kontrolle dieser Stufe weicht stark ab. Vor dem Zuschnitt nachmessen.</p>';
    else if (st.kontrolle && isFinite(eng) && st.maxAbw > eng + 0.05) h += '<p class="pruefen">Die Kontrolle dieser Stufe weicht um ' + ZS.z1(st.maxAbw) + ' mm ab, die engste geplante Wandfuge hat ' + ZS.z1(eng) + ' mm. Rechne damit, dass du an der Wand mit dem Hobel nacharbeitest, oder miss vorher nach.</p>';
    else if (!st.kontrolle) h += '<p class="pruefen">Ohne Kontrollmaß gemessen. Trag die letzte Diagonale ein, bevor du zuschneidest.</p>';
    p.hinweise.forEach(function (x) { h += '<p class="pruefen">' + esc(x) + '</p>'; });
    if (st.notiz) h += '<p class="klein">Notiz: ' + esc(st.notiz) + '</p>';

    h += '<h4>Schnitt durch die Stufe</h4><div class="bp-rahmen">' + schnittbild(p, einst) + '</div>' +
      '<p class="klein">Seitenansicht an der tiefsten Stelle, vorne ist links. Über jedem Brett stehen Kennung und Breite an der Sichtseite, das Dreieck zeigt eine Leimfuge. Orange: Gehrung.</p>';
    h += '<h4>Von oben</h4><div class="bp-rahmen">' + draufsicht(p, {}) + '</div>' +
      '<p class="klein">Die Vorderkante ist unten (orange). In jeder Ecke steht ihr Winkel, an jeder Kante ihre Länge, rechts die Breite jeder Reihe.</p>';
    h += '<h4>So teilen sich die Bretter</h4><p class="klein">Jedes Bild ist ein Querschnitt über die Brettbreite. Unter jedem Schnitt steht, wie viel das Sägeblatt wegnimmt. Darunter die Schnitte der Reihe nach, zum Abhaken.</p>';
    p.bretter.forEach(function (b, bi) { h += brettHtml(st, b, bi, p, br && br.wo[st.nr + ':' + b.teile.join('+')], haken); });
    h += '<h4>Die Teile einzeln</h4><p class="klein">Jedes Teil von oben mit der Sichtseite zu dir: Längen, Winkel aller Ecken und nummerierte Punkte.</p>';
    p.teile.forEach(function (t) { h += teilHtml(t); });
    if (p.leiste) {
      h += '<section class="bp-teil"><h5><span class="bp-id bp-fremd">L</span><span class="bp-name">Leiste zur Hinterfütterung</span><span class="bp-mass">' + ZS.txt(p.leiste.laenge) + ' mm</span></h5>' +
        '<p class="klein">Weichholz, kein Parkett. Querschnitt des Hohlraums ' + ZS.z1(p.leiste.tiefe) + ' × ' + ZS.z1(p.leiste.hoehe) + ' mm (Tiefe × Höhe), etwa 1 mm kleiner hobeln. Länge wie die Vorderkante, Enden nach dem Wandwinkel.</p></section>';
    }
    var erledigt = 0;
    p.bretter.forEach(function (b, bi) { b.schnitte.forEach(function (s, i) { if (haken[schluessel(st.nr, bi, i, s)]) erledigt++; }); });
    if (erledigt) h += '<div class="knoepfe"><button type="button" data-bp="hakenWeg" data-nr="' + st.nr + '">Haken dieser Stufe entfernen</button></div>';
    return h + '</article>';
  }

  /* Ganzer Abschnitt. daten: { einst, aktiv, stufen: [{ nr, name, form, status, statusText, notiz, maxAbw, kontrolle, fertig }] }
     ansicht: { alle, offen: { serien, bretter } } */
  function html(daten, haken, ansicht) {
    haken = haken || {}; ansicht = ansicht || {};
    var offen = ansicht.offen || {}, v = ZS.vorgaben(daten.einst), tiefen = [];
    daten.stufen.forEach(function (s) {
      if (!s.fertig) return;
      var T = -Infinity;
      s.fertig.punkte.forEach(function (q) { T = Math.max(T, q.y); });
      tiefen.push(T);
    });
    var f = ZS.vorderbreite(tiefen, v);
    var stufen = daten.stufen.map(function (s) {
      var c = {}; Object.keys(s).forEach(function (k) { c[k] = s[k]; });
      c.plan = s.fertig ? ZS.plan(s.form, s.fertig.punkte, s.fertig.kanten, daten.einst, { f: f }) : null;
      return c;
    });
    var liste = stufen.filter(function (s) { return s.plan && s.plan.ok; }), n = stufen.length, h = '';
    if (!liste.length) {
      return '<p class="leerHinweis">Sobald eine Stufe vollständig gemessen ist, erscheint hier ihr Bauplan: Zeichnungen, Aufteilung der Bretter und jeder Schnitt der Reihe nach.</p>';
    }
    var br = ZS.bretter(liste, daten.einst), se = ZS.serien(liste).filter(function (s) { return s.anzahl > 1; }), fa = ZS.faltung(v, f);
    h += '<p class="bp-material">Für ' + (liste.length === n ? 'alle ' + n + ' Stufen' : liste.length + ' von ' + n + ' Stufen') + ': <b>' + br.anzahl + (br.anzahl === 1 ? ' Brett' : ' Bretter') + '</b> mit ' + ZS.txt(br.laenge) + ' mm Länge.' +
      (liste.length < n ? ' Die übrigen Stufen sind noch nicht gemessen.' : '') + '</p>';
    if (fa.art === 'falt') {
      h += '<p class="bp-falt">Das Faltbrett teilt sich so: Vorderbrett <b>' + ZS.txt(f) + '</b> + Schnitt ' + ZS.txt(v.g) + ' + Schürze <b>' + ZS.txt(v.sch) + '</b>' +
        (fa.rk > 0 && !fa.rkEigen ? ' + Schnitt ' + ZS.txt(v.g) + ' + Rückkantung <b>ca. ' + ZS.txt(fa.rk) + '</b>' : '') + (fa.rest > 0.5 ? ' + Rest ' + ZS.txt(fa.rest) : '') + ' = ' + ZS.txt(v.B) + ' mm.' +
        ' Dahinter folgt ein Brett bis ' + ZS.txt(v.B) + ' mm, das auf die Tiefe der Stufe geschnitten wird.</p>';
    }
    h += '<p class="klein">' + (v.fest > 0 ? 'Die Breite des Vorderbretts ist in den Einstellungen auf ' + ZS.txt(v.fest) + ' mm festgelegt.'
      : 'Die Breite des Vorderbretts wählt die Seite selbst, für alle Stufen gleich: so schmal, dass die Rückkantung möglichst breit bleibt, und so breit, dass jede Stufe, die aus zwei Brettern gehen kann, auch aus zwei Brettern geht. Sie kann sich noch ändern, solange Stufen fehlen. In den Einstellungen lässt sie sich festlegen.') + '</p>';
    if (br.zuLang.length) h += '<p class="pruefen">Länger als ein Brett und deshalb nicht eingeteilt: ' + br.zuLang.map(function (t) { return 'Stufe ' + t.stufe + ' ' + esc(t.name); }).join(', ') + '.</p>';
    if (se.length) h += '<details class="bp-mehr" data-auf="serien"' + (offen.serien ? ' open' : '') + '><summary>Serienschnitte: einmal einstellen, alle Teile schneiden</summary><ul>' +
      se.map(function (s) { return '<li><b>' + s.anzahl + ' ×</b> ' + esc(s.text) + ' <span class="klein">(Stufe ' + s.stufen.join(', ') + ')</span></li>'; }).join('') +
      '</ul><p class="klein">Diese Längsschnitte haben auf allen genannten Stufen dasselbe Maß. Stell den Parallelanschlag einmal ein und schneid alle Teile hintereinander, das macht die Stufen gleich.</p></details>';
    h += '<details class="bp-mehr" data-auf="bretter"' + (offen.bretter ? ' open' : '') + '><summary>Brettliste: welches Stück aus welchem Brett</summary><ol class="bp-bretter">' +
      br.bretter.map(function (b) {
        return '<li>' + b.abschnitte.map(function (a) {
          return '<b>' + ZS.txt(a.laenge) + ' mm</b> für ' + a.teile.map(function (t) { return 'Stufe ' + t.stufe + ' ' + esc(t.name) + ' (' + esc(t.id.replace(/\+/g, ', ')) + ')'; }).join(', ');
        }).join(' · ') + ' <span class="klein">Rest ' + ZS.txt(b.rest) + ' mm</span></li>';
      }).join('') + '</ol><p class="klein">Ein Vorschlag mit wenig Verschnitt: Jeder Eintrag ist ein Abschnitt in voller Brettbreite. Von jedem Brettende fallen ' + ZS.KOPF + ' mm mit dem Kopfprofil weg, jeder Kappschnitt kostet ' + ZS.txt(v.k) + ' mm. Die Nummern ändern sich, wenn weitere Stufen dazukommen: erst alles messen, dann die Bretter nummerieren.</p></details>';
    h += '<div class="bp-chips" role="group" aria-label="Stufe für den Bauplan wählen">' + stufen.map(function (s) {
      return '<button type="button" class="chip ' + esc(s.status || '') + (s.nr - 1 === daten.aktiv ? ' an' : '') + '" data-stufe="' + (s.nr - 1) + '" aria-label="Bauplan Stufe ' + s.nr + '">' + s.nr + '</button>';
    }).join('') + '</div>';
    h += '<div class="knoepfe bp-wahl"><button type="button" data-bp="alle" aria-pressed="' + (ansicht.alle ? 'true' : 'false') + '">' + (ansicht.alle ? 'Nur die gewählte Stufe zeigen' : 'Alle Stufen untereinander zeigen') + '</button></div>';
    (ansicht.alle ? stufen : stufen.filter(function (s) { return s.nr - 1 === daten.aktiv; })).forEach(function (s) { h += stufeHtml(s, br, haken, daten.einst); });
    return h;
  }

  /* Ein Satz für das Aufmaß: welche Schnitte diese Stufe an Wand und Setzstufe bekommt. */
  function kurz(form, fertig) {
    if (!fertig || !fertig.kanten) return '';
    return '<p>Schnitte: ' + ZS.kantenTexte(form, fertig.kanten).map(function (k) { return '<b>' + esc(k.name) + '</b> ' + esc(k.schnitt) + ', ' + esc(k.fuge); }).join('. ') +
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

  return { schnittbild: schnittbild, draufsicht: draufsicht, brettbild: brettbild, teilbild: teilbild, stufeHtml: stufeHtml, html: html, kurz: kurz, zeigen: zeigen };
});
