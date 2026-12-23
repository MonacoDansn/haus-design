// Aufruf: node --test stiege/tests/zuschnitt.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../geometrie.js');
const ZS = require('../zuschnitt.js');
const B = require('../bauplan.js');

const P = G.P;
const nah = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' erwartet ' + b + ', ist ' + a);
// Daniels Werte: Überstand 20, Schürze 40, Rückkantung 17, Fuge 1 bis 4 mm, Brett 170 nutzbar, Sägeblatt 5
const E = { ueberstand: 20, schuerze: 40, rueckkantung: 17, staerke: 11, fugeWand: 2, fugeMin: 1, fugeMax: 4, fugeHinten: 0,
  altUeberstand: 0, setzstufe: 0, brettBreite: 170, brettLaenge: 1800, blatt: 5, vorderbrett: 0 };
const GERADE = [P(0, 0), P(1092, 0), P(1093, 251), P(-1, 250)];
const SCHIEF = [P(0, 0), P(1090, 0), P(1096, 252), P(-9, 247)];
const T3 = G.lokal([P(0, 1070), P(630, 0), P(1000, 0), P(1000, 260), P(0, 1220)]);   // Eckstufe laut Plan
const T4 = G.lokal([P(0, 1220), P(1000, 260), P(1000, 880), P(0, 1330)]);            // gewendelt laut Plan

function planVon(form, pts, einst, opt) {
  const f = G.fertig(form, pts, einst || E, {});
  return { f, p: ZS.plan(form, f.punkte, f.kanten, einst || E, opt) };
}
/* Abstand eines Punktes von der Geraden durch a und b, positiv links von a nach b (im Brett). */
function abstand(p, a, b) {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  return ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l;
}

// ---------- Schnittwahl im Fugenband ----------

test('Ohne Fugenband bleibt alles beim Alten: genau die Wandfuge, gleichlaufend mit der Wand', () => {
  const roh = [P(0, 0), P(1000, 0), P(1003, 250), P(0, 250)];
  const f = G.fertig('viereck', roh, { ueberstand: 30, fugeWand: 3, fugeHinten: 0 }, {});
  assert.equal(f.kanten[1].weise, 'genau');
  nah(f.kanten[1].fugeMin, 3); nah(f.kanten[1].fugeMax, 3);
  const w0 = G.winkel(roh), w1 = G.winkel(f.punkte);
  for (let i = 0; i < 4; i++) nah(w1[i], w0[i], 1e-6, 'Winkel ' + i);
});

test('Eher groß: an der engsten Stelle bleibt die kleinste Fuge, auf ganze Millimeter gerundet', () => {
  // gerade Wände: genau 1 mm je Seite, das Brett ist 2 mm kürzer als das Wandmaß
  const g = G.fertig('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)], E, {});
  nah(g.punkte[1].x, 998); nah(g.punkte[2].y, 270);
  [1, 3].forEach(i => { nah(g.kanten[i].fugeMin, 1); nah(g.kanten[i].fugeMax, 1); });
  // krummes Wandmaß: Länge und Tiefe ganze Millimeter, engste Stelle zwischen 0,5 und 1,5 mm, hinten nie unter 0
  const k = G.fertig('viereck', [P(0, 0), P(1000.4, 0), P(1001.6, 250.3), P(0.2, 250.6)], E, {});
  nah(k.punkte[1].x, Math.round(k.punkte[1].x), 1e-9, 'Länge');
  nah(k.punkte[2].y, Math.round(k.punkte[2].y), 1e-9, 'Tiefe');
  [1, 3].forEach(i => assert.ok(k.kanten[i].fugeMin >= 0.5 - 1e-9 && k.kanten[i].fugeMin <= 1.5 + 1e-9, 'Wand ' + i + ': ' + k.kanten[i].fugeMin));
  assert.ok(k.kanten[2].fugeMin >= -1e-9 && k.kanten[2].fugeMin < 1);
});

test('Leicht schiefe Wand: gerader Schnitt 90°, die Fuge bleibt im Band', () => {
  // rechte Wand läuft auf 250 mm um 2 mm nach außen, die übrigen Kanten sind gerade
  const f = G.fertig('viereck', [P(0, 0), P(1000, 0), P(1002, 250), P(0, 250)], E, {});
  const w = G.winkel(f.punkte);
  for (let i = 0; i < 4; i++) nah(w[i], 90, 1e-6, 'Ecke ' + i + ' rechtwinklig');
  f.kanten.slice(1).forEach(k => assert.equal(k.weise, 'gerade'));
  assert.ok(f.kanten[1].fugeMin >= 0.5 - 1e-9 && f.kanten[1].fugeMax <= 4 + 1e-9, 'Fuge rechts: ' + f.kanten[1].fugeMin + ' bis ' + f.kanten[1].fugeMax);
  // Die gemeldete Fuge stimmt mit dem wirklichen Abstand zur Wandlinie überein (vorne am Überstand und hinten)
  const xr = f.kanten[3].fugeMin + f.punkte[1].x, vornX = 1000 + 2 * (-20) / 250, hintenX = 1002;
  nah(Math.min(vornX - xr, hintenX - xr), f.kanten[1].fugeMin, 0.02, 'engste Stelle');
  nah(Math.max(vornX - xr, hintenX - xr), f.kanten[1].fugeMax, 0.02, 'weiteste Stelle');
});

test('Zu schiefe Wand: Winkelschnitt, auf ganze oder halbe Grad gerundet, Fuge im Band', () => {
  // rechte Wand läuft auf 250 mm um 6 mm nach außen: 1,37°
  const f = G.fertig('viereck', [P(0, 0), P(1000, 0), P(1006, 250), P(0, 250)], E, {});
  const k = f.kanten[1], w = G.winkel(f.punkte);
  assert.ok(['ganz', 'halb'].includes(k.weise), 'gerundeter Winkel, ist ' + k.weise);
  nah((w[1] * 2) % 1, 0, 1e-6, 'Winkel an VR auf halbe Grad: ' + w[1]);
  assert.ok(k.fugeMin >= 0.5 - 1e-9 && k.fugeMax <= 4 + 1e-9, 'Fuge: ' + k.fugeMin + ' bis ' + k.fugeMax);
  assert.equal(f.kanten[3].weise, 'gerade');
});

test('Band zu schmal für jede Rundung: Schnitt gleichlaufend mit der Wand', () => {
  const f = G.fertig('viereck', [P(0, 0), P(1000, 0), P(1006.3, 250), P(0, 250)], { ...E, fugeMin: 1.9, fugeMax: 2.1 }, {});
  assert.equal(f.kanten[1].weise, 'genau');
  nah(f.kanten[1].fugeMin, f.kanten[1].fugeMax, 1e-9, 'überall gleich weit');
  assert.ok(f.kanten[1].fugeMin >= 1.4 - 1e-9 && f.kanten[1].fugeMax <= 2.1 + 1e-9);
});

test('Hinten: gerader Längsschnitt, solange die Setzstufe weniger schief läuft als das Band breit ist', () => {
  const leicht = G.fertig('viereck', [P(0, 0), P(1000, 0), P(1000, 252), P(0, 250)], E, {});
  assert.equal(leicht.kanten[2].weise, 'gerade');
  nah(leicht.punkte[2].y, leicht.punkte[3].y, 1e-9, 'Hinterkante gleichlaufend');
  assert.ok(leicht.kanten[2].fugeMin >= -1e-9 && leicht.kanten[2].fugeMax <= 3 + 1e-9);
  const stark = G.fertig('viereck', [P(0, 0), P(1000, 0), P(1000, 256), P(0, 250)], E, {});
  assert.equal(stark.kanten[2].weise, 'genau');
  nah(stark.kanten[2].fugeMax, 0, 1e-9);
  assert.ok(Math.abs(stark.punkte[2].y - stark.punkte[3].y) > 5);
});

test('Die fertige Fläche stößt nirgends an eine Wand', () => {
  for (const [form, pts] of [['viereck', GERADE], ['viereck', SCHIEF], ['viereck', T4], ['eck_rechts', T3]]) {
    const f = G.fertig(form, pts, E, {}), n = pts.length, kanten = G.FORMEN[form].kanten;
    assert.ok(G.konvex(f.punkte) && G.flaeche(f.punkte) > 0, form + ' konvex');
    f.kanten.forEach((k, i) => { if (k.art === 'wand') assert.ok(k.fugeMin >= 0.5 - 1e-6 && k.fugeMax <= 4 + 1e-6, form + ' Kante ' + i); });
    nah(f.punkte[1].x, Math.round(f.punkte[1].x), 1e-6, form + ' Vorderkante in ganzen Millimetern');
    // unabhängig nachgemessen: Es gibt eine Lage, in der jede Ecke von jeder Wandlinie mindestens 0,5 mm Abstand hat
    let lage = null;
    for (let dx = -200; dx <= 200 && lage === null; dx += 0.01) {
      const ok = kanten.every((art, i) => (art !== 'rechts' && art !== 'links') ||
        f.punkte.every(p => abstand(P(p.x + dx, p.y - 20), pts[i], pts[(i + 1) % n]) >= 0.5 - 0.02));
      if (ok) lage = dx;
    }
    assert.notEqual(lage, null, form);
  }
});

// ---------- Aufteilung der Bretter ----------

test('Faltbrett: Vorderbrett, Schürze und Rückkantung teilen sich 170 mm, jeder Gehrungsschnitt kostet 7,07 mm', () => {
  const v = ZS.vorgaben(E);
  assert.deepEqual([v.B, v.L, v.k], [170, 1800, 5]);
  nah(v.g, 5 * Math.SQRT2);
  const voll = ZS.faltung(v, 98);                       // 98 + 7,07 + 40 + 7,07 + 17 = 169,1
  assert.deepEqual([voll.art, voll.rk, voll.rkEigen], ['falt', 17, false]);
  nah(voll.rest, 170 - 98 - 40 - 17 - 2 * v.g);
  const eng = ZS.faltung(v, 103);                       // für die Rückkantung bleiben 170 - 103 - 40 - 14,14 = 12,86
  assert.equal(eng.art, 'falt'); nah(eng.rk, 12.857864, 1e-5); assert.equal(eng.gekuerzt, true); nah(eng.rest, 0);
  assert.deepEqual([ZS.faltung(v, 112).rkEigen, ZS.faltung(v, 112).rk], [true, 17], 'unter 8 mm lohnt die Rückkantung nicht');
  assert.equal(ZS.faltung(v, 130).art, 'getrennt');
  assert.equal(ZS.faltung(ZS.vorgaben({ ...E, schuerze: 0 }), 100).art, 'flach');
});

test('Breite des Vorderbretts: so schmal wie möglich, aber jede Stufe mit zwei Brettern geht aus zwei Brettern', () => {
  const v = ZS.vorgaben(E);
  assert.equal(ZS.vorderbreite([], v), 98);
  assert.equal(ZS.vorderbreite([266], v), 98, '266 - 170 = 96 passt schon');
  assert.equal(ZS.vorderbreite([269, 271, 272.7], v), 103);
  assert.equal(ZS.vorderbreite([269, 271, 272.7, 379, 417, 289], v), 103, 'tiefe und gewendelte Stufen zählen nicht mit');
  assert.equal(ZS.vorderbreite([269], ZS.vorgaben({ ...E, vorderbrett: 120 })), 120, 'feste Vorgabe gilt');
  // Stufen, die für das Faltbrett zu tief sind: zwei gleich breite Reihen, Schürze und Rückkantung aus eigenen Streifen
  const tief = ZS.vorgaben({ ...E, ueberstand: 30, schuerze: 45, rueckkantung: 25 });
  assert.equal(ZS.vorderbreite([280, 281, 279], tief), 140);
  assert.equal(ZS.faltung(tief, 140).art, 'getrennt');
});

test('Reihen: Vorderbrett vorne, der Rest in gleich breiten Reihen bis 170 mm', () => {
  const v = ZS.vorgaben(E);
  assert.deepEqual(ZS.reihen(270, v, 103, false), [0, 103, 270]);
  assert.deepEqual(ZS.reihen(417, v, 103, false), [0, 103, 260, 417]);
  assert.deepEqual(ZS.reihen(90, v, 103, false), [0, 90], 'flacher als das Vorderbrett: eine Reihe');
  assert.deepEqual(ZS.reihen(160, v, 140, true), [0, 160], 'ohne Faltbrett darf eine Stufe aus einem Brett bestehen');
  assert.deepEqual(ZS.reihen(120, v, 103, false), [0, 60, 120], 'sonst bliebe hinten ein Splitter von 17 mm');
  ZS.reihen(900, v, 103, false).forEach((y, i, a) => { if (i) assert.ok(y - a[i - 1] <= 170 + 1e-9, 'keine Reihe breiter als ein Brett'); });
});

test('Gerade Stufe: zwei Bretter, das Faltbrett liefert Vorderbrett, Schürze und Rückkantung', () => {
  const { p } = planVon('viereck', GERADE, E, { f: 103 });
  assert.equal(p.ok, true);
  assert.deepEqual(p.teile.map(t => t.id), ['A', 'B', 'S', 'R']);
  assert.deepEqual(p.teile.map(t => t.name), ['Vorderbrett', 'Hinterbrett', 'Schürze', 'Rückkantung']);
  p.teile.forEach(t => { assert.equal(t.rechteck, true, t.id); nah(t.laenge, 1090, 1e-6, t.id); });
  assert.deepEqual(p.teile.map(t => Math.round(t.breite * 10) / 10), [103, 167, 40, 12.9]);
  assert.deepEqual(p.bretter.map(b => [b.titel, b.teile]), [['Faltbrett', ['A', 'S', 'R']], ['Hinterbrett', ['B']]]);
  // Die Aufteilung des Faltbretts ergibt genau die Brettbreite
  const seg = p.bretter[0].segmente;
  assert.deepEqual(seg.map(s => s.id || s.art), ['A', 'schnitt', 'S', 'schnitt', 'R']);
  nah(seg.reduce((s, x) => s + x.breite, 0), 170, 1e-6);
  assert.deepEqual(seg.filter(s => s.art === 'teil').map(s => [s.links, s.rechts]), [[false, true], [true, true], [true, false]], 'Gehrungen an den richtigen Kanten');
  assert.deepEqual(p.bretter[0].schnitte.map(s => [s.t, s.w]), [['Kappen 90°', '1090 mm'], ['Nase weg', '170 mm'], ['Gehrung 45°: Vorderbrett A', '103 mm'],
    ['Gegengehrung am Rest', ''], ['Gehrung 45°: Schürze S', '40 mm'], ['Gegengehrung: Rückkantung R', 'ca. 13 mm']]);
  assert.deepEqual(p.bretter[1].schnitte.map(s => [s.t, s.w]), [['Kappen 90°', '1090 mm'], ['Längs gerade', '167 mm']]);
  assert.ok(p.bretter[1].segmente.reduce((s, x) => s + x.breite, 0) <= 170 + 1e-9, 'der Schnitt reicht nicht über das Brett hinaus');
  assert.ok(p.hinweise.some(h => /Rückkantung wird etwa 13 mm breit statt 17 mm/.test(h)));
  assert.deepEqual(p.kanten.map(k => k.gerade), [true, true, true]);
  assert.match(p.kanten[0].schnitt, /gerader Schnitt 90°/);
  assert.deepEqual(p.rohteile.map(r => [r.id, r.laenge, r.bedarf]), [['A+S+R', 1090, 170], ['B', 1090, 170]]);
  assert.deepEqual(p.leiste && [p.leiste.tiefe, p.leiste.hoehe, p.leiste.laenge], [9, 18, 1090]);
});

test('Die Teile der Trittfläche ergeben zusammen genau die fertige Fläche', () => {
  for (const [form, pts] of [['viereck', SCHIEF], ['viereck', T4], ['eck_rechts', T3]]) {
    const { f, p } = planVon(form, pts, E, { f: 103 });
    const tritt = p.teile.filter(t => t.art === 'tritt');
    nah(tritt.reduce((s, t) => s + G.flaeche(t.punkte), 0), G.flaeche(f.punkte), 1e-3, form + ' Fläche');
    tritt.forEach(t => {
      assert.ok(t.hoehe <= 170 + 1e-9 && t.breite <= t.hoehe + 1e-6, form + ' ' + t.id + ' passt in ein Brett');
      assert.ok(G.konvex(t.punkte), form + ' ' + t.id + ' konvex');
      t.kanten.forEach(k => assert.ok(['vorne', 'fuge', 'wand', 'hinten', 'offen'].includes(k.art), k.art));
    });
    nah(tritt[0].hoehe, 103, 1e-9, form + ' Vorderbrett überall gleich breit');
    assert.equal(tritt[0].gehrung.filter(Boolean).length, 1, 'eine Gehrungskante am Vorderbrett');
    p.bretter.forEach(b => nah(b.segmente.reduce((s, x) => s + x.breite, 0), 170, 1e-6, form + ' ' + b.titel + ' füllt das Brett'));
  }
});

test('Schiefe Stufe: Winkelschnitte je Teil mit Anschlagwinkel und Punkten', () => {
  const { p } = planVon('viereck', SCHIEF, E, { f: 103 });
  const a = p.teile[0], falt = p.bretter[0];
  assert.equal(a.rechteck, false);
  assert.equal(falt.schnitte[0].t, 'Grob kappen');
  assert.equal(falt.laenge, Math.max(...p.teile.filter(t => t.id !== 'B').map(t => t.rohLaenge)));
  const namen = falt.schnitte.map(s => s.t);
  assert.deepEqual(namen.slice(6), ['A: Winkelschnitt rechts', 'A: Winkelschnitt links', 'S: Kappen 90°', 'R: Winkelschnitt rechts', 'R: Winkelschnitt links']);
  falt.schnitte.filter(s => /Winkelschnitt/.test(s.t)).forEach(s => {
    assert.match(s.w, /^\d+,\d°$/); assert.match(s.d, /Queranschlag auf \d+,\d° stellen, Schnitt von Punkt \d nach Punkt \d/);
  });
  // Anschlagwinkel und Innenwinkel ergänzen sich zum rechten Winkel
  const rechts = a.kanten.find(k => k.schnitt === 'winkel' && k.dy > 0);
  nah(Math.abs(90 - a.winkel[rechts.a]), 90 - rechts.neigung, 1e-6);
  // die Rückkantung hat dieselben Winkel wie das Vorderbrett, an der Gehrungskante so lang wie die Vorderkante
  const r = p.teile.find(t => t.id === 'R');
  assert.deepEqual(falt.schnitte.filter(s => /^R: Winkel/.test(s.t)).map(s => s.w), falt.schnitte.filter(s => /^A: Winkel/.test(s.t)).map(s => s.w));
  nah(r.kanten.find(k => k.art === 'gehrung').laenge, p.laenge, 1e-6);
});

test('Gewendelte Stufe: mehrere Reihen, Schrägschnitt an der Setzstufe, Hinterschnitt an der Schürze', () => {
  const { p } = planVon('viereck', T4, E, { f: 103 });
  assert.deepEqual(p.teile.filter(t => t.art === 'tritt').map(t => t.name), ['Vorderbrett', 'Mittelbrett 1', 'Mittelbrett 2', 'Hinterbrett']);
  assert.equal(p.bretter.length, 4);
  assert.ok(p.bretter.every(b => b.schnitte.some(s => /Schrägschnitt hinten$/.test(s.t))));
  assert.ok(p.bretter[0].schnitte.some(x => x.t === 'S: Hinterschnitt rechts'), 'spitze Ecke vorne rechts');
  assert.ok(!p.bretter[0].schnitte.some(x => x.t === 'S: Hinterschnitt links'), 'stumpfe Ecke vorne links braucht keinen');
});

test('Ohne Rückkantung, ohne Schürze und mit breitem Vorderbrett', () => {
  const ohneRk = planVon('viereck', GERADE, { ...E, rueckkantung: 0 }).p;
  assert.deepEqual(ohneRk.teile.map(t => t.id), ['A', 'B', 'S']);
  assert.deepEqual(ohneRk.bretter[0].teile, ['A', 'S']);
  assert.ok(ohneRk.bretter[0].schnitte.some(s => s.t === 'Längs gerade: Schürze S'));
  const flach = planVon('viereck', GERADE, { ...E, schuerze: 0 }).p;
  assert.deepEqual(flach.teile.map(t => t.id), ['A', 'B']);
  assert.ok(!flach.bretter.some(b => b.schnitte.some(s => /Gehrung/.test(s.t))));
  nah(flach.f, 135, 1e-9, 'zwei gleich breite Reihen');
  assert.equal(flach.leiste, null);
  // fest eingestellte 140 mm: Schürze und Rückkantung passen nicht mehr ins selbe Brett
  const breit = planVon('viereck', GERADE, { ...E, vorderbrett: 140 }).p;
  assert.deepEqual(breit.bretter.map(b => b.titel), ['Vorderbrett', 'Hinterbrett', 'Schürze aus eigenem Streifen', 'Rückkantung aus eigenem Streifen']);
  nah(breit.teile.find(t => t.id === 'R').breite, 17, 1e-9);
  assert.ok(breit.hinweise.some(h => /eigenen Streifen/.test(h)));
});

test('Unsinnige Einstellungen fallen auf die Vorgaben zurück, einspringende Formen werden abgelehnt', () => {
  const v = ZS.vorgaben({ brettBreite: 0, brettLaenge: 0, vorderbrett: 12, blatt: 99, schuerze: 45, rueckkantung: 25 });
  assert.deepEqual([v.B, v.L, v.fest, v.k], [170, 1800, 0, 5]);
  assert.equal(ZS.vorgaben({ vorderbrett: 500 }).fest, 170, 'Vorderbrett nie breiter als ein Brett');
  const p = ZS.plan('viereck', [P(0, 0), P(1000, 0), P(500, 100), P(0, 300)], [], E);
  assert.equal(p.ok, false); assert.match(p.grund, /einspringende Ecke/);
  assert.equal(ZS.plan('viereck', null, [], E).ok, false);
});

test('Brettliste: jedes Stück genau einmal, kein Brett überfüllt, zwei Bretter je gerader Stufe', () => {
  const liste = [];
  for (let nr = 6; nr <= 14; nr++) liste.push({ nr, plan: planVon('viereck', GERADE, E, { f: 103 }).p });
  const gerade = ZS.bretter(liste, E);
  assert.equal(gerade.anzahl, 18, 'neun gerade Stufen aus je zwei Brettern');
  liste.push({ nr: 4, plan: planVon('viereck', T4, E, { f: 103 }).p }, { nr: 3, plan: planVon('eck_rechts', T3, E, { f: 103 }).p });
  const br = ZS.bretter(liste, E), erwartet = liste.reduce((s, x) => s + x.plan.rohteile.length, 0);
  let gezaehlt = 0;
  br.bretter.forEach(b => {
    let lang = 0;
    b.abschnitte.forEach(a => {
      lang += a.laenge;
      assert.ok(a.rest >= -1e-9, 'Breite reicht in Brett ' + b.nr);
      a.teile.forEach(t => { gezaehlt++; assert.ok(t.laenge <= a.laenge + 1e-9); assert.equal(br.wo[t.stufe + ':' + t.id], b.nr); });
    });
    assert.ok(lang + (b.abschnitte.length - 1) * 5 <= 1780 + 1e-9, 'Länge reicht in Brett ' + b.nr);
  });
  assert.equal(gezaehlt + br.zuLang.length, erwartet);
  assert.equal(br.zuLang.length, 0);
});

test('Zu langes Stück wird gemeldet statt still eingeteilt', () => {
  const { p } = planVon('viereck', [P(0, 0), P(1900, 0), P(1900, 250), P(0, 250)]);
  assert.ok(p.hinweise.some(h => /länger als ein Brett/.test(h)));
  assert.equal(ZS.bretter([{ nr: 1, plan: p }], E).zuLang.length, 2);
});

test('Serienschnitte fassen gleiche Einstellungen über alle Stufen zusammen', () => {
  const liste = [1, 2, 3].map(nr => ({ nr, plan: planVon('viereck', [P(0, 0), P(1090 + nr, 0), P(1090 + nr, 250), P(0, 250)], E, { f: 103 }).p }));
  const se = ZS.serien(liste), gehrung = se.find(s => s.text === 'Vorderbrett: Gehrung 45°, Sichtseite 103 mm');
  assert.deepEqual([gehrung.anzahl, gehrung.stufen], [3, [1, 2, 3]]);
  assert.ok(se.some(s => s.text === 'Längs gerade auf 167 mm' && s.anzahl === 3));
  assert.ok(se.some(s => s.text === 'Schürze: Gehrung 45°, Sichtseite 40 mm'));
});

test('Zahlen: halbe Millimeter mit Komma, Winkel mit einer Stelle', () => {
  assert.equal(ZS.txt(996), '996'); assert.equal(ZS.txt(995.74), '995,5'); assert.equal(ZS.txt(995.76), '996');
  assert.equal(ZS.txt(-0.1), '0'); assert.equal(ZS.grad(1.04), '1,0°'); assert.equal(ZS.z1(1.96), '2,0');
});

// ---------- Zeichnungen und Ansicht ----------
function sauber(svg, was) {
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), was + ': vollständiges SVG');
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/, was + ': keine ungültigen Zahlen');
}
function stufe(nr, form, pts, mehr) {
  return Object.assign({ nr, name: 'Probe', form, status: 'gut', statusText: 'gemessen', notiz: '', maxAbw: 0.5, kontrolle: true,
    fertig: pts ? G.fertig(form, pts, E, {}) : null }, mehr || {});
}

test('Zeichnungen: Schnitt, Draufsicht, Brettaufteilung und Teile für alle Formen', () => {
  for (const [form, pts] of [['viereck', GERADE], ['viereck', T4], ['eck_rechts', T3]]) {
    const { p } = planVon(form, pts, E, { f: 103 });
    const sn = B.schnittbild(p, E), dr = B.draufsicht(p, {});
    sauber(sn, 'Schnitt ' + form); sauber(dr, 'Draufsicht ' + form);
    assert.equal((sn.match(/class="bp-fuge"/g) || []).length, p.reihen.length - 2, 'jede Leimfuge markiert');
    assert.equal((sn.match(/>45°</g) || []).length, 2, 'beide Gehrungen mit Winkel');
    assert.ok(sn.includes('>A 103<') && sn.includes('>S 40<') && sn.includes('>R ca. 13<'));
    assert.equal((dr.match(/class="bp-winkel"/g) || []).length, p.F.length, 'der Winkel jeder Ecke steht in der Zeichnung');
    assert.ok(dr.includes('>vorne ' + ZS.txt(p.laenge) + '<'));
    p.bretter.forEach(b => {
      const bb = B.brettbild(b, p);
      sauber(bb, 'Brett ' + b.titel);
      assert.equal((bb.match(/class="bp-fl /g) || []).length, b.teile.length);
      assert.equal((bb.match(/class="bp-saege"/g) || []).length, b.segmente.filter(s => s.art === 'schnitt').length);
    });
    p.teile.forEach(t => {
      const tb = B.teilbild(t, {});
      sauber(tb, 'Teil ' + t.id);
      assert.equal((tb.match(/class="bp-nrk"/g) || []).length, t.lokal.length, 'jede Ecke nummeriert');
      assert.equal((tb.match(/class="bp-winkel"/g) || []).length, t.lokal.length, 'jede Ecke mit Winkel');
    });
  }
  const gerade = planVon('viereck', GERADE, E, { f: 103 }).p;
  assert.equal((B.draufsicht(gerade, {}).match(/>90,0°</g) || []).length, 4, 'auch rechte Winkel stehen da');
  assert.match(B.brettbild(gerade.bretter[0], gerade), />103<.*>40<.*>ca\. 13</s);
  assert.equal((B.brettbild(gerade.bretter[0], gerade).match(/>7</g) || []).length, 2, 'zwei Gehrungsschnitte zu je 7 mm');
});

test('Ansicht: Material, Aufteilung des Faltbretts, gewählte Stufe mit Brettern, Schnitten und Einzelteilen', () => {
  const daten = { einst: E, aktiv: 1, stufen: [
    stufe(1, 'viereck', null, { status: 'leer', statusText: 'noch nicht gemessen' }),
    stufe(2, 'viereck', GERADE, { notiz: '<Rohr>' }),
    stufe(3, 'viereck', SCHIEF)
  ] };
  const h = B.html(daten, {}, {});
  assert.doesNotMatch(h, /NaN|Infinity|undefined/);
  assert.doesNotMatch(h, /[–—]| - /, 'keine Gedankenstriche');
  assert.match(h, /Für 2 von 3 Stufen: <b>4 Bretter<\/b> mit 1800 mm Länge/);
  // die tiefste der beiden Stufen ist 272 mm tief: Vorderbrett 272 - 170 = 102, für die Rückkantung bleiben 170 - 102 - 40 - 14,14 = 13,86
  assert.match(h, /Das Faltbrett teilt sich so: Vorderbrett <b>102<\/b> \+ Schnitt 7 \+ Schürze <b>40<\/b> \+ Schnitt 7 \+ Rückkantung <b>ca\. 14<\/b> = 170 mm/);
  assert.equal((h.match(/<article/g) || []).length, 1, 'nur die gewählte Stufe');
  assert.match(h, /<h3>Stufe 2 /);
  assert.match(h, /Trittfläche fertig <b>1090 × 270 mm<\/b>, 2 Bretter, 4 Teile/);
  for (const titel of ['Schnitt durch die Stufe', 'Von oben', 'So teilen sich die Bretter', 'Die Teile einzeln']) assert.ok(h.includes('<h4>' + titel + '</h4>'), titel);
  assert.equal((h.match(/<section class="bp-brett">/g) || []).length, 2);
  assert.equal((h.match(/<section class="bp-teil">/g) || []).length, 5, 'vier Teile und die Leiste');
  assert.equal((h.match(/class="bp-bild bp-teilbild"/g) || []).length, 4, 'jedes Teil einzeln gezeichnet, auch die rechteckigen');
  assert.match(h, /&lt;Rohr&gt;/, 'Notiz maskiert');
  assert.match(h, /class="chip gut an" data-stufe="1"/);
  assert.match(h, /aus Brett \d+ der Brettliste/);
  const alle = B.html(daten, {}, { alle: true });
  assert.equal((alle.match(/<article/g) || []).length, 3);
  assert.match(alle, /Diese Stufe ist noch nicht vollständig gemessen \(noch nicht gemessen\)/);
  assert.match(alle, /<table class="bp-punkte">/, 'schiefe Teile haben eine Punktetabelle');
});

test('Ansicht: abgehakte Schnitte, Warnung bei großer Kontrollabweichung, leerer Zustand', () => {
  const daten = { einst: E, aktiv: 0, stufen: [stufe(1, 'viereck', GERADE, { maxAbw: 2.6 })] };
  const leer = B.html(daten, {}, {});
  const key = /data-haken="([^"]+)"/.exec(leer)[1];
  assert.equal(key, '1|0|0|Kappen 90°|1090 mm');
  assert.doesNotMatch(leer, /hakenWeg/);
  const mit = B.html(daten, { [key]: 1 }, {});
  assert.match(mit, /class="bp-schnitt erledigt" data-haken="1\|0\|0\|Kappen 90°\|1090 mm" aria-pressed="true"/);
  assert.match(mit, /data-bp="hakenWeg" data-nr="1"/);
  assert.match(mit, /weicht um 2,6 mm ab, die engste geplante Wandfuge hat \d,\d mm\. Rechne damit, dass du an der Wand mit dem Hobel nacharbeitest/);
  assert.match(B.html({ einst: E, aktiv: 0, stufen: [stufe(1, 'viereck', null, { status: 'leer' })] }, {}, {}), /Sobald eine Stufe vollständig gemessen ist/);
  assert.match(B.kurz('viereck', daten.stufen[0].fertig), /^<p>Schnitte: <b>Rechts an der Wand<\/b> gerader Schnitt 90°, Fuge \d,\d/);
  assert.equal(B.kurz('viereck', null), '');
});

test('Viele zufällige Stufen: Fugen im Band, Teile decken die Fläche, jedes Brett geht auf', () => {
  let saat = 20261223;
  const zufall = () => { saat = (saat * 1103515245 + 12345) % 2147483648; return saat / 2147483648; };
  for (let lauf = 0; lauf < 400; lauf++) {
    const breite = 700 + zufall() * 700, tl = 90 + zufall() * 330, tr = 90 + zufall() * 330;
    const roh = [P(0, 0), P(breite, 0), P(breite + (zufall() - 0.5) * 60, tr), P((zufall() - 0.5) * 60, tl)];
    if (!G.konvex(roh)) continue;
    const einst = { ...E, ueberstand: 15 + Math.round(zufall() * 20), schuerze: 30 + Math.round(zufall() * 25), rueckkantung: Math.round(zufall() * 25),
      vorderbrett: zufall() < 0.3 ? 60 + Math.round(zufall() * 100) : 0 };
    const f = G.fertig('viereck', roh, einst, {}), p = ZS.plan('viereck', f.punkte, f.kanten, einst);
    const wo = 'Lauf ' + lauf + ' ' + JSON.stringify(roh) + ' ' + JSON.stringify(einst);
    assert.equal(p.ok, true, wo);
    f.kanten.forEach(k => {
      if (k.art === 'wand') assert.ok(k.fugeMin >= 0.5 - 1e-6 && k.fugeMax <= 4 + 1e-6, wo + ' Wandfuge ' + k.fugeMin + ' bis ' + k.fugeMax);
      if (k.art === 'hinten') assert.ok(k.fugeMin >= -1e-6 && k.fugeMax <= 3 + 1e-6, wo + ' Fuge hinten ' + k.fugeMin + ' bis ' + k.fugeMax);
    });
    const tritt = p.teile.filter(t => t.art === 'tritt');
    nah(tritt.reduce((s, t) => s + G.flaeche(t.punkte), 0), G.flaeche(f.punkte), 1e-3, wo);
    tritt.forEach(t => assert.ok(t.hoehe <= 170 + 1e-9, wo + ' Reihe zu breit'));
    const ids = [];
    p.bretter.forEach(b => {
      assert.ok(b.segmente.reduce((s, x) => s + x.breite, 0) <= 170 + 1e-6, wo + ' ' + b.titel + ' breiter als das Brett');
      b.segmente.forEach(s => assert.ok(s.breite > 0, wo + ' Stück ohne Breite'));
      b.teile.forEach(id => ids.push(id));
      b.schnitte.forEach(s => assert.doesNotMatch(s.t + s.w + s.d, /NaN|undefined|Infinity/, wo));
      assert.doesNotMatch(B.brettbild(b, p), /NaN|Infinity|undefined/, wo);
    });
    assert.deepEqual(ids.sort(), p.teile.map(t => t.id).sort(), wo + ' jedes Teil kommt aus genau einem Brett');
    assert.doesNotMatch(B.schnittbild(p, einst) + B.draufsicht(p, {}), /NaN|Infinity|undefined/, wo);
  }
});
