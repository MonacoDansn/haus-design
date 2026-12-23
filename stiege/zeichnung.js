/* Stiege aufmessen: Zeichnungen als SVG-Text. Braucht geometrie.js, aber keinen Bildschirmzugriff. */
(function (root, factory) {
  var G = root.StiegeGeo || (typeof require === 'function' ? require('./geometrie.js') : null);
  var api = factory(G);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StiegeZeichnung = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (G) {
  'use strict';

  function n1(v) { return String(Math.round(v * 10) / 10); }
  function mm(v) { return String(Math.round(v)); }
  /* Winkel in Grad, immer mit einer Nachkommastelle und Komma. */
  function gradTxt(v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') + '°'; }
  /* Innenwinkel aller Ecken als Text: VL 90,0° · VR 90,0° ... Punkte in mm, gegen den Uhrzeigersinn. */
  function winkelText(formId, punkte) {
    var w = G.winkel(punkte);
    return G.FORMEN[formId].ecken.map(function (name, i) { return name + ' ' + gradTxt(w[i]); }).join(' · ');
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pfad(pts) { return pts.map(function (p) { return n1(p.x) + ',' + n1(p.y); }).join(' '); }
  function mitte(pts) {
    var x = 0, y = 0;
    pts.forEach(function (p) { x += p.x; y += p.y; });
    return { x: x / pts.length, y: y / pts.length };
  }
  function zw(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
  function richtung(a, b) { var l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; }
  function plus(p, v, k) { return { x: p.x + v.x * k, y: p.y + v.y * k }; }
  /* Normale der Strecke a-b, die vom Punkt c weg zeigt (Bildschirmkoordinaten). */
  function aussen(a, b, c) {
    var d = richtung(a, b), n = { x: d.y, y: -d.x }, m = zw(a, b, 0.5);
    if (n.x * (m.x - c.x) + n.y * (m.y - c.y) < 0) n = { x: -n.x, y: -n.y };
    return n;
  }
  /* Richtung nach außen an der Ecke i eines Vielecks (Winkelhalbierende der beiden Kantennormalen). */
  function eckeAussen(S, i, c) {
    var n = S.length, a = aussen(S[(i - 1 + n) % n], S[i], c), b = aussen(S[i], S[(i + 1) % n], c);
    var v = { x: a.x + b.x, y: a.y + b.y }, l = Math.hypot(v.x, v.y);
    return l < 0.2 ? b : { x: v.x / l, y: v.y / l };
  }
  function begrenzen(v, lo, hi) { v = (typeof v === 'number' && isFinite(v)) ? v : 0; return Math.max(lo, Math.min(hi, v)); }

  /* Passt Punkte (mm, y nach oben) in eine Zeichenfläche der Breite W ein. */
  function einpassen(pts, W, pad, maxH, spiegel) {
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach(function (p) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    var bw = Math.max(maxX - minX, 1), bh = Math.max(maxY - minY, 1);
    var frei = W - pad.l - pad.r, s = Math.min(frei / bw, maxH / bh);
    var ox = pad.l + (frei - bw * s) / 2;
    return {
      s: s, W: W, H: bh * s + pad.t + pad.b,
      T: function (p) { var x = spiegel ? (maxX - p.x) : (p.x - minX); return { x: ox + x * s, y: pad.t + (maxY - p.y) * s }; }
    };
  }

  function text(x, y, inhalt, klasse, extra) {
    return '<text x="' + n1(x) + '" y="' + n1(y) + '" class="' + klasse + '"' + (extra || '') + '>' + esc(inhalt) + '</text>';
  }

  /* Messskizze einer Stufe: zeigt, zwischen welchen Ecken jedes Maß genommen wird.
     opt: { aktiv, werte, fehlend, links, rechts, W, winkel }. winkel: true schreibt den Innenwinkel an jede Ecke. */
  function messskizze(formId, punkte, opt) {
    opt = opt || {};
    var f = G.FORMEN[formId], W = opt.W || 400, n = punkte.length;
    var R = einpassen(punkte, W, { l: 52, r: 52, t: 46, b: 56 }, 260, false);
    var S = punkte.map(R.T), C = mitte(S), o = [];
    var fehlend = opt.fehlend || [], werte = opt.werte || {};
    o.push('<svg class="skizze" viewBox="0 0 ' + W + ' ' + n1(R.H) + '" role="img" aria-label="Messskizze: wo welches Maß genommen wird">');

    var beschriftet = {};
    for (var i = 0; i < n; i++) {
      var art = f.kanten[i], A = S[i], B = S[(i + 1) % n], nr = aussen(A, B, C), m = zw(A, B, 0.5);
      var offen = (art === 'rechts' && opt.rechts === 'offen') || (art === 'links' && opt.links === 'offen');
      if (art === 'hinten' || ((art === 'rechts' || art === 'links') && !offen)) {
        o.push('<polygon class="' + (art === 'hinten' ? 'sk-setz' : 'sk-wand') + '" points="' + pfad([A, B, plus(B, nr, 10), plus(A, nr, 10)]) + '"/>');
      }
      var name = art === 'hinten' ? 'nächste Setzstufe' : art === 'vorne' ? 'Vorderkante' : (offen ? 'offen' : 'Wand');
      var schluessel = art + name;
      if (!beschriftet[schluessel] && Math.hypot(B.x - A.x, B.y - A.y) > 40) {
        beschriftet[schluessel] = true;
        var tp = plus(m, nr, 21), dreh = '';
        var anker = Math.abs(nr.x) > 0.8 ? (nr.x > 0 ? 'start' : 'end') : 'middle';
        if (anker !== 'middle') tp = plus(m, nr, 19);
        else {
          var grad = Math.atan2(B.y - A.y, B.x - A.x) * 180 / Math.PI;
          if (grad > 90) grad -= 180; else if (grad < -90) grad += 180;
          if (Math.abs(grad) > 2) dreh = ' transform="rotate(' + n1(grad) + ' ' + n1(tp.x) + ' ' + n1(tp.y) + ')"';
        }
        o.push(text(tp.x, tp.y, name, 'sk-txt', ' text-anchor="' + anker + '" dominant-baseline="central"' + dreh));
      }
    }
    o.push('<polygon class="sk-poly" points="' + pfad(S) + '"/>');
    for (var k = 0; k < n; k++) {
      var art2 = f.kanten[k], A2 = S[k], B2 = S[(k + 1) % n];
      var offen2 = (art2 === 'rechts' && opt.rechts === 'offen') || (art2 === 'links' && opt.links === 'offen');
      o.push('<line class="sk-kante' + (art2 === 'vorne' ? ' sk-vorne' : '') + (offen2 ? ' sk-offen' : '') + '" x1="' + n1(A2.x) + '" y1="' + n1(A2.y) + '" x2="' + n1(B2.x) + '" y2="' + n1(B2.y) + '"/>');
    }

    var gruppen = [];
    f.masse.forEach(function (ms) {
      if (ms.art === 'winkel') {                       // Winkel: kleiner Bogen in der Ecke, beim aktiven Feld mit Schenkeln und Wert
        var E0 = S[ms.ecke], r1 = richtung(E0, S[ms.a]), r2 = richtung(E0, S[ms.b]), an = opt.aktiv === ms.key, rad = an ? 30 : 18;
        var q1 = plus(E0, r1, rad), q2 = plus(E0, r2, rad), dreh = (r1.x * r2.y - r1.y * r2.x) > 0 ? 1 : 0;
        var bogen = 'M' + n1(q1.x) + ' ' + n1(q1.y) + 'A' + rad + ' ' + rad + ' 0 0 ' + dreh + ' ' + n1(q2.x) + ' ' + n1(q2.y);
        var ww = werte[ms.key], wtxt = (ms.zeichen || ms.key) + ((an && typeof ww === 'number' && isFinite(ww)) ? ' ' + gradTxt(ww) : '');
        var hb = { x: r1.x + r2.x, y: r1.y + r2.y }, hl = Math.hypot(hb.x, hb.y) || 1, wp = plus(E0, { x: hb.x / hl, y: hb.y / hl }, 52), wb = wtxt.length * 6.4 + 12;
        var gw = '<g class="mass winkel frei' + (an ? ' an' : '') + (fehlend.indexOf(ms.key) >= 0 ? ' fehlt' : '') + '" data-key="' + ms.key + '">' +
          '<path class="treffer" d="' + bogen + '"/><path class="bogen" d="' + bogen + '"/>';
        if (an) {
          gw += '<line x1="' + n1(E0.x) + '" y1="' + n1(E0.y) + '" x2="' + n1(plus(E0, r1, 46).x) + '" y2="' + n1(plus(E0, r1, 46).y) + '"/>' +
            '<line x1="' + n1(E0.x) + '" y1="' + n1(E0.y) + '" x2="' + n1(plus(E0, r2, 46).x) + '" y2="' + n1(plus(E0, r2, 46).y) + '"/>' +
            '<rect x="' + n1(wp.x - wb / 2) + '" y="' + n1(wp.y - 9) + '" width="' + n1(wb) + '" height="18" rx="9"/>' +
            text(wp.x, wp.y, wtxt, 'mass-txt', ' text-anchor="middle" dominant-baseline="central"');
        }
        gruppen.push({ g: gw + '</g>', an: an });
        return;
      }
      var A = S[ms.a], B = S[ms.b], d = Math.abs(ms.a - ms.b), kante = (d === 1 || d === n - 1);
      var a, b, lp, l = Math.hypot(B.x - A.x, B.y - A.y), dir = richtung(A, B);
      if (kante) {
        a = A; b = B; lp = zw(A, B, 0.5);
      } else {
        var kz = l > 50 ? 12 : 0;
        a = plus(A, dir, kz); b = plus(B, dir, -kz);
        lp = zw(A, B, ms.t || 0.5);
      }
      var w = werte[ms.key], beschr = ms.key + ((opt.aktiv === ms.key && typeof w === 'number' && isFinite(w)) ? ' ' + mm(w) : '');
      var bw = beschr.length * 6.4 + 12;
      var kl = 'mass' + (kante ? ' kante' : ' diag') + (opt.aktiv === ms.key ? ' an' : '') + (fehlend.indexOf(ms.key) >= 0 ? ' fehlt' : '') + (ms.pflicht ? '' : ' frei');
      var g = '<g class="' + kl + '" data-key="' + ms.key + '">' +
        '<line x1="' + n1(a.x) + '" y1="' + n1(a.y) + '" x2="' + n1(b.x) + '" y2="' + n1(b.y) + '"/>' +
        '<rect x="' + n1(lp.x - bw / 2) + '" y="' + n1(lp.y - 9) + '" width="' + n1(bw) + '" height="18" rx="9"/>' +
        text(lp.x, lp.y, beschr, 'mass-txt', ' text-anchor="middle" dominant-baseline="central"') + '</g>';
      gruppen.push({ g: g, an: opt.aktiv === ms.key });
    });
    gruppen.sort(function (x, y) { return (x.an ? 1 : 0) - (y.an ? 1 : 0); });
    gruppen.forEach(function (x) { o.push(x.g); });

    var wk = opt.winkel ? G.winkel(punkte) : null;
    for (var e = 0; e < n; e++) {
      var ea = eckeAussen(S, e, C), ep = plus(S[e], ea, 16);
      o.push('<circle class="sk-punkt" cx="' + n1(S[e].x) + '" cy="' + n1(S[e].y) + '" r="2.6"/>');
      o.push(text(ep.x, ep.y, f.ecken[e], 'sk-ecke', ' text-anchor="middle" dominant-baseline="central"'));
      if (wk) o.push(text(ep.x, ep.y + (ea.y < 0 ? -12 : 12), gradTxt(wk[e]), 'sk-winkel', ' text-anchor="middle" dominant-baseline="central"'));
    }
    o.push(text(W / 2, R.H - 12, 'Du stehst hier und schaust die Stiege hinauf', 'sk-txt sk-fuss', ' text-anchor="middle"'));
    o.push('</svg>');
    return o.join('');
  }

  /* Zeichnung eines Stufenbretts: Abwicklung mit Trittfläche, Gehrungslinien und Maßen.
     F: fertige Trittfläche (lokal), abw: Ergebnis von G.abwicklung. opt: { W, gespiegelt } */
  function brett(formId, F, abw, opt) {
    opt = opt || {};
    var f = G.FORMEN[formId], W = Math.max(opt.W || 720, 420), sp = !!opt.gespiegelt, bb = abw.bbox;
    var R = einpassen([G.P(bb.minX, bb.minY), G.P(bb.maxX, bb.maxY)], W, { l: 66, r: 70, t: 54, b: 40 }, 430, sp);
    var K = abw.kontur.map(R.T), C = mitte(K), TF = F.map(R.T), CT = mitte(TF), n = K.length, o = [];
    var lo = R.T(G.P(sp ? bb.maxX : bb.minX, bb.maxY)), ru = R.T(G.P(sp ? bb.minX : bb.maxX, bb.minY));
    o.push('<svg class="brett" viewBox="0 0 ' + W + ' ' + n1(R.H) + '" role="img" aria-label="Zeichnung Stufenbrett">');
    o.push('<rect class="br-rahmen" x="' + n1(lo.x) + '" y="' + n1(lo.y) + '" width="' + n1(ru.x - lo.x) + '" height="' + n1(ru.y - lo.y) + '"/>');
    o.push('<polygon class="br-flaeche" points="' + pfad(K) + '"/>');
    o.push('<polygon class="br-tritt" points="' + pfad(TF) + '"/>');
    abw.falze.forEach(function (fz) {
      var a = R.T(fz[0]), b = R.T(fz[1]);
      o.push('<line class="br-falz" x1="' + n1(a.x) + '" y1="' + n1(a.y) + '" x2="' + n1(b.x) + '" y2="' + n1(b.y) + '"/>');
    });
    o.push('<polygon class="br-kontur" points="' + pfad(K) + '"/>');

    f.masse.forEach(function (ms) {
      var d = Math.abs(ms.a - ms.b);
      if (ms.art === 'winkel' || d === 1 || d === F.length - 1) return;
      var a = TF[ms.a], b = TF[ms.b], lp = zw(a, b, ms.t || 0.5);
      o.push('<line class="br-diag" x1="' + n1(a.x) + '" y1="' + n1(a.y) + '" x2="' + n1(b.x) + '" y2="' + n1(b.y) + '"/>');
      o.push(text(lp.x, lp.y, mm(G.dist(F[ms.a], F[ms.b])), 'br-mass br-diagtxt', ' text-anchor="middle" dominant-baseline="central"'));
    });

    for (var i = 0; i < n; i++) {
      var p = abw.kontur[i], q = abw.kontur[(i + 1) % n], l = G.dist(p, q);
      if (l < 6) continue;
      var A = K[i], B = K[(i + 1) % n], nr = aussen(A, B, C), tp = plus(zw(A, B, 0.5), nr, 15);
      if (Math.hypot(B.x - A.x, B.y - A.y) < 26) continue;
      var anker = Math.abs(nr.x) > 0.8 ? (nr.x > 0 ? 'start' : 'end') : 'middle';
      if (anker !== 'middle') tp = plus(zw(A, B, 0.5), nr, 7);
      o.push(text(tp.x, tp.y, mm(l), 'br-mass', ' text-anchor="' + anker + '" dominant-baseline="central"'));
    }
    if (abw.falze.length) {
      var vm = zw(TF[0], TF[1], 0.3);
      o.push(text(vm.x, vm.y - 10, 'Vorderkante ' + mm(G.dist(F[0], F[1])), 'br-mass', ' text-anchor="middle" dominant-baseline="central"'));
    }

    for (var e = 0; e < F.length; e++) {
      var ep = plus(TF[e], richtung(TF[e], CT), 20);
      o.push(text(ep.x, ep.y, f.ecken[e], 'br-ecke', ' text-anchor="middle" dominant-baseline="central"'));
    }
    var nrPos = K.map(function (p, k) { return plus(p, eckeAussen(K, k, C), 13); });
    for (var lauf = 0; lauf < 8; lauf++) {          // Nummern, die sich überdecken würden, auseinanderschieben
      for (var x1 = 0; x1 < n; x1++) for (var x2 = x1 + 1; x2 < n; x2++) {
        var pa = nrPos[x1], pb = nrPos[x2], abst = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        if (abst >= 15) continue;
        var rv = abst > 0.01 ? { x: (pb.x - pa.x) / abst, y: (pb.y - pa.y) / abst } : { x: 0, y: 1 }, schub = (15 - abst) / 2;
        nrPos[x1] = plus(pa, rv, -schub); nrPos[x2] = plus(pb, rv, schub);
      }
    }
    for (var k = 0; k < n; k++) {
      var np = nrPos[k];
      o.push('<circle class="br-nrk" cx="' + n1(np.x) + '" cy="' + n1(np.y) + '" r="6.5"/>');
      o.push(text(np.x, np.y, String(k + 1), 'br-nr', ' text-anchor="middle" dominant-baseline="central"'));
    }

    var yL = lo.y - 30, xB = ru.x + 36;
    o.push('<path class="br-bem" d="M' + n1(lo.x) + ' ' + n1(yL - 4) + 'V' + n1(yL + 4) + 'M' + n1(ru.x) + ' ' + n1(yL - 4) + 'V' + n1(yL + 4) + 'M' + n1(lo.x) + ' ' + n1(yL) + 'H' + n1(ru.x) + '"/>');
    o.push(text((lo.x + ru.x) / 2, yL - 9, 'Länge ' + mm(bb.laenge), 'br-mass br-gesamt', ' text-anchor="middle" dominant-baseline="central"'));
    o.push('<path class="br-bem" d="M' + n1(xB - 4) + ' ' + n1(lo.y) + 'H' + n1(xB + 4) + 'M' + n1(xB - 4) + ' ' + n1(ru.y) + 'H' + n1(xB + 4) + 'M' + n1(xB) + ' ' + n1(lo.y) + 'V' + n1(ru.y) + '"/>');
    var ym = (lo.y + ru.y) / 2;
    o.push(text(xB + 13, ym, 'Breite ' + mm(bb.breite), 'br-mass br-gesamt', ' text-anchor="middle" dominant-baseline="central" transform="rotate(-90 ' + n1(xB + 13) + ' ' + n1(ym) + ')"'));
    o.push('</svg>');
    return o.join('');
  }

  /* Übersicht der ganzen Stiege. teile: [{ punkte, nr, klasse }] in gemeinsamen Koordinaten. */
  function uebersicht(teile, opt) {
    opt = opt || {};
    var W = opt.W || 360, alle = [];
    teile.forEach(function (t) { t.punkte.forEach(function (p) { alle.push(p); }); });
    if (!alle.length) return '';
    var R = einpassen(alle, W, { l: 30, r: 30, t: 30, b: 34 }, opt.maxH || 520, false), o = [];
    o.push('<svg class="plan" viewBox="0 0 ' + W + ' ' + n1(R.H) + '" role="img" aria-label="Übersicht der Stiege von oben">');
    teile.forEach(function (t) {
      var S = t.punkte.map(R.T), c = mitte(S);
      o.push('<g class="ub ' + esc(t.klasse || '') + '" data-stufe="' + (t.nr - 1) + '"><polygon points="' + pfad(S) + '"/>' +
        text(c.x, c.y, String(t.nr), 'ub-nr', ' text-anchor="middle" dominant-baseline="central"') + '</g>');
    });
    var erst = teile[0].punkte.map(R.T), am = zw(erst[0], erst[1], 0.5), an = aussen(erst[0], erst[1], mitte(erst)), ap = plus(am, an, 16);
    o.push(text(ap.x, ap.y, 'Antritt', 'sk-txt', ' text-anchor="middle" dominant-baseline="central"'));
    o.push('</svg>');
    return o.join('');
  }

  /* Schnitt durch die gefaltete Vorderkante mit den eingestellten Maßen. */
  function profil(e) {
    var ue = begrenzen(e.ueberstand, 0, 90), sch = begrenzen(e.schuerze, 0, 110), rk = sch > 0 ? begrenzen(e.rueckkantung, 0, 80) : 0;
    var st = begrenzen(e.staerke, 3, 40), alt = begrenzen(e.altUeberstand, 0, 70), setz = begrenzen(e.setzstufe, 0, 40);
    var W = 360, s = Math.min(2, 112 / Math.max(ue + setz, 1)), xR = 196, yT = 78, nase = alt > 0 ? 22 * s : 0;
    var xN = xR - setz * s, xV = xN - ue * s, yO = yT - st * s, yU = yO + Math.max(sch, st) * s;
    var H = Math.max(yU + 64, yT + nase + 96), o = [], d = st * s;
    o.push('<svg class="profil" viewBox="0 0 ' + W + ' ' + n1(H) + '" role="img" aria-label="Schnitt durch die Stufenkante">');
    var alte = alt > 0
      ? [[xR, H - 8], [xR, yT + nase], [xR - alt * s, yT + nase], [xR - alt * s, yT], [W - 8, yT], [W - 8, H - 8]]
      : [[xR, H - 8], [xR, yT], [W - 8, yT], [W - 8, H - 8]];
    o.push('<polygon class="pr-alt" points="' + alte.map(function (p) { return n1(p[0]) + ',' + n1(p[1]); }).join(' ') + '"/>');
    if (setz > 0) o.push('<rect class="pr-setz" x="' + n1(xN) + '" y="' + n1(yT + nase) + '" width="' + n1(setz * s) + '" height="' + n1(H - 8 - yT - nase) + '"/>');
    var b;
    if (sch <= 0) b = [[xV, yO], [W - 8, yO], [W - 8, yT], [xV, yT]];
    else if (rk <= 0) b = [[xV, yO], [W - 8, yO], [W - 8, yT], [xV + d, yT], [xV + d, yU], [xV, yU]];
    else b = [[xV, yO], [W - 8, yO], [W - 8, yT], [xV + d, yT], [xV + d, yU - d], [xV + rk * s, yU - d], [xV + rk * s, yU], [xV, yU]];
    o.push('<polygon class="pr-brett" points="' + b.map(function (p) { return n1(p[0]) + ',' + n1(p[1]); }).join(' ') + '"/>');
    if (sch > 0) {
      o.push('<line class="pr-gehrung" x1="' + n1(xV) + '" y1="' + n1(yO) + '" x2="' + n1(xV + d) + '" y2="' + n1(yT) + '"/>');
      if (rk > 0) o.push('<line class="pr-gehrung" x1="' + n1(xV) + '" y1="' + n1(yU) + '" x2="' + n1(xV + d) + '" y2="' + n1(yU - d) + '"/>');
    }
    var lst = G.leiste(e);
    if (lst.noetig) {
      var lx1 = xV + d, lx2 = alt > 0 ? xR - alt * s : xN, ly1 = yT, ly2 = rk > 0 ? yU - d : yU;
      if (lx2 - lx1 > 2 && ly2 - ly1 > 2) {
        o.push('<rect class="pr-leiste" x="' + n1(lx1) + '" y="' + n1(ly1) + '" width="' + n1(lx2 - lx1) + '" height="' + n1(ly2 - ly1) + '"/>');
        o.push('<path class="pr-leistex" d="M' + n1(lx1) + ' ' + n1(ly1) + 'L' + n1(lx2) + ' ' + n1(ly2) + 'M' + n1(lx2) + ' ' + n1(ly1) + 'L' + n1(lx1) + ' ' + n1(ly2) + '"/>');
        o.push('<line class="pr-zeiger" x1="' + n1(lx2 - 4) + '" y1="' + n1(yT + 13) + '" x2="' + n1(xR + 7) + '" y2="' + n1(yT + 13) + '"/>');
        o.push(text(xR + 10, yT + 17, 'Leiste ' + n1(lst.tiefe) + ' × ' + n1(lst.hoehe), 'pr-txt pr-fett', ''));
      }
    }
    var yM = yO - 14;
    o.push('<path class="pr-bem" d="M' + n1(xV) + ' ' + n1(yM - 4) + 'V' + n1(yM + 4) + 'M' + n1(xN) + ' ' + n1(yM - 4) + 'V' + n1(yM + 4) + 'M' + n1(xV) + ' ' + n1(yM) + 'H' + n1(xN) + '"/>');
    o.push('<line class="pr-hilf" x1="' + n1(xN) + '" y1="' + n1(yM) + '" x2="' + n1(xN) + '" y2="' + n1(yT + nase + 30) + '"/>');
    o.push(text((xV + xN) / 2, yM - 12, 'Überstand ' + mm(e.ueberstand || 0), 'pr-txt pr-fett', ' text-anchor="middle"'));
    o.push(text(W - 12, yO - 8, 'Parkett ' + n1(e.staerke || 0), 'pr-txt', ' text-anchor="end"'));
    if (sch > 0) {
      var xS = xV - 12;
      o.push('<path class="pr-bem" d="M' + n1(xS - 4) + ' ' + n1(yO) + 'H' + n1(xS + 4) + 'M' + n1(xS - 4) + ' ' + n1(yU) + 'H' + n1(xS + 4) + 'M' + n1(xS) + ' ' + n1(yO) + 'V' + n1(yU) + '"/>');
      o.push(text(xS - 8, (yO + yU) / 2, 'Schürze ' + mm(e.schuerze || 0), 'pr-txt', ' text-anchor="end" dominant-baseline="central"'));
    }
    if (rk > 0) {
      var yK = yU + 14;
      o.push('<path class="pr-bem" d="M' + n1(xV) + ' ' + n1(yK - 4) + 'V' + n1(yK + 4) + 'M' + n1(xV + rk * s) + ' ' + n1(yK - 4) + 'V' + n1(yK + 4) + 'M' + n1(xV) + ' ' + n1(yK) + 'H' + n1(xV + rk * s) + '"/>');
      o.push(text(xV + rk * s + 2, yK + 20, 'Rückkantung ' + mm(e.rueckkantung || 0), 'pr-txt', ' text-anchor="end"'));
    }
    o.push(text(W - 20, yT + 44, 'alte Stufe', 'pr-txt', ' text-anchor="end"'));
    if (alt > 0) o.push(text(xR + 8, yT + nase + 18, 'alter Überstand ' + mm(e.altUeberstand), 'pr-txt', ''));
    o.push(text(xR + 8, H - 20, setz > 0 ? 'neue Setzstufe ' + n1(e.setzstufe) : 'Setzstufe', 'pr-txt', ''));
    o.push('</svg>');
    return o.join('');
  }

  return { messskizze: messskizze, brett: brett, uebersicht: uebersicht, profil: profil, mm: mm, esc: esc, grad: gradTxt, winkelText: winkelText };
});
