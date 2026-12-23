/* Stiege aufmessen: erzeugt einen QR-Code als SVG, ohne fremde Bibliothek. Läuft im Browser und in Node.
   Gebraucht wird er, um ein zweites Gerät zu verbinden: Der Code enthält die Adresse der Seite samt Zugriffstoken.
   Umfang: Bytemodus, Fehlerstufe L, Versionen 1 bis 15 (bis 520 Bytes). Aufbau nach ISO/IEC 18004. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StiegeQr = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Fehlerstufe L, Index = Version: Prüfbytes je Block und Anzahl der Blöcke
  var PRUEF_JE_BLOCK = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22];
  var BLOECKE = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6];
  var MAX_VERSION = 15;

  /* ---------- Rechnen im Körper GF(256), Reed-Solomon ---------- */
  function mal(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; }
    return z;
  }
  function teiler(grad) {
    var r = [], wurzel = 1, i, j;
    for (i = 0; i < grad - 1; i++) r.push(0);
    r.push(1);
    for (i = 0; i < grad; i++) {
      for (j = 0; j < r.length; j++) { r[j] = mal(r[j], wurzel); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
      wurzel = mal(wurzel, 2);
    }
    return r;
  }
  function rest(daten, t) {
    var r = t.map(function () { return 0; });
    daten.forEach(function (b) {
      var f = b ^ r.shift();
      r.push(0);
      t.forEach(function (c, i) { r[i] ^= mal(c, f); });
    });
    return r;
  }
  /* Prüfbytes zu einer Folge von Datenbytes */
  function rs(daten, anzahl) { return rest(daten, teiler(anzahl)); }

  /* ---------- Kennzahlen je Version ---------- */
  function rohModule(v) {
    var r = (16 * v + 128) * v + 64;
    if (v >= 2) { var a = Math.floor(v / 7) + 2; r -= (25 * a - 10) * a - 55; if (v >= 7) r -= 36; }
    return r;
  }
  function datenWorte(v) { return Math.floor(rohModule(v) / 8) - PRUEF_JE_BLOCK[v] * BLOECKE[v]; }
  function ausrichtung(v) {
    if (v === 1) return [];
    var a = Math.floor(v / 7) + 2, schritt = Math.ceil((v * 4 + 4) / (a * 2 - 2)) * 2, out = [6];
    for (var p = v * 4 + 10; out.length < a; p -= schritt) out.splice(1, 0, p);
    return out;
  }
  /* 15 Bit: Fehlerstufe L und Maske, mit Prüfbits */
  function formatBits(maske) {
    var d = (1 << 3) | maske, r = d;
    for (var i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    return ((d << 10) | r) ^ 0x5412;
  }
  /* 18 Bit: Versionsnummer mit Prüfbits, ab Version 7 im Code */
  function versionBits(v) {
    var r = v;
    for (var i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25);
    return (v << 12) | r;
  }

  var MASKEN = [
    function (x, y) { return (x + y) % 2 === 0; },
    function (x, y) { return y % 2 === 0; },
    function (x, y) { return x % 3 === 0; },
    function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; },
    function (x, y) { return x * y % 2 + x * y % 3 === 0; },
    function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; },
    function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }
  ];

  /* Strafpunkte nach der Norm: je weniger, desto besser lesbar ist das Muster. */
  function strafe(m) {
    var n = m.length, p = 0, x, y, dunkel = 0;
    function lauf(holen) {
      for (var a = 0; a < n; a++) {
        var farbe = -1, lang = 0, folge = [];
        for (var b = 0; b < n; b++) {
          var w = holen(a, b);
          folge.push(w);
          if (w === farbe) { lang++; if (lang === 5) p += 3; else if (lang > 5) p++; }
          else { farbe = w; lang = 1; }
        }
        var s = folge.join('');
        for (var k = 0; k + 11 <= n; k++) {
          var t = s.substr(k, 11);
          if (t === '10111010000' || t === '00001011101') p += 40;
        }
      }
    }
    lauf(function (a, b) { return m[a][b]; });
    lauf(function (a, b) { return m[b][a]; });
    for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) {
      var c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3;
    }
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) dunkel += m[y][x];
    p += Math.floor(Math.abs(dunkel * 100 / (n * n) - 50) / 5) * 10;
    return p;
  }

  /* Ergebnis: { groesse, version, maske, punkte } mit punkte[zeile][spalte] = 1 für dunkel */
  function matrix(text) {
    var bytes = Array.prototype.slice.call(new TextEncoder().encode(String(text))), v, i, j;
    for (v = 1; v <= MAX_VERSION; v++) if (4 + (v < 10 ? 8 : 16) + 8 * bytes.length <= 8 * datenWorte(v)) break;
    if (v > MAX_VERSION) throw new Error('Der Text ist zu lang für den Code.');

    // Daten als Bitfolge: Modus, Länge, Bytes, Abschluss, Füllbytes
    var bits = [], platz = 8 * datenWorte(v);
    function anh(wert, anzahl) { for (var k = anzahl - 1; k >= 0; k--) bits.push((wert >>> k) & 1); }
    anh(4, 4); anh(bytes.length, v < 10 ? 8 : 16);
    bytes.forEach(function (b) { anh(b, 8); });
    anh(0, Math.min(4, platz - bits.length));
    anh(0, (8 - bits.length % 8) % 8);
    for (var fuell = 0xEC; bits.length < platz; fuell ^= 0xEC ^ 0x11) anh(fuell, 8);
    var worte = [];
    for (i = 0; i < bits.length; i += 8) { var w = 0; for (j = 0; j < 8; j++) w = (w << 1) | bits[i + j]; worte.push(w); }

    // In Blöcke teilen, Prüfbytes anhängen, verschränken
    var nb = BLOECKE[v], pl = PRUEF_JE_BLOCK[v], roh = Math.floor(rohModule(v) / 8);
    var kurzAnz = nb - roh % nb, kurzLen = Math.floor(roh / nb), bloecke = [], t = teiler(pl), pos = 0;
    for (i = 0; i < nb; i++) {
      var dat = worte.slice(pos, pos + kurzLen - pl + (i < kurzAnz ? 0 : 1));
      pos += dat.length;
      var pruef = rest(dat, t);
      if (i < kurzAnz) dat.push(0);                       // Platzhalter, damit alle Blöcke gleich lang sind
      bloecke.push(dat.concat(pruef));
    }
    var alle = [];
    for (i = 0; i < bloecke[0].length; i++) {
      for (j = 0; j < nb; j++) if (i !== kurzLen - pl || j >= kurzAnz) alle.push(bloecke[j][i]);
    }

    // Feste Muster
    var n = v * 4 + 17, m = [], fest = [], x, y;
    for (y = 0; y < n; y++) { m.push(new Array(n).fill(0)); fest.push(new Array(n).fill(false)); }
    function setze(px, py, dunkel) { m[py][px] = dunkel ? 1 : 0; fest[py][px] = true; }
    for (i = 0; i < n; i++) { setze(6, i, i % 2 === 0); setze(i, 6, i % 2 === 0); }
    [[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), px = c[0] + dx, py = c[1] + dy;
        if (px >= 0 && px < n && py >= 0 && py < n) setze(px, py, d !== 2 && d !== 4);
      }
    });
    var ap = ausrichtung(v), na = ap.length;
    for (i = 0; i < na; i++) for (j = 0; j < na; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) continue;   // dort sitzen die Suchmuster
      for (var ay = -2; ay <= 2; ay++) for (var ax = -2; ax <= 2; ax++) setze(ap[i] + ax, ap[j] + ay, Math.max(Math.abs(ax), Math.abs(ay)) !== 1);
    }
    function zeichneFormat(maske) {
      var f = formatBits(maske), k;
      function bit(q) { return ((f >>> q) & 1) === 1; }
      for (k = 0; k <= 5; k++) setze(8, k, bit(k));
      setze(8, 7, bit(6)); setze(8, 8, bit(7)); setze(7, 8, bit(8));
      for (k = 9; k < 15; k++) setze(14 - k, 8, bit(k));
      for (k = 0; k < 8; k++) setze(n - 1 - k, 8, bit(k));
      for (k = 8; k < 15; k++) setze(8, n - 15 + k, bit(k));
      setze(8, n - 8, true);                               // der feste dunkle Punkt
    }
    zeichneFormat(0);
    if (v >= 7) {
      var vb = versionBits(v);
      for (i = 0; i < 18; i++) {
        var an = ((vb >>> i) & 1) === 1, a = n - 11 + i % 3, b = Math.floor(i / 3);
        setze(a, b, an); setze(b, a, an);
      }
    }

    // Daten im Zickzack von unten rechts eintragen
    var nr = 0, gesamt = alle.length * 8;
    for (var rechts = n - 1; rechts >= 1; rechts -= 2) {
      if (rechts === 6) rechts = 5;
      for (var lauf = 0; lauf < n; lauf++) {
        for (j = 0; j < 2; j++) {
          x = rechts - j;
          y = ((rechts + 1) & 2) === 0 ? n - 1 - lauf : lauf;
          if (!fest[y][x] && nr < gesamt) { m[y][x] = (alle[nr >>> 3] >>> (7 - (nr & 7))) & 1; nr++; }
        }
      }
    }

    // Beste Maske wählen
    function maskiere(k) {
      for (var my = 0; my < n; my++) for (var mx = 0; mx < n; mx++) if (!fest[my][mx] && MASKEN[k](mx, my)) m[my][mx] ^= 1;
    }
    var beste = 0, wenig = Infinity;
    for (i = 0; i < 8; i++) {
      maskiere(i); zeichneFormat(i);
      var s = strafe(m);
      if (s < wenig) { wenig = s; beste = i; }
      maskiere(i);
    }
    maskiere(beste); zeichneFormat(beste);
    return { groesse: n, version: v, maske: beste, punkte: m };
  }

  /* SVG mit hellem Rand von vier Punkten, wie ihn Lesegeräte brauchen. Immer schwarz auf weiß, auch im Dunkelmodus. */
  function svg(text) {
    var q = matrix(text), n = q.groesse, rand = 4, g = n + 2 * rand, d = '';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (q.punkte[y][x]) d += 'M' + (x + rand) + ' ' + (y + rand) + 'h1v1h-1z';
    return '<svg class="qr" viewBox="0 0 ' + g + ' ' + g + '" role="img" aria-label="Code zum Scannen mit der Handykamera" shape-rendering="crispEdges">' +
      '<rect width="' + g + '" height="' + g + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  return { rs: rs, formatBits: formatBits, versionBits: versionBits, matrix: matrix, svg: svg };
});
