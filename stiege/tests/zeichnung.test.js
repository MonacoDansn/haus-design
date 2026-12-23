// Aufruf: node --test stiege/tests/zeichnung.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../geometrie.js');
const Z = require('../zeichnung.js');

const P = G.P;
const EINST = { ueberstand: 30, schuerze: 45, rueckkantung: 25, staerke: 11, fugeWand: 3, fugeHinten: 0, altUeberstand: 0, setzstufe: 0 };
const FORMEN = {
  viereck: [P(0, 1220), P(1000, 260), P(1000, 880), P(0, 1330)],
  eck_rechts: [P(0, 1070), P(630, 0), P(1000, 0), P(1000, 260), P(0, 1220)]
};
FORMEN.eck_links = (() => { const m = G.spiegeln(FORMEN.eck_rechts); return [m[1], m[0], m[4], m[3], m[2]]; })();

function sauber(svg, was) {
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), was + ': vollständiges SVG');
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/, was + ': keine ungültigen Zahlen');
}

for (const form of Object.keys(FORMEN)) {
  test('Messskizze ' + form + ' zeigt jedes Maß und jede Ecke', () => {
    const L = G.lokal(FORMEN[form]);
    const svg = Z.messskizze(form, L, { aktiv: 'd1', werte: { v: 987, d1: 1465 }, fehlend: ['h'] });
    sauber(svg, 'Messskizze');
    G.FORMEN[form].masse.forEach(m => assert.ok(svg.includes('data-key="' + m.key + '"'), 'Maß ' + m.key));
    G.FORMEN[form].ecken.forEach(e => assert.ok(svg.includes('>' + e + '</text>'), 'Ecke ' + e));
    assert.match(svg, />d1 1465</, 'Wert steht am aktiven Maß');
    assert.doesNotMatch(svg, /v 987/, 'andere Maße zeigen nur ihr Kürzel');
    assert.match(svg, /class="mass diag an[^"]*" data-key="d1"/);
  });

  test('Brettzeichnung ' + form + ' normal und gespiegelt', () => {
    const f = G.fertig(form, G.lokal(FORMEN[form]), EINST, {});
    const a = G.abwicklung(form, f.punkte, EINST.schuerze, EINST.rueckkantung);
    for (const gespiegelt of [false, true]) {
      const svg = Z.brett(form, f.punkte, a, { W: 720, gespiegelt });
      sauber(svg, 'Brett');
      assert.ok(svg.includes('Länge ' + Math.round(a.bbox.laenge)));
      assert.ok(svg.includes('Breite ' + Math.round(a.bbox.breite)));
      assert.equal((svg.match(/class="br-falz"/g) || []).length, 2);
      assert.equal((svg.match(/class="br-nrk"/g) || []).length, a.kontur.length);
    }
  });
}

test('Flaches Brett ohne Schürze hat keine Gehrungslinie', () => {
  const F = [P(0, 0), P(994, 0), P(994, 280), P(0, 280)];
  const svg = Z.brett('viereck', F, G.abwicklung('viereck', F, 0, 0), {});
  sauber(svg, 'Brett flach');
  assert.equal((svg.match(/class="br-falz"/g) || []).length, 0);
});

test('Übersicht und Profil bleiben bei Randwerten gültig', () => {
  const liste = Object.keys(FORMEN).slice(0, 2).map(form => ({ form, punkte: G.lokal(FORMEN[form]) }));
  const k = G.kette(liste, 0);
  sauber(Z.uebersicht(k.teile.map((p, i) => ({ punkte: p, nr: i + 1, klasse: 'gut' }))), 'Übersicht');
  assert.equal(Z.uebersicht([]), '');
  sauber(Z.profil(EINST), 'Profil');
  sauber(Z.profil({ ueberstand: 0, schuerze: 0, rueckkantung: 0, staerke: 0 }), 'Profil Null');
  sauber(Z.profil({ ueberstand: 500, schuerze: 900, rueckkantung: 400, staerke: 80, altUeberstand: 300, setzstufe: 200 }), 'Profil riesig');
  sauber(Z.profil({}), 'Profil leer');
});

test('Text wird maskiert', () => {
  assert.equal(Z.esc('<b>"x"&'), '&lt;b&gt;&quot;x&quot;&amp;');
});

test('Profil zeichnet die Leiste nur, wenn ein Hohlraum da ist', () => {
  const mit = Z.profil(EINST);
  assert.match(mit, /class="pr-leiste"/); assert.match(mit, /Leiste 19 × 23/);
  const ohne = Z.profil({ ...EINST, altUeberstand: 20 });
  assert.doesNotMatch(ohne, /pr-leiste/);
  assert.doesNotMatch(Z.profil({ ...EINST, schuerze: 0 }), /pr-leiste/);
});

test('Winkel werden immer mit einer Nachkommastelle und Komma geschrieben', () => {
  assert.equal(Z.grad(90), '90,0°');
  assert.equal(Z.grad(89.96), '90,0°');
  assert.equal(Z.grad(77.34), '77,3°');
  assert.equal(Z.grad(135.06), '135,1°');
});

test('Winkeltext nennt jede Ecke mit ihrem Innenwinkel', () => {
  // Rechteck: vier rechte Winkel
  assert.equal(Z.winkelText('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)]),
    'VL 90,0° · VR 90,0° · HR 90,0° · HL 90,0°');
  // Linke Wand läuft auf 250 mm um 10 mm nach rechts: arctan(10/250) = 2,29°, also 87,7° vorne und 92,3° hinten
  assert.equal(Z.winkelText('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(10, 250)]),
    'VL 87,7° · VR 90,0° · HR 90,0° · HL 92,3°');
  // Hinterkante 250 mm länger als die Vorderkante, linke Seite unter 45° nach außen
  assert.equal(Z.winkelText('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(-250, 250)]),
    'VL 135,0° · VR 90,0° · HR 90,0° · HL 45,0°');
});

test('Winkeltext der Eckstufe enthält auch die Wandecke E', () => {
  const txt = Z.winkelText('eck_rechts', FORMEN.eck_rechts);
  assert.match(txt, /^VL \d+,\d° · VR \d+,\d° · E 90,0° · HR \d+,\d° · HL \d+,\d°$/);
  const summe = txt.match(/\d+,\d/g).reduce((s, t) => s + parseFloat(t.replace(',', '.')), 0);
  assert.ok(Math.abs(summe - 540) < 0.3, 'Winkelsumme im Fünfeck 540°, gerechnet ' + summe);
});

test('Messskizze zeigt auf Wunsch den Winkel an jeder Ecke', () => {
  const recht = [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)];
  const mit = Z.messskizze('viereck', recht, { winkel: true });
  sauber(mit, 'Messskizze mit Winkeln');
  assert.equal((mit.match(/class="sk-winkel"[^>]*>90,0°<\/text>/g) || []).length, 4);
  const schief = Z.messskizze('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(10, 250)], { winkel: true });
  assert.match(schief, />87,7°<\/text>/); assert.match(schief, />92,3°<\/text>/);
  const eck = Z.messskizze('eck_rechts', G.lokal(FORMEN.eck_rechts), { winkel: true });
  sauber(eck, 'Messskizze Eckstufe mit Winkeln');
  assert.equal((eck.match(/class="sk-winkel"/g) || []).length, 5);
});

test('Messskizze ohne berechnete Form zeigt keine Winkel', () => {
  const svg = Z.messskizze('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)], { fehlend: ['d1'] });
  assert.doesNotMatch(svg, /sk-winkel|°/);
});

test('Messskizze zeigt jeden Winkel als Bogen und das aktive Winkelmaß mit Wert', () => {
  const recht = [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)];
  const ruhig = Z.messskizze('viereck', recht, {});
  sauber(ruhig, 'Messskizze');
  assert.equal((ruhig.match(/class="mass winkel frei"/g) || []).length, 4, 'ein Bogen je Ecke');
  assert.doesNotMatch(ruhig, /∠/);
  const aktiv = Z.messskizze('viereck', recht, { aktiv: 'wVL', werte: { wVL: 89.5 } });
  sauber(aktiv, 'Messskizze mit Winkel');
  assert.match(aktiv, /class="mass winkel frei an" data-key="wVL"/);
  assert.match(aktiv, />∠VL 89,5°<\/text>/);
  // die Brettzeichnung zeichnet für Winkel keine Diagonalen
  const f = G.fertig('viereck', recht, EINST, {});
  const brett = Z.brett('viereck', f.punkte, G.abwicklung('viereck', f.punkte, 45, 25), {});
  assert.equal((brett.match(/class="br-diag"/g) || []).length, 2);
});
