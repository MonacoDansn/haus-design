// Aufruf: node --test stiege/tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../geometrie.js');

const nah = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' erwartet ' + b + ', ist ' + a);
const P = G.P;

function alleAbstaendeGleich(a, b, tol = 1e-5) {
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) nah(G.dist(a[i], a[j]), G.dist(b[i], b[j]), tol, 'Abstand ' + i + '-' + j);
}

// Stufen laut Einreichplan (mm im Stiegenschacht)
const T3 = [P(0, 1070), P(630, 0), P(1000, 0), P(1000, 260), P(0, 1220)];   // Eckstufe
const T4 = [P(0, 1220), P(1000, 260), P(1000, 880), P(0, 1330)];            // gewendelt

test('Rechteck 1000 x 250 wird exakt gelöst', () => {
  const r = G.loesen('viereck', { v: 1000, h: 1000, l: 250, r: 250, d1: Math.hypot(1000, 250) });
  assert.equal(r.ok, true);
  nah(r.punkte[2].x, 1000); nah(r.punkte[2].y, 250);
  nah(r.punkte[3].x, 0); nah(r.punkte[3].y, 250);
  assert.equal(r.konvex, true);
  assert.equal(r.kontrolle.length, 0);
});

test('Gewendelte Stufe: Maße hin und zurück ergeben dieselbe Form', () => {
  const m = G.masseAus('viereck', T4);
  const r = G.loesen('viereck', m);
  assert.equal(r.ok, true);
  alleAbstaendeGleich(r.punkte, T4);
  nah(r.maxAbw, 0, 1e-6);
  assert.ok(G.flaeche(r.punkte) > 0, 'gegen den Uhrzeigersinn');
});

test('Eckstufe rechts: fünf Ecken aus sieben Maßen', () => {
  const m = G.masseAus('eck_rechts', T3);
  delete m.d3;
  const r = G.loesen('eck_rechts', m);
  assert.equal(r.ok, true);
  alleAbstaendeGleich(r.punkte, T3);
  const w = G.winkel(r.punkte);
  nah(w[2], 90, 1e-6, 'Wandecke');
});

test('Eckstufe links ist das Spiegelbild', () => {
  const sp = G.spiegeln(T3);                              // VL, VR, E, HR, HL gespiegelt
  const links = [sp[1], sp[0], sp[4], sp[3], sp[2]];      // VL, VR, HR, HL, E
  assert.ok(G.flaeche(links) > 0);
  const r = G.loesen('eck_links', G.masseAus('eck_links', links));
  assert.equal(r.ok, true);
  alleAbstaendeGleich(r.punkte, links);
  nah(r.maxAbw, 0, 1e-6);
});

test('Fehlende Pflichtmaße werden genannt, die Kontrolle ist freiwillig', () => {
  const r = G.loesen('viereck', { v: 1000, h: 1000 });
  assert.equal(r.ok, false);
  assert.deepEqual(r.fehlend.sort(), ['d1', 'l', 'r']);
});

test('Unmögliche Maße werden als Konflikt gemeldet', () => {
  const r = G.loesen('viereck', { v: 1000, h: 1000, l: 250, r: 250, d1: 1400 });
  assert.equal(r.ok, false);
  assert.deepEqual(r.konflikt.sort(), ['d1', 'r', 'v']);
  assert.match(r.fehler[0], /nachmessen/);
});

test('Null, negative und nicht numerische Werte sind ungültig', () => {
  const r = G.loesen('viereck', { v: 0, h: 1000, l: -5, r: 250, d1: NaN });
  assert.equal(r.ok, false);
  assert.deepEqual(r.ungueltig.sort(), ['d1', 'l', 'v']);
});

test('Kontrolldiagonale zeigt den Messfehler und verteilt ihn', () => {
  const m = G.masseAus('viereck', T4);
  m.d2 += 6;
  const r = G.loesen('viereck', m);
  assert.equal(r.ok, true);
  nah(r.kontrolle[0].abw, 6, 1e-6);
  nah(r.maxAbw, 6, 1e-6);
  const groessterRest = Math.max(...Object.values(r.rest).map(Math.abs));
  assert.ok(groessterRest < 4, 'Ausgleich verteilt den Fehler, Rest ' + groessterRest);
});

test('Knapp nicht aufgehendes Dreieck (1 mm) wird toleriert', () => {
  const r = G.loesen('viereck', { v: 1000, h: 1000, l: 250, r: 250, d1: 1251 });
  assert.equal(r.ok, true);
});

test('Versetzen: Überstand vorne, Wandfugen seitlich', () => {
  const R = [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)];
  const F = G.versetzen(R, [30, -3, 0, -3]);
  nah(F[0].x, 3); nah(F[0].y, -30);
  nah(F[1].x, 997); nah(F[1].y, -30);
  nah(F[2].x, 997); nah(F[2].y, 250);
  nah(F[3].x, 3); nah(F[3].y, 250);
});

test('Zugabe vorne aus Überstand, neuer Setzstufe und altem Überstand', () => {
  nah(G.zugabeVorne({ ueberstand: 30, setzstufe: 0, altUeberstand: 0 }), 30);
  nah(G.zugabeVorne({ ueberstand: 30, setzstufe: 11, altUeberstand: 20 }), 21);
});

test('Fertige Trittfläche: gerade Stufe 1000 x 250 wird 994 x 280', () => {
  const R = [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)];
  const e = { ueberstand: 30, setzstufe: 0, altUeberstand: 0, fugeWand: 3, fugeHinten: 0 };
  const f = G.fertig('viereck', R, e, { links: 'wand', rechts: 'wand' });
  nah(f.punkte[0].x, 0); nah(f.punkte[0].y, 0);
  nah(f.punkte[1].x, 994); nah(f.punkte[2].y, 280); nah(f.punkte[3].x, 0);
});

test('Offene Seite bekommt die Zugabe statt der Wandfuge', () => {
  const R = [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)];
  const e = { ueberstand: 30, fugeWand: 3 };
  const f = G.fertig('viereck', R, e, { links: 'offen', zugabeLinks: 20, rechts: 'wand' });
  nah(f.punkte[1].x, 1000 + 20 - 3);
});

test('Gewendelte Stufe: die neue Vorderkante folgt den Wandlinien', () => {
  // Wände laufen nach vorne zusammen: links durch (0,0) und (-50,300), rechts durch (800,0) und (900,300)
  const L = [P(0, 0), P(800, 0), P(900, 300), P(-50, 300)];
  const e = { ueberstand: 30, fugeWand: 0, fugeHinten: 0 };
  const f = G.fertig('viereck', L, e, {});
  const w0 = G.winkel(L), w1 = G.winkel(f.punkte);
  for (let i = 0; i < 4; i++) nah(w1[i], w0[i], 1e-6, 'Winkel ' + i);
  nah(f.punkte[1].x, 785, 1e-6, 'neue Vorderkante');     // 5 mm links und 10 mm rechts kürzer
  nah(f.punkte[2].y, 330, 1e-6, 'Tiefe');
});

test('Fast gleichlaufende Nachbarkanten erzeugen keine Ausreißer', () => {
  // Wandkopf liegt in der Flucht der Vorderkante (Winkel an VL 180 Grad), wie bei der ersten Wendelstufe laut Plan
  const T2 = G.lokal([P(0, 970), P(0, 0), P(630, 0), P(0, 1070)]);
  const f = G.fertig('viereck', T2, { ueberstand: 30, fugeWand: 3, fugeHinten: 0 }, {});
  f.punkte.forEach(p => assert.ok(Math.abs(p.x) < 1200 && Math.abs(p.y) < 1200, 'Punkt bleibt in der Nähe: ' + p.x + ' / ' + p.y));
});

test('Abwicklung gerade Stufe: Schürze und Rückkantung unter der Vorderkante', () => {
  const F = [P(0, 0), P(994, 0), P(994, 280), P(0, 280)];
  const a = G.abwicklung('viereck', F, 45, 25);
  nah(a.bbox.laenge, 994); nah(a.bbox.breite, 280 + 45 + 25);
  nah(a.bbox.minY, -70);
  assert.equal(a.falze.length, 2);
  assert.equal(a.kontur.length, a.namen.length);
  assert.equal(a.kontur.length, 8);
  assert.ok(G.flaeche(a.kontur) > 0);
  nah(G.flaeche(a.kontur), 994 * 350, 1e-6);
});

test('Abwicklung ohne Rückkantung und ganz ohne Schürze', () => {
  const F = [P(0, 0), P(994, 0), P(994, 280), P(0, 280)];
  const ohneRueck = G.abwicklung('viereck', F, 45, 0);
  assert.equal(ohneRueck.falze.length, 1);
  nah(ohneRueck.bbox.breite, 325);
  const flach = G.abwicklung('viereck', F, 0, 25);
  assert.equal(flach.falze.length, 0);
  assert.equal(flach.kontur.length, 4);
});

test('Rückkantung spiegelt schräge Seiten', () => {
  // Trapez: linke Seite läuft nach hinten auseinander (x wird kleiner), rechte Seite gerade
  const F = [P(0, 0), P(500, 0), P(500, 300), P(-150, 300)];
  const a = G.abwicklung('viereck', F, 40, 20);
  const unten = a.kontur.filter(p => Math.abs(p.y + 60) < 1e-9);
  assert.equal(unten.length, 2);
  const xs = unten.map(p => p.x).sort((x, y) => x - y);
  nah(xs[0], -10); nah(xs[1], 500);
});

test('Eckstufe: Abwicklung hat keine ungültigen Zahlen', () => {
  const e = { ueberstand: 30, fugeWand: 3, fugeHinten: 0 };
  const f = G.fertig('eck_rechts', G.lokal(T3), e, {});
  const a = G.abwicklung('eck_rechts', f.punkte, 45, 25);
  a.kontur.forEach(p => assert.ok(isFinite(p.x) && isFinite(p.y)));
  assert.ok(a.bbox.laenge > 1000 && a.bbox.breite > 400);
  assert.ok(G.flaeche(a.kontur) > 0);
});

test('Kette: die Stiege laut Plan dreht um 90 Grad nach links', () => {
  const plan = [
    ['viereck', [P(-280, 970), P(-280, 0), P(0, 0), P(0, 970)]],
    ['viereck', [P(0, 970), P(0, 0), P(630, 0), P(0, 1070)]],
    ['eck_rechts', T3],
    ['viereck', T4],
    ['viereck', [P(0, 1330), P(1000, 880), P(1000, 1440), P(0, 1440)]],
    ['viereck', [P(0, 1440), P(1000, 1440), P(1000, 1690), P(0, 1690)]]
  ];
  const k = G.kette(plan.map(([form, p]) => ({ form, punkte: G.lokal(p) })), 0);
  nah(k.drehung, 90, 1e-6);
  assert.equal(k.teile.length, 6);
  // letzte Stufe liegt deckungsgleich zum Plan (bis auf Drehung und Verschiebung)
  alleAbstaendeGleich(k.teile[5], plan[5][1]);
  nah(G.dist(k.teile[5][0], k.teile[0][0]), G.dist(plan[5][1][0], plan[0][1][0]), 1e-5);
});

test('Hinweise: zu wenig Platz für die Schürze, zu lange Rückkantung', () => {
  assert.equal(G.hinweise({ ueberstand: 30, schuerze: 45, rueckkantung: 25, staerke: 11 }).length, 0);
  const a = G.hinweise({ ueberstand: 30, schuerze: 45, rueckkantung: 25, staerke: 11, altUeberstand: 25 });
  assert.equal(a.length, 1); assert.match(a[0].text, /zurückschneiden/);
  const b = G.hinweise({ ueberstand: 20, schuerze: 45, rueckkantung: 25, staerke: 11 });
  assert.match(b[0].text, /Rückkantung/);
});

test('DXF enthält Kontur, Gehrungslinien und den Namen', () => {
  const F = [P(0, 0), P(994, 0), P(994, 280), P(0, 280)];
  const a = G.abwicklung('viereck', F, 45, 25);
  const d = G.dxf([{ name: 'Stufe 6', abw: a }]);
  assert.equal((d.match(/\r\nLINE\r\n/g) || []).length, 8 + 2);
  assert.match(d, /GEHRUNG/); assert.match(d, /Stufe 6/); assert.match(d, /EOF\r\n$/);
});

test('Leiste zur Hinterfütterung: Hohlraum hinter der Schürze', () => {
  const e = { ueberstand: 30, schuerze: 45, rueckkantung: 25, staerke: 11, altUeberstand: 0, setzstufe: 0 };
  const l = G.leiste(e);
  nah(l.tiefe, 19); nah(l.hoehe, 23);
  assert.equal(l.noetig, true); assert.equal(l.mitAlterKante, false);
  nah(G.leiste({ ...e, rueckkantung: 0 }).hoehe, 34, 1e-9, 'ohne Rückkantung bis zur Unterkante');
  nah(G.leiste({ ...e, setzstufe: 11 }).tiefe, 19, 1e-9, 'neue Setzstufe ändert den Hohlraum nicht');
  const alt = G.leiste({ ...e, altUeberstand: 20 });
  nah(alt.tiefe, -1); assert.equal(alt.noetig, false); assert.equal(alt.mitAlterKante, true);
  assert.equal(G.leiste({ ...e, schuerze: 0 }).noetig, false);
  assert.equal(G.leiste({}).noetig, false);
});

// ---------- Winkel als Maße ----------
const KANTEN4 = ['v', 'h', 'l', 'r'];
const nur = (m, keys) => Object.fromEntries(keys.map(k => [k, m[k]]));

test('Maße aus einer Form enthalten auch die Innenwinkel aller Ecken', () => {
  const m = G.masseAus('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(10, 250)]);
  nah(m.wVL, 87.7094, 1e-3); nah(m.wVR, 90); nah(m.wHR, 90); nah(m.wHL, 92.2906, 1e-3);
  assert.deepEqual(G.FORMEN.eck_rechts.masse.filter(x => x.art === 'winkel').map(x => x.key), ['wVL', 'wVR', 'wE', 'wHR', 'wHL']);
});

test('Ein Winkel ersetzt die Diagonale: Rechteck aus vier Kanten und einem rechten Winkel', () => {
  const r = G.loesen('viereck', { v: 1000, h: 1000, l: 250, r: 250, wVL: 90 });
  assert.equal(r.ok, true);
  nah(r.punkte[2].x, 1000, 1e-6); nah(r.punkte[2].y, 250, 1e-6); nah(r.punkte[3].x, 0, 1e-6); nah(r.punkte[3].y, 250, 1e-6);
  assert.equal(r.kontrolle.length, 0);
});

test('Gewendelte Stufe: jeder der vier Winkel allein ergibt mit den Kanten dieselbe Form', () => {
  const m = G.masseAus('viereck', T4);
  for (const w of ['wVL', 'wVR', 'wHR', 'wHL']) {
    const r = G.loesen('viereck', nur(m, KANTEN4.concat([w])));
    assert.equal(r.ok, true, w);
    alleAbstaendeGleich(r.punkte, T4, 1e-5);
    assert.ok(G.flaeche(r.punkte) > 0 && r.konvex, w + ' richtig herum');
  }
  // auch die zweite Diagonale allein reicht jetzt
  alleAbstaendeGleich(G.loesen('viereck', nur(m, KANTEN4.concat(['d2']))).punkte, T4, 1e-5);
});

test('Winkel zusätzlich zur Diagonale ist eine Kontrolle, in Grad und in Millimeter', () => {
  const m = G.masseAus('viereck', [P(0, 0), P(1090, 0), P(1090, 252), P(0, 252)]);
  const r = G.loesen('viereck', { ...nur(m, KANTEN4.concat(['d1'])), wVL: 90.5 });
  assert.equal(r.ok, true);
  assert.equal(r.kontrolle.length, 1);
  const k = r.kontrolle[0];
  assert.deepEqual([k.key, k.winkel], ['wVL', true]);
  nah(k.berechnet, 90, 1e-6); nah(k.abwGrad, 0.5, 1e-6);
  // 0,5° an der Ecke VL: die Diagonale VR nach HL wird um v·l·sin(90°)/d·0,5° = 2,14 mm länger
  nah(k.abw, 1090 * 252 / Math.hypot(1090, 252) * 0.5 * Math.PI / 180, 0.02);
  nah(r.maxAbw, k.abw, 1e-9);
  // der Ausgleich verteilt den Widerspruch auf Winkel und Strecken
  assert.ok(Math.abs(r.rest.wVL) > 0.05 && Math.abs(r.rest.wVL) < 0.5, 'Rest am Winkel ' + r.rest.wVL);
  assert.ok(Math.abs(r.rest.d1) > 0.05, 'Rest an der Diagonale ' + r.rest.d1);
});

test('Stimmige Winkel und Strecken zusammen verändern die Form nicht', () => {
  const r = G.loesen('viereck', G.masseAus('viereck', T4));
  assert.equal(r.ok, true);
  assert.equal(r.kontrolle.length, 5, 'zweite Diagonale und vier Winkel als Kontrolle');
  nah(r.maxAbw, 0, 1e-6);
  alleAbstaendeGleich(r.punkte, T4, 1e-5);
});

test('Was fehlt: Kanten immer, die Diagonale nur, wenn auch kein Winkel da ist', () => {
  const ohne = G.loesen('viereck', { v: 1000, h: 1000, l: 250, r: 250 });
  assert.deepEqual([ohne.ok, ohne.fehlend, ohne.winkelStatt], [false, ['d1'], true]);
  const kante = G.loesen('viereck', { v: 1000, h: 1000, l: 250, wVL: 90 });
  assert.deepEqual([kante.ok, kante.fehlend, kante.winkelStatt], [false, ['r'], false]);
  assert.deepEqual(G.loesen('viereck', { wVL: 90 }).fehlend.sort(), ['h', 'l', 'r', 'v']);
});

test('Winkel müssen zwischen 0 und 180 Grad liegen und zu den Kanten passen', () => {
  assert.deepEqual(G.loesen('viereck', { v: 1000, h: 1000, l: 250, r: 250, wVL: 180 }).ungueltig, ['wVL']);
  assert.deepEqual(G.loesen('viereck', { v: 1000, h: 1000, l: 250, r: 250, wVL: 0 }).ungueltig, ['wVL']);
  // bei 30° an VL liegt HL so weit rechts, dass r und h es nicht mehr erreichen
  const r = G.loesen('viereck', { v: 1000, h: 400, l: 250, r: 250, wVL: 30 });
  assert.equal(r.ok, false);
  assert.ok(r.konflikt.includes('wVL'), 'der Winkel wird als Teil des Widerspruchs genannt: ' + r.konflikt);
});

test('Eckstufe: zwei Winkel ersetzen beide Diagonalen', () => {
  const m = G.masseAus('eck_rechts', T3), kanten = ['v', 'h', 'l', 'r1', 'r2'];
  for (const paar of [['wVR', 'wHL'], ['wE', 'd2'], ['wVR', 'wE'], ['wVL', 'wHR'], ['d1', 'wHL']]) {
    const r = G.loesen('eck_rechts', nur(m, kanten.concat(paar)));
    assert.equal(r.ok, true, paar.join(' + '));
    alleAbstaendeGleich(r.punkte, T3, 1e-5);
  }
  // nur ein Maß zur Aussteifung reicht bei fünf Ecken nicht
  const eins = G.loesen('eck_rechts', nur(m, kanten.concat(['wVR'])));
  assert.deepEqual([eins.ok, eins.fehlend, eins.winkelStatt], [false, ['d1', 'd2'], true]);
  // diese beiden Winkel legen die Form nicht Schritt für Schritt fest: Die Seite verlangt dann die Diagonalen
  assert.deepEqual(G.loesen('eck_rechts', nur(m, kanten.concat(['wE', 'wHR']))).fehlend, ['d1', 'd2']);
});
