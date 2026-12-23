// Aufruf: node --test stiege/tests/zuschnitt.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../geometrie.js');
const ZS = require('../zuschnitt.js');
const B = require('../bauplan.js');

const P = G.P;
const nah = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' erwartet ' + b + ', ist ' + a);
// Daniels Vorgaben: Fuge 1 bis 4 mm, Wunsch 2, Bretter 170 nutzbar und 1800 lang, Parkett 11 mm
const E = { ueberstand: 30, schuerze: 45, rueckkantung: 25, staerke: 11, fugeWand: 2, fugeMin: 1, fugeMax: 4, fugeHinten: 0,
  altUeberstand: 0, setzstufe: 0, brettBreite: 170, brettLaenge: 1800, reiheVorne: 140, saegeblatt: 3 };
const T3 = G.lokal([P(0, 1070), P(630, 0), P(1000, 0), P(1000, 260), P(0, 1220)]);   // Eckstufe laut Plan
const T4 = G.lokal([P(0, 1220), P(1000, 260), P(1000, 880), P(0, 1330)]);            // gewendelt laut Plan

function planVon(form, pts, einst, stufe) {
  const f = G.fertig(form, pts, einst || E, stufe || {});
  return { f, p: ZS.plan(form, f.punkte, f.kanten, einst || E) };
}
/* Abstand eines Punktes von der Geraden durch a und b, positiv links von a nach b (im Brett). */
function abstand(p, a, b) {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  return ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / l;
}

test('Ohne Fugenband bleibt alles beim Alten: genau die Wandfuge, gleichlaufend mit der Wand', () => {
  const f = G.fertig('viereck', [P(0, 0), P(1000, 0), P(1003, 250), P(0, 250)], { ueberstand: 30, fugeWand: 3, fugeHinten: 0 }, {});
  assert.equal(f.kanten[1].weise, 'genau');
  nah(f.kanten[1].fugeMin, 3); nah(f.kanten[1].fugeMax, 3);
  const w0 = G.winkel([P(0, 0), P(1000, 0), P(1003, 250), P(0, 250)]), w1 = G.winkel(f.punkte);
  for (let i = 0; i < 4; i++) nah(w1[i], w0[i], 1e-6, 'Winkel ' + i);
});

test('Leicht schiefe Wand: gerader Schnitt 90°, die Fuge bleibt zwischen 1 und 4 mm', () => {
  // rechte Wand läuft auf 250 mm um 2 mm nach außen, die übrigen Kanten sind gerade
  const roh = [P(0, 0), P(1000, 0), P(1002, 250), P(0, 250)];
  const f = G.fertig('viereck', roh, E, {});
  const w = G.winkel(f.punkte);
  for (let i = 0; i < 4; i++) nah(w[i], 90, 1e-6, 'Ecke ' + i + ' rechtwinklig');
  f.kanten.slice(1).forEach(k => assert.equal(k.weise, 'gerade'));
  assert.ok(f.kanten[1].fugeMin >= 1 - 1e-9 && f.kanten[1].fugeMax <= 4 + 1e-9, 'Fuge rechts im Band');
  nah(f.kanten[3].fugeMin, 2); nah(f.kanten[3].fugeMax, 2);
  // Länge und Tiefe sind ganze Millimeter
  nah(f.punkte[1].x, Math.round(f.punkte[1].x), 1e-9, 'Länge');
  nah(f.punkte[2].y, Math.round(f.punkte[2].y), 1e-9, 'Tiefe');
  // Die gemeldete Fuge stimmt mit dem wirklichen Abstand zur Wandlinie überein (vorne am Überstand und hinten)
  const dx = f.punkte[1].x - (1000 - (2 + 0)), vornX = 1000 + 2 * (-30) / 250, hintenX = 1002;
  const xr = 2 + f.punkte[1].x;                       // rechte Schnittkante in den Koordinaten des Aufmaßes: links 2 mm Fuge
  nah(Math.min(vornX - xr, hintenX - xr), f.kanten[1].fugeMin, 0.02, 'engste Stelle');
  nah(Math.max(vornX - xr, hintenX - xr), f.kanten[1].fugeMax, 0.02, 'weiteste Stelle');
  assert.ok(isFinite(dx));
});

test('Zu schiefe Wand: Winkelschnitt, auf ganze oder halbe Grad gerundet, Fuge im Band', () => {
  // rechte Wand läuft auf 250 mm um 6 mm nach außen: 1,37°
  const f = G.fertig('viereck', [P(0, 0), P(1000, 0), P(1006, 250), P(0, 250)], E, {});
  const k = f.kanten[1], w = G.winkel(f.punkte);
  assert.notEqual(k.weise, 'gerade');
  assert.ok(['ganz', 'halb'].includes(k.weise), 'gerundeter Winkel, ist ' + k.weise);
  nah((w[1] * 2) % 1, 0, 1e-6, 'Winkel an VR auf halbe Grad: ' + w[1]);
  assert.ok(k.fugeMin >= 1 - 1e-9 && k.fugeMax <= 4 + 1e-9, 'Fuge im Band: ' + k.fugeMin + ' bis ' + k.fugeMax);
  assert.equal(f.kanten[3].weise, 'gerade');
});

test('Band zu schmal für jede Rundung: Schnitt gleichlaufend mit der Wand in der Wunschfuge', () => {
  const eng = { ...E, fugeMin: 1.9, fugeMax: 2.1 };
  const f = G.fertig('viereck', [P(0, 0), P(1000, 0), P(1006.3, 250), P(0, 250)], eng, {});
  assert.equal(f.kanten[1].weise, 'genau');
  assert.ok(f.kanten[1].fugeMin >= 1.9 - 1e-9 && f.kanten[1].fugeMax <= 2.1 + 1e-9);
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

test('Gewendelte Stufe und Eckstufe: jede Fuge bleibt im Band, die Form bleibt gültig', () => {
  for (const [form, pts] of [['viereck', T4], ['eck_rechts', T3]]) {
    const f = G.fertig(form, pts, E, {});
    assert.ok(G.konvex(f.punkte) && G.flaeche(f.punkte) > 0, form + ' konvex');
    f.kanten.forEach((k, i) => {
      if (k.art === 'wand') assert.ok(k.fugeMin >= 1 - 1e-6 && k.fugeMax <= 4 + 1e-6, form + ' Kante ' + i + ': ' + k.fugeMin + ' bis ' + k.fugeMax);
    });
    nah(f.punkte[1].x, Math.round(f.punkte[1].x), 1e-6, form + ' Vorderkante in ganzen Millimetern');
  }
});

test('Die fertige Fläche liegt überall innerhalb der Wände', () => {
  // unabhängig nachgemessen: jede Ecke der fertigen Fläche hat von jeder Wandlinie mindestens 1 mm Abstand
  for (const [form, pts] of [['viereck', [P(0, 0), P(1000, 0), P(1002, 250), P(-1.5, 251)]], ['viereck', T4], ['eck_rechts', T3]]) {
    const f = G.fertig(form, pts, E, {}), n = pts.length;
    // zurück in die Koordinaten des Aufmaßes: nur verschoben, weil die Vorderkante gleichlaufend bleibt
    const v0 = f.punkte.map(p => p.y)[0];
    assert.equal(v0, 0);
    const kanten = G.FORMEN[form].kanten;
    // Verschiebung bestimmen: neue Vorderkante liegt 30 mm vor der alten; in x so, dass der Abstand zur linken Wandlinie passt
    let besteDx = null;
    for (let dx = -200; dx <= 200 && besteDx === null; dx += 0.01) {
      const ok = kanten.every((art, i) => {
        if (art !== 'rechts' && art !== 'links') return true;
        const a = pts[i], b = pts[(i + 1) % n];
        return f.punkte.every(p => abstand(P(p.x + dx, p.y - 30), a, b) >= 1 - 0.02);
      });
      if (ok) besteDx = dx;
    }
    assert.notEqual(besteDx, null, form + ': es gibt eine Lage mit mindestens 1 mm Luft zu allen Wänden');
  }
});

test('Reihen: Vorderbrett immer gleich breit, der Rest in gleich breiten Reihen', () => {
  const v = ZS.vorgaben(E);
  assert.deepEqual(ZS.reihen(280, v), [0, 140, 280]);
  assert.deepEqual(ZS.reihen(160, v), [0, 160]);                 // passt in ein Brett: keine Fuge
  assert.deepEqual(ZS.reihen(476, v), [0, 140, 308, 476]);
  assert.deepEqual(ZS.reihen(175, v), [0, 140, 175]);            // 35 mm hinten gehen noch, 30 ist die Grenze
  assert.deepEqual(ZS.reihen(165 + 10, { ...v, f: 165 }), [0, 88, 175]);   // sonst bliebe hinten ein Splitter von 10 mm
  ZS.reihen(900, v).forEach((y, i, a) => { if (i) assert.ok(y - a[i - 1] <= 170 + 1e-9, 'keine Reihe breiter als ein Brett'); });
});

test('Gerade Stufe: vier rechteckige Teile, alle gleich lang', () => {
  const { p } = planVon('viereck', [P(0, 0), P(1000, 0), P(1001.5, 250), P(0, 251)]);
  assert.equal(p.ok, true);
  assert.deepEqual(p.teile.map(t => t.id), ['A', 'B', 'S', 'R']);
  assert.deepEqual(p.teile.map(t => t.name), ['Vorderbrett', 'Hinterbrett', 'Schürze', 'Rückkantung']);
  p.teile.forEach(t => { assert.equal(t.rechteck, true, t.id); nah(t.laenge, 996, 1e-6, t.id); });
  assert.deepEqual(p.teile.map(t => Math.round(t.breite)), [140, 140, 45, 25]);
  // Schnittfolge des Vorderbretts
  assert.deepEqual(p.teile[0].schnitte.map(s => [s.t, s.w]), [['Kappen 90°', '996 mm'], ['Nase weg', ''], ['Gehrung 45°', '140 mm']]);
  assert.deepEqual(p.teile[1].schnitte.map(s => [s.t, s.w]), [['Kappen 90°', '996 mm'], ['Längs gerade', '140 mm']]);
  assert.deepEqual(p.kanten.map(k => k.gerade), [true, true, true]);
  assert.match(p.kanten[0].schnitt, /gerader Schnitt 90°/);
  assert.match(p.kanten[0].fuge, /^Fuge \d,\d bis \d,\d mm$/);
  assert.deepEqual(p.leiste && [p.leiste.tiefe, p.leiste.hoehe, p.leiste.laenge], [19, 23, 996]);
});

test('Die Teile der Trittfläche ergeben zusammen genau die fertige Fläche', () => {
  for (const [form, pts] of [['viereck', [P(0, 0), P(1000, 0), P(1006, 252), P(-9, 247)]], ['viereck', T4], ['eck_rechts', T3]]) {
    const { f, p } = planVon(form, pts);
    const tritt = p.teile.filter(t => t.art === 'tritt');
    nah(tritt.reduce((s, t) => s + G.flaeche(t.punkte), 0), G.flaeche(f.punkte), 1e-3, form + ' Fläche');
    tritt.forEach(t => {
      assert.ok(t.hoehe <= 170 + 1e-9 && t.breite <= t.hoehe + 1e-6, form + ' ' + t.id + ' passt in ein Brett');
      assert.ok(G.konvex(t.punkte), form + ' ' + t.id + ' konvex');
      t.kanten.forEach(k => assert.ok(['vorne', 'fuge', 'wand', 'hinten', 'offen'].includes(k.art), k.art));
    });
    assert.equal(tritt[0].gehrung.filter(Boolean).length, 1, 'eine Gehrungskante am Vorderbrett');
    assert.equal(tritt[0].kanten[tritt[0].gehrung.indexOf(true)].art, 'vorne');
  }
});

test('Schiefe Stufe: Winkelschnitte mit Anschlagwinkel und Punkten', () => {
  const { p } = planVon('viereck', [P(0, 0), P(1000, 0), P(1006, 252), P(-9, 247)]);
  const a = p.teile[0];
  assert.equal(a.rechteck, false);
  assert.equal(a.schnitte[0].t, 'Grob kappen');
  assert.equal(a.rohLaenge, Math.ceil(a.laenge + 10));
  const winkel = a.schnitte.filter(s => /^Winkelschnitt/.test(s.t));
  assert.deepEqual(winkel.map(s => s.t), ['Winkelschnitt rechts', 'Winkelschnitt links']);
  winkel.forEach(s => { assert.match(s.w, /^\d+,\d°$/); assert.match(s.d, /Queranschlag auf \d+,\d° stellen, Schnitt von Punkt \d nach Punkt \d/); });
  // Anschlagwinkel und Innenwinkel ergänzen sich zum rechten Winkel
  const rechts = a.kanten.find(k => k.schnitt === 'winkel' && k.dy > 0);
  nah(Math.abs(90 - a.winkel[rechts.a]), 90 - rechts.neigung, 1e-6);
  // die Rückkantung hat dieselben Winkel wie das Vorderbrett, nur an der Gehrungskante
  const r = p.teile.find(t => t.id === 'R');
  assert.deepEqual(r.schnitte.filter(s => /^Winkelschnitt/.test(s.t)).map(s => s.w), winkel.map(s => s.w));
  assert.equal(r.kanten.filter(k => k.art === 'gehrung').length, 1);
  nah(r.kanten.find(k => k.art === 'gehrung').laenge, p.laenge, 1e-6, 'Gehrungskante so lang wie die Vorderkante');
});

test('Gewendelte Stufe: drei Reihen, Schrägschnitt an der Setzstufe, Hinterschnitt an der Schürze', () => {
  const { p } = planVon('viereck', T4);
  const tritt = p.teile.filter(t => t.art === 'tritt');
  assert.deepEqual(tritt.map(t => t.name), ['Vorderbrett', 'Mittelbrett', 'Hinterbrett']);
  assert.ok(tritt.every(t => t.schnitte.some(s => s.t === 'Schrägschnitt hinten')));
  const s = p.teile.find(t => t.id === 'S');
  assert.equal(s.rechteck, true);
  assert.ok(s.schnitte.some(x => x.t === 'Hinterschnitt rechts'), 'spitze Ecke vorne rechts');
  assert.ok(!s.schnitte.some(x => x.t === 'Hinterschnitt links'), 'stumpfe Ecke vorne links braucht keinen');
});

test('Ohne Schürze oder ohne Rückkantung entfallen die Teile und die Gehrung', () => {
  const flach = planVon('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)], { ...E, schuerze: 0 }).p;
  assert.deepEqual(flach.teile.map(t => t.id), ['A', 'B']);
  assert.ok(!flach.teile[0].schnitte.some(s => /Gehrung/.test(s.t)));
  assert.equal(flach.leiste, null);
  const ohneRk = planVon('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)], { ...E, rueckkantung: 0 }).p;
  assert.deepEqual(ohneRk.teile.map(t => t.id), ['A', 'B', 'S']);
  assert.match(ohneRk.teile[2].schnitte[1].d, /nur die obere Längskante/);
});

test('Unsinnige Einstellungen fallen auf die Vorgaben zurück, einspringende Formen werden abgelehnt', () => {
  const v = ZS.vorgaben({ brettBreite: 0, brettLaenge: 0, reiheVorne: 0, saegeblatt: 99, schuerze: 45, rueckkantung: 25 });
  assert.deepEqual([v.B, v.L, v.f, v.k], [170, 1800, 140, 3]);
  assert.equal(ZS.vorgaben({ reiheVorne: 500 }).f, 170, 'Vorderbrett nie breiter als ein Brett');
  const p = ZS.plan('viereck', [P(0, 0), P(1000, 0), P(500, 100), P(0, 300)], [], E);
  assert.equal(p.ok, false); assert.match(p.grund, /einspringende Ecke/);
  assert.equal(ZS.plan('viereck', null, [], E).ok, false);
});

test('Brettliste: jedes Teil genau einmal, kein Brett überfüllt, Kanten teilen sich Abschnitte', () => {
  const liste = [];
  for (let nr = 6; nr <= 14; nr++) liste.push({ nr, plan: planVon('viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)]).p });
  liste.push({ nr: 4, plan: planVon('viereck', T4).p }, { nr: 3, plan: planVon('eck_rechts', T3).p });
  const br = ZS.bretter(liste, E);
  const erwartet = liste.reduce((s, x) => s + x.plan.rohteile.length, 0);
  let gezaehlt = 0;
  br.bretter.forEach(b => {
    let lang = 0;
    b.abschnitte.forEach(a => {
      lang += a.laenge;
      assert.ok(a.rest >= -1e-9, 'Breite reicht in Brett ' + b.nr);
      nah(a.teile.reduce((s, t) => s + t.bedarf, 0) + a.rest, 170, 1e-6);
      a.teile.forEach(t => { gezaehlt++; assert.ok(t.laenge <= a.laenge + 1e-9); assert.equal(br.wo[t.stufe + ':' + t.id], b.nr); });
    });
    assert.ok(lang + (b.abschnitte.length - 1) * 3 <= 1780 + 1e-9, 'Länge reicht in Brett ' + b.nr);
  });
  assert.equal(gezaehlt + br.zuLang.length, erwartet);
  assert.equal(br.zuLang.length, 0);
  // 9 gerade Stufen: je 2 Bretter für die Trittfläche, Schürze und Rückkantung von je 2 Stufen aus einem Abschnitt
  const gerade = ZS.bretter(liste.slice(0, 9), E);
  assert.equal(gerade.anzahl, 9 * 2 + 5);
  assert.ok(br.anzahl < erwartet, 'weniger Bretter als Teile');
});

test('Zu langes Teil wird gemeldet statt still eingeteilt', () => {
  const { p } = planVon('viereck', [P(0, 0), P(1900, 0), P(1900, 250), P(0, 250)]);
  assert.ok(p.hinweise.some(h => /länger als ein Brett/.test(h)));
  const br = ZS.bretter([{ nr: 1, plan: p }], E);
  assert.equal(br.zuLang.length, 4);
});

test('Serienschnitte fassen gleiche Einstellungen über alle Stufen zusammen', () => {
  const liste = [1, 2, 3].map(nr => ({ nr, plan: planVon('viereck', [P(0, 0), P(990 + nr, 0), P(990 + nr, 250), P(0, 250)]).p }));
  const se = ZS.serien(liste);
  const gehrung = se.find(s => s.text === 'Vorderbrett: Gehrung 45°, Sichtseite 140 mm');
  assert.deepEqual([gehrung.anzahl, gehrung.stufen], [3, [1, 2, 3]]);
  assert.ok(se.some(s => s.text === 'Längs gerade auf 140 mm' && s.anzahl === 3));
  assert.ok(se.some(s => s.text === 'Schürze: Gehrung 45°, Sichtseite 45 mm'));
});

test('Zahlen: halbe Millimeter mit Komma, Winkel mit einer Stelle', () => {
  assert.equal(ZS.txt(996), '996'); assert.equal(ZS.txt(995.74), '995,5'); assert.equal(ZS.txt(995.76), '996');
  assert.equal(ZS.txt(-0.1), '0'); assert.equal(ZS.grad(1.04), '1,0°'); assert.equal(ZS.z1(1.96), '2,0');
});

// ---------- Ansicht ----------
function sauber(svg, was) {
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), was + ': vollständiges SVG');
  assert.doesNotMatch(svg, /NaN|Infinity|undefined/, was + ': keine ungültigen Zahlen');
}
function stufe(nr, form, pts, mehr) {
  return Object.assign({ nr, name: 'Probe', form, status: 'gut', statusText: 'gemessen', notiz: '', maxAbw: 0.5, kontrolle: true,
    fertig: pts ? G.fertig(form, pts, E, {}) : null }, mehr || {});
}

test('Zeichnungen: Zusammenbau und Teile für alle Formen ohne ungültige Zahlen', () => {
  for (const [form, pts] of [['viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)]], ['viereck', T4], ['eck_rechts', T3]]) {
    const { p } = planVon(form, pts);
    const z = B.zusammenbau(p, {});
    sauber(z, 'Zusammenbau ' + form);
    assert.equal((z.match(/class="bp-fl /g) || []).length, p.teile.length);
    assert.equal((z.match(/class="bp-geh"/g) || []).length, 2, 'zwei Gehrungslinien');
    assert.ok(z.includes('Vorderkante ' + ZS.txt(p.laenge)));
    p.teile.forEach(t => {
      const b = B.teilbild(t, {});
      sauber(b, 'Teil ' + t.id);
      assert.equal((b.match(/class="bp-nrk"/g) || []).length, t.lokal.length, 'jede Ecke nummeriert');
    });
  }
});

test('Ansicht: Material, gewählte Stufe mit Teilen und Schnitten, Rest auf Wunsch', () => {
  const daten = { einst: E, aktiv: 1, stufen: [
    stufe(1, 'viereck', null, { status: 'leer', statusText: 'noch nicht gemessen' }),
    stufe(2, 'viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)], { notiz: '<Rohr>' }),
    stufe(3, 'viereck', [P(0, 0), P(1000, 0), P(1006, 252), P(-9, 247)])
  ] };
  const h = B.html(daten, {}, {});
  assert.doesNotMatch(h, /NaN|Infinity|undefined/);
  assert.doesNotMatch(h, /[–—]| - /, 'keine Gedankenstriche');
  assert.match(h, /Für 2 von 3 Stufen: <b>\d+ Bretter<\/b> mit 1800 mm Länge/);
  assert.equal((h.match(/<article/g) || []).length, 1, 'nur die gewählte Stufe');
  assert.match(h, /<h3>Stufe 2 /);
  assert.match(h, /Trittfläche fertig <b>996 × 280 mm<\/b>, 2 Reihen, 4 Teile aus Parkett/);
  assert.equal((h.match(/<section class="bp-teil">/g) || []).length, 5, 'vier Teile und die Leiste');
  assert.match(h, /&lt;Rohr&gt;/, 'Notiz maskiert');
  assert.equal((h.match(/class="chip /g) || []).length, 3);
  assert.match(h, /class="chip gut an" data-stufe="1"/);
  assert.match(h, /aus Brett \d+/);
  const alle = B.html(daten, {}, { alle: true });
  assert.equal((alle.match(/<article/g) || []).length, 3);
  assert.match(alle, /Diese Stufe ist noch nicht vollständig gemessen \(noch nicht gemessen\)/);
  assert.match(alle, /<table class="bp-punkte">/, 'schiefe Teile haben eine Punktetabelle');
});

test('Ansicht: abgehakte Schnitte, Warnung bei zu großer Kontrollabweichung, leerer Zustand', () => {
  const daten = { einst: E, aktiv: 0, stufen: [stufe(1, 'viereck', [P(0, 0), P(1000, 0), P(1000, 250), P(0, 250)], { maxAbw: 2.6 })] };
  const leer = B.html(daten, {}, {});
  const key = /data-haken="([^"]+)"/.exec(leer)[1];
  assert.equal(key, '1|A|0|Kappen 90°|996 mm');
  assert.doesNotMatch(leer, /hakenWeg/);
  const mit = B.html(daten, { [key]: 1 }, {});
  assert.match(mit, /class="bp-schnitt erledigt" data-haken="1\|A\|0\|Kappen 90°\|996 mm" aria-pressed="true"/);
  assert.match(mit, /data-bp="hakenWeg" data-nr="1"/);
  assert.match(mit, /weicht um 2,6 mm ab, die engste geplante Wandfuge hat nur 2,0 mm/);
  assert.match(B.html({ einst: E, aktiv: 0, stufen: [stufe(1, 'viereck', null, { status: 'leer' })] }, {}, {}), /Sobald eine Stufe vollständig gemessen ist/);
  assert.match(B.kurz('viereck', daten.stufen[0].fertig, E), /^<p>Schnitte: <b>Rechts an der Wand<\/b> gerader Schnitt 90°, Fuge 2,0 mm\./);
  assert.equal(B.kurz('viereck', null, E), '');
});

test('Viele zufällige Stufen: Fugen im Band, Teile decken die Fläche, nichts Ungültiges', () => {
  let saat = 20261223;
  const zufall = () => { saat = (saat * 1103515245 + 12345) % 2147483648; return saat / 2147483648; };
  for (let lauf = 0; lauf < 400; lauf++) {
    const breite = 700 + zufall() * 700, tl = 90 + zufall() * 330, tr = 90 + zufall() * 330;
    const roh = [P(0, 0), P(breite, 0), P(breite + (zufall() - 0.5) * 60, tr), P((zufall() - 0.5) * 60, tl)];
    if (!G.konvex(roh)) continue;
    const einst = { ...E, ueberstand: 15 + Math.round(zufall() * 20), reiheVorne: 100 + Math.round(zufall() * 60) };
    const f = G.fertig('viereck', roh, einst, {}), p = ZS.plan('viereck', f.punkte, f.kanten, einst);
    const wo = 'Lauf ' + lauf + ' ' + JSON.stringify(roh);
    assert.equal(p.ok, true, wo);
    f.kanten.forEach(k => {
      if (k.art === 'wand') assert.ok(k.fugeMin >= 1 - 1e-6 && k.fugeMax <= 4 + 1e-6, wo + ' Wandfuge ' + k.fugeMin + ' bis ' + k.fugeMax);
      if (k.art === 'hinten') assert.ok(k.fugeMin >= -1e-6 && k.fugeMax <= 3 + 1e-6, wo + ' Fuge hinten ' + k.fugeMin + ' bis ' + k.fugeMax);
    });
    const tritt = p.teile.filter(t => t.art === 'tritt');
    nah(tritt.reduce((s, t) => s + G.flaeche(t.punkte), 0), G.flaeche(f.punkte), 1e-3, wo);
    tritt.forEach(t => assert.ok(t.hoehe <= 170 + 1e-9, wo + ' Reihe zu breit'));
    p.teile.forEach(t => t.schnitte.forEach(s => assert.doesNotMatch(s.t + s.w + s.d, /NaN|undefined|Infinity/, wo)));
    assert.doesNotMatch(B.zusammenbau(p, {}), /NaN|Infinity|undefined/, wo);
  }
});
