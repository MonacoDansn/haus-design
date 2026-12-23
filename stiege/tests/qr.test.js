// Aufruf: node --test stiege/tests/qr.test.js
// Ob ein Lesegerät den Code wirklich versteht, prüft zusätzlich stiege/tests/qr_lesen.py mit einem fremden Leser.
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../qr.js');

test('Prüfbytes stimmen mit dem bekannten Lehrbeispiel überein', () => {
  // HELLO WORLD in Version 1-M: 16 Datenbytes, 10 Prüfbytes
  const daten = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
  assert.deepEqual(Q.rs(daten, 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

test('Formatangabe für Fehlerstufe L entspricht der Normtabelle', () => {
  assert.equal(Q.formatBits(0).toString(2).padStart(15, '0'), '111011111000100');
  assert.equal(Q.formatBits(1).toString(2).padStart(15, '0'), '111001011110011');
});

test('Versionsangabe entspricht der Normtabelle', () => {
  assert.equal(Q.versionBits(7).toString(2).padStart(18, '0'), '000111110010010100');
  assert.equal(Q.versionBits(8).toString(2).padStart(18, '0'), '001000010110111100');
});

test('Die Größe des Codes richtet sich nach der Länge des Textes', () => {
  const v = (n) => Q.matrix('x'.repeat(n)).version;
  assert.deepEqual([17, 18, 32, 33, 134, 135, 154, 155, 230, 231, 271].map(v), [1, 2, 2, 3, 6, 7, 7, 8, 9, 10, 10]);
  assert.equal(Q.matrix('x'.repeat(17)).groesse, 21);
  assert.equal(Q.matrix('x'.repeat(155)).groesse, 49);
});

test('Umlaute zählen als zwei Bytes', () => {
  assert.equal(Q.matrix('ä'.repeat(8)).version, 1);    // 16 Bytes
  assert.equal(Q.matrix('ä'.repeat(9)).version, 2);    // 18 Bytes
});

test('Zu langer Text wird abgelehnt statt abgeschnitten', () => {
  assert.throws(() => Q.matrix('x'.repeat(5000)), /zu lang/);
});

const SUCHER = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
function ausschnitt(m, zeile, spalte) {
  return SUCHER.map((_, z) => m.punkte[zeile + z].slice(spalte, spalte + 7).join(''));
}

for (const laenge of [5, 60, 151, 260]) {
  test('Aufbau bei ' + laenge + ' Zeichen: Suchmuster, Taktlinien und Formatangabe sitzen richtig', () => {
    const m = Q.matrix('h'.repeat(laenge)), n = m.groesse;
    assert.equal(n, 17 + 4 * m.version);
    assert.equal(m.punkte.length, n); m.punkte.forEach(z => assert.equal(z.length, n));
    assert.deepEqual(ausschnitt(m, 0, 0), SUCHER, 'oben links');
    assert.deepEqual(ausschnitt(m, 0, n - 7), SUCHER, 'oben rechts');
    assert.deepEqual(ausschnitt(m, n - 7, 0), SUCHER, 'unten links');
    for (let i = 0; i < n; i++) {                       // heller Rand um die Suchmuster
      if (i < 8) { assert.equal(m.punkte[7][i], 0); assert.equal(m.punkte[i][7], 0); assert.equal(m.punkte[7][n - 1 - i], 0); assert.equal(m.punkte[n - 8][i], 0); }
    }
    for (let i = 8; i < n - 8; i++) {                   // Taktlinien wechseln hell und dunkel
      assert.equal(m.punkte[6][i], (i + 1) % 2, 'Taktzeile bei ' + i);
      assert.equal(m.punkte[i][6], (i + 1) % 2, 'Taktspalte bei ' + i);
    }
    assert.equal(m.punkte[n - 8][8], 1, 'der feste dunkle Punkt');
    // Formatangabe neben dem Suchmuster oben links zurücklesen
    const f = Q.formatBits(m.maske), bit = (i) => (f >>> i) & 1;
    const gelesen = [];
    for (let i = 0; i <= 5; i++) gelesen.push(m.punkte[i][8]);
    gelesen.push(m.punkte[7][8], m.punkte[8][8], m.punkte[8][7]);
    for (let i = 9; i < 15; i++) gelesen.push(m.punkte[8][14 - i]);
    assert.deepEqual(gelesen, Array.from({ length: 15 }, (_, i) => bit(i)), 'Formatangabe passt zur gewählten Maske');
    assert.ok(m.maske >= 0 && m.maske <= 7);
  });
}

test('Das Bild hat einen hellen Rand von vier Punkten und ist ein vollständiges SVG', () => {
  const m = Q.matrix('https://example.org/'), svg = Q.svg('https://example.org/');
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
  assert.ok(svg.includes('viewBox="0 0 ' + (m.groesse + 8) + ' ' + (m.groesse + 8) + '"'));
  assert.doesNotMatch(svg, /NaN|undefined/);
  assert.doesNotMatch(svg, /example\.org/, 'der Text selbst steht nicht lesbar im Bild');
});
