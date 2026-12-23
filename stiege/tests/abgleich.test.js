// Aufruf: node --test stiege/tests/abgleich.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../abgleich.js');

const EINST = { ueberstand: 30, schuerze: 45, rueckkantung: 25, staerke: 11, fugeWand: 2, fugeHinten: 0, altUeberstand: 0, setzstufe: 0 };
function stufe() {
  return { form: 'viereck', masse: {}, links: 'wand', rechts: 'wand', zugabeLinks: 0, zugabeRechts: 0, notiz: '', plan: null, info: '', zeit: 0 };
}
// Stand, wie ihn die Seite hält: Einstellungen, Stufen, dazu die nur am Gerät geltende Auswahl
function zustand(n) {
  return { version: 1, einst: { ...EINST }, einstZeit: 0, anzahlZeit: 0, aktiv: 0, gespiegelt: false, stufen: Array.from({ length: n }, stufe) };
}
const MASSE = { v: '987', h: '990', l: '251', r: '249', d1: '1018' };

/* ---------- Zeitstempel ---------- */

test('Eine geänderte Stufe bekommt die aktuelle Zeit, die anderen behalten ihre', () => {
  const z = zustand(3), vorher = A.dokument(z);
  z.stufen[1].masse.v = '987';
  assert.equal(A.stempeln(vorher, z, 5000), true);
  assert.deepEqual(z.stufen.map(s => s.zeit), [0, 5000, 0]);
  assert.equal(z.einstZeit, 0); assert.equal(z.anzahlZeit, 0);
});

test('Eine geänderte Einstellung stempelt nur die Einstellungen', () => {
  const z = zustand(2), vorher = A.dokument(z);
  z.einst.fugeWand = 3;
  assert.equal(A.stempeln(vorher, z, 7000), true);
  assert.equal(z.einstZeit, 7000);
  assert.deepEqual(z.stufen.map(s => s.zeit), [0, 0]);
});

test('Angefügte und entfernte Stufen stempeln die Anzahl', () => {
  const z = zustand(2), vorher = A.dokument(z);
  z.stufen.push(stufe());
  assert.equal(A.stempeln(vorher, z, 8000), true);
  assert.equal(z.anzahlZeit, 8000);
  const danach = A.dokument(z);
  z.stufen.pop();
  assert.equal(A.stempeln(danach, z, 9000), true);
  assert.equal(z.anzahlZeit, 9000);
});

test('Eine andere Stufe anzuwählen ist keine Änderung', () => {
  const z = zustand(3), vorher = A.dokument(z);
  z.aktiv = 2; z.gespiegelt = true;
  assert.equal(A.stempeln(vorher, z, 5000), false);
  assert.deepEqual(z.stufen.map(s => s.zeit), [0, 0, 0]);
});

test('Die Zeit einer Stufe läuft nie rückwärts, auch wenn die Uhr des Geräts nachgeht', () => {
  const z = zustand(1); z.stufen[0].zeit = 9000;
  const vorher = A.dokument(z);
  z.stufen[0].masse.v = '1000';
  A.stempeln(vorher, z, 5000);
  assert.ok(z.stufen[0].zeit > 9000, 'neue Zeit ' + z.stufen[0].zeit);
});

/* ---------- Mischen ---------- */

test('Maße vom Handy und eine Einstellung vom PC bleiben beide erhalten', () => {
  const handy = zustand(3), pc = zustand(3);
  handy.stufen[0].masse = { ...MASSE }; handy.stufen[0].zeit = 100;
  pc.einst.fugeWand = 4; pc.einstZeit = 200;
  for (const m of [A.mischen(A.dokument(handy), A.dokument(pc)), A.mischen(A.dokument(pc), A.dokument(handy))]) {
    assert.deepEqual(m.stufen[0].masse, MASSE);
    assert.equal(m.einst.fugeWand, 4);
  }
});

test('Bei derselben Stufe gilt die spätere Änderung', () => {
  const a = zustand(2), b = zustand(2);
  a.stufen[1].masse = { v: '1000' }; a.stufen[1].zeit = 300;
  b.stufen[1].masse = { v: '1004' }; b.stufen[1].zeit = 400;
  assert.equal(A.mischen(A.dokument(a), A.dokument(b)).stufen[1].masse.v, '1004');
  assert.equal(A.mischen(A.dokument(b), A.dokument(a)).stufen[1].masse.v, '1004');
});

test('Ein Gerät ohne eigene Eingaben überschreibt keine gemessenen Stufen', () => {
  const leer = zustand(3), gemessen = zustand(3);
  gemessen.stufen.forEach((s, i) => { s.masse = { ...MASSE }; s.zeit = 100 + i; });
  const m = A.mischen(A.dokument(leer), A.dokument(gemessen));
  assert.deepEqual(m.stufen.map(s => Object.keys(s.masse).length), [5, 5, 5]);
  assert.ok(A.gleich(m, A.dokument(gemessen)));
});

test('Später gelöschte Maße bleiben gelöscht', () => {
  const alt = zustand(1), neu = zustand(1);
  alt.stufen[0].masse = { ...MASSE }; alt.stufen[0].zeit = 100;
  neu.stufen[0].masse = {}; neu.stufen[0].zeit = 500;
  assert.deepEqual(A.mischen(A.dokument(alt), A.dokument(neu)).stufen[0].masse, {});
});

test('Die Anzahl der Stufen folgt dem Gerät, das sie zuletzt geändert hat', () => {
  const kurz = zustand(13), lang = zustand(15);
  kurz.anzahlZeit = 900; lang.anzahlZeit = 600;
  lang.stufen[14].masse = { v: '800' }; lang.stufen[14].zeit = 700;
  assert.equal(A.mischen(A.dokument(lang), A.dokument(kurz)).stufen.length, 13);
  lang.anzahlZeit = 950;
  const m = A.mischen(A.dokument(kurz), A.dokument(lang));
  assert.equal(m.stufen.length, 15);
  assert.equal(m.stufen[14].masse.v, '800');
});

test('Bei gleicher Zeit gilt der Stand aus dem Repository, damit alle Geräte beim selben Stand landen', () => {
  const lokal = zustand(1), fern = zustand(1);
  lokal.stufen[0].notiz = 'lokal'; lokal.stufen[0].zeit = 1;
  fern.stufen[0].notiz = 'fern'; fern.stufen[0].zeit = 1;
  assert.equal(A.mischen(A.dokument(lokal), A.dokument(fern)).stufen[0].notiz, 'fern');
});

test('Bei gleicher Zeit gewinnt die Stufe mit mehr eingetragenen Maßen, egal von welcher Seite sie kommt', () => {
  // erster Abgleich zweier alter Stände: am Handy gemessen, am PC nur die linke Seite umgestellt, beide mit Zeit 1
  const handy = zustand(2), pc = zustand(2);
  handy.stufen[0].masse = { ...MASSE }; handy.stufen[0].zeit = 1;
  pc.stufen[0].links = 'offen'; pc.stufen[0].zeit = 1;
  assert.deepEqual(A.mischen(A.dokument(handy), A.dokument(pc)).stufen[0].masse, MASSE, 'Handy gleicht ab, PC war zuerst im Repository');
  assert.deepEqual(A.mischen(A.dokument(pc), A.dokument(handy)).stufen[0].masse, MASSE, 'PC gleicht ab, Handy war zuerst im Repository');
});

test('Mischen verändert seine Eingaben nicht', () => {
  const a = A.dokument(zustand(2)), b = A.dokument(zustand(2));
  b.stufen[0].masse = { v: '5' }; b.stufen[0].zeit = 9;
  const ta = A.text(a), tb = A.text(b);
  const m = A.mischen(a, b); m.stufen[0].masse.v = 'verändert'; m.einst.fugeWand = 99;
  assert.equal(A.text(a), ta); assert.equal(A.text(b), tb);
});

test('Das Dokument für das Repository enthält keine Auswahl, die nur am Gerät gilt', () => {
  const z = zustand(2); z.aktiv = 1; z.gespiegelt = true;
  const d = A.dokument(z);
  assert.equal('aktiv' in d, false); assert.equal('gespiegelt' in d, false);
  assert.ok(A.gleich(d, JSON.parse(A.text(d))), 'Text und Dokument entsprechen einander');
});

/* ---------- Altbestand: Stände von vor dem Abgleich, ohne Zeitstempel ---------- */

test('Altbestand: nur Stufen und Einstellungen mit eigenem Inhalt bekommen einen Zeitstempel', () => {
  const z = zustand(3); z.stufen.forEach(s => { delete s.zeit; }); delete z.einstZeit; delete z.anzahlZeit;
  z.stufen[1].masse = { ...MASSE };
  z.stufen[2].links = 'offen';
  A.altbestand(z, zustand(3));
  assert.deepEqual(z.stufen.map(s => s.zeit), [0, 1, 1]);
  assert.equal(z.einstZeit, 0, 'Einstellungen wie in der Vorlage');
  assert.equal(z.anzahlZeit, 0);
  const y = zustand(4); y.einst.fugeWand = 3;
  A.altbestand(y, zustand(3));
  assert.equal(y.einstZeit, 1); assert.equal(y.anzahlZeit, 1); assert.equal(y.stufen[3].zeit, 1);
});

test('Alte Maße vom Handy schlagen eine leere Vorlage, verlieren aber gegen eine echte spätere Änderung', () => {
  const handy = zustand(2); handy.stufen[0].masse = { ...MASSE }; handy.stufen[1].masse = { v: '900' };
  A.altbestand(handy, zustand(2));
  const fern = zustand(2); fern.stufen[1].masse = { v: '905' }; fern.stufen[1].zeit = 1700000000000;
  const m = A.mischen(A.dokument(handy), A.dokument(fern));
  assert.deepEqual(m.stufen[0].masse, MASSE);
  assert.equal(m.stufen[1].masse.v, '905');
});

test('Eine unberührte Vorlage hat keinen Inhalt, ein Stand mit Eingaben schon', () => {
  const z = zustand(2);
  assert.equal(A.hatInhalt(A.dokument(z)), false);
  z.stufen[0].zeit = 5;
  assert.equal(A.hatInhalt(A.dokument(z)), true);
});

/* ---------- Zweites Gerät verbinden ---------- */

test('Die Adresse zum Verbinden trägt den Schlüssel hinter dem #, wo er nicht an den Server geht', () => {
  const adr = A.verbindungsAdresse('https://monacodansn.github.io/haus-design/stiege/?v=3#aufmass', 'github_pat_11ABC_xyz-123');
  assert.equal(adr, 'https://monacodansn.github.io/haus-design/stiege/?v=3#verbinden=github_pat_11ABC_xyz-123');
  assert.equal(A.tokenAusAdresse(new URL(adr).hash), 'github_pat_11ABC_xyz-123');
});

test('Andere Sprungziele und unbrauchbare Angaben ergeben keinen Schlüssel', () => {
  for (const h of ['', '#aufmass', '#verbinden=', '#verbinden=kurz', '#verbinden=<script>alert(1)</script>', '#x&verbinden=github_pat_11ABC_xyz', '#verbinden=github pat mit leerzeichen'])
    assert.equal(A.tokenAusAdresse(h), '', h);
});

/* ---------- Zugriff auf GitHub ---------- */

const ORT = { besitzer: 'MonacoDansn', repo: 'haus-design', zweig: 'daten', pfad: 'stiege/aufmass.json' };
const ADRESSE = 'https://api.github.com/repos/MonacoDansn/haus-design/contents/stiege/aufmass.json';
function antwort(status, daten) {
  return { status, ok: status >= 200 && status < 300, json: async () => daten };
}
function dienstMit(antworten, token) {
  const rufe = [];
  const dienst = A.github({ ...ORT, token: () => token, fetch: async (url, opt) => {
    rufe.push({ url, opt });
    const a = antworten.shift();
    if (a instanceof Error) throw a;
    return a;
  } });
  return { dienst, rufe };
}
const UMLAUT = '{\n "notiz": "Sockelleiste größer, 3 × Dübel"\n}';
// So liefert GitHub den Inhalt: base64 mit Zeilenumbrüchen
const UMLAUT_B64 = Buffer.from(UMLAUT, 'utf8').toString('base64').replace(/(.{20})/g, '$1\n');

test('Lesen holt die Datei aus dem Datenzweig und entschlüsselt Umlaute richtig', async () => {
  const { dienst, rufe } = dienstMit([antwort(200, { sha: 'abc', content: UMLAUT_B64, encoding: 'base64' })], 'geheim');
  assert.deepEqual(await dienst.lesen(), { vorhanden: true, sha: 'abc', text: UMLAUT });
  assert.equal(rufe[0].url, ADRESSE + '?ref=daten');
  assert.equal(rufe[0].opt.headers.Authorization, 'Bearer geheim');
  assert.equal(rufe[0].opt.cache, 'no-store', 'sonst liefert der Browser bis zu einer Minute lang einen alten Stand');
});

test('Lesen ohne Token schickt keine Anmeldung, eine fehlende Datei ist kein Fehler', async () => {
  const { dienst, rufe } = dienstMit([antwort(404, { message: 'Not Found' })], '');
  assert.deepEqual(await dienst.lesen(), { vorhanden: false, sha: null, text: null });
  assert.equal('Authorization' in rufe[0].opt.headers, false);
});

test('Schreiben schickt Text, Zweig und die bekannte Fassung und liefert die neue', async () => {
  const { dienst, rufe } = dienstMit([antwort(200, { content: { sha: 'neu' } })], 'geheim');
  assert.deepEqual(await dienst.schreiben(UMLAUT, 'abc'), { sha: 'neu' });
  assert.equal(rufe[0].url, ADRESSE); assert.equal(rufe[0].opt.method, 'PUT');
  const koerper = JSON.parse(rufe[0].opt.body);
  assert.equal(Buffer.from(koerper.content, 'base64').toString('utf8'), UMLAUT);
  assert.equal(koerper.branch, 'daten'); assert.equal(koerper.sha, 'abc');
  assert.ok(koerper.message.length > 0);
});

test('Die erste Fassung einer Datei wird ohne bekannte Fassung angelegt', async () => {
  const { dienst, rufe } = dienstMit([antwort(201, { content: { sha: 'eins' } })], 'geheim');
  assert.deepEqual(await dienst.schreiben('{}', null), { sha: 'eins' });
  assert.equal('sha' in JSON.parse(rufe[0].opt.body), false);
});

test('Fehler von GitHub werden nach ihrer Art unterschieden', async () => {
  const art = async (p) => { try { await p; return 'kein Fehler'; } catch (e) { return e.art; } };
  assert.equal(await art(dienstMit([antwort(401, {})], 'x').dienst.lesen()), 'token');
  assert.equal(await art(dienstMit([antwort(403, {})], '').dienst.lesen()), 'gesperrt');
  assert.equal(await art(dienstMit([new TypeError('Failed to fetch')], 'x').dienst.lesen()), 'netz');
  assert.equal(await art(dienstMit([antwort(409, {})], 'x').dienst.schreiben('{}', 'alt')), 'konflikt');
  assert.equal(await art(dienstMit([antwort(422, {})], 'x').dienst.schreiben('{}', null)), 'konflikt');
  assert.equal(await art(dienstMit([antwort(401, {})], 'x').dienst.schreiben('{}', 'a')), 'token');
  assert.equal(await art(dienstMit([antwort(403, {})], 'x').dienst.schreiben('{}', 'a')), 'recht');
  assert.equal(await art(dienstMit([antwort(404, {})], 'x').dienst.schreiben('{}', 'a')), 'recht');
  assert.equal(await art(dienstMit([antwort(500, {})], 'x').dienst.schreiben('{}', 'a')), 'fehler');
});

/* ---------- Ablauf des Abgleichs, mit einem nachgebildeten Repository ---------- */

function repository() {
  const r = { text: null, sha: null, lesungen: 0, schreibungen: 0, netz: true };
  r.dienst = {
    lesen: async () => {
      if (!r.netz) throw Object.assign(new Error('kein Netz'), { art: 'netz' });
      r.lesungen++;
      return { vorhanden: r.text !== null, sha: r.sha, text: r.text };
    },
    schreiben: async (text, sha) => {
      if (!r.netz) throw Object.assign(new Error('kein Netz'), { art: 'netz' });
      if (sha !== r.sha) throw Object.assign(new Error('veraltet'), { art: 'konflikt' });
      r.schreibungen++; r.text = text; r.sha = 'fassung' + r.schreibungen;
      return { sha: r.sha };
    }
  };
  return r;
}
function geraet(r, z, mitToken) {
  const g = { z, gemerkt: null };
  g.abgleich = A.abgleicher({
    dienst: r.dienst,
    lokal: () => A.dokument(g.z),
    uebernehmen: (d) => { g.z = { ...JSON.parse(A.text(d)), aktiv: g.z.aktiv, gespiegelt: g.z.gespiegelt }; },
    hatToken: () => mitToken !== false,
    merker: { lesen: () => g.gemerkt, schreiben: (m) => { g.gemerkt = m; } }
  });
  return g;
}
function mitMassen(n, zeit) {
  const z = zustand(n);
  z.stufen.forEach((s, i) => { s.masse = { ...MASSE }; s.zeit = zeit + i; });
  return z;
}

test('Der erste Abgleich lädt die Maße hoch, wenn im Repository noch nichts liegt', async () => {
  const r = repository(), handy = geraet(r, mitMassen(3, 100));
  assert.equal(await handy.abgleich.laufen(true), 'aktuell');
  assert.equal(r.schreibungen, 1);
  assert.ok(A.gleich(JSON.parse(r.text), A.dokument(handy.z)));
});

test('Ein zweites Gerät ohne eigene Maße übernimmt den Stand und lädt nichts hoch', async () => {
  const r = repository(), handy = geraet(r, mitMassen(3, 100)), pc = geraet(r, zustand(3));
  pc.z.aktiv = 2;
  await handy.abgleich.laufen(true);
  assert.equal(await pc.abgleich.laufen(true), 'aktuell');
  assert.deepEqual(pc.z.stufen.map(s => Object.keys(s.masse).length), [5, 5, 5]);
  assert.equal(pc.z.aktiv, 2, 'die angewählte Stufe bleibt Sache des Geräts');
  assert.equal(r.schreibungen, 1);
});

test('Eine unberührte Vorlage wird nicht hochgeladen', async () => {
  const r = repository(), pc = geraet(r, zustand(3));
  assert.equal(await pc.abgleich.laufen(true), 'aktuell');
  assert.equal(r.schreibungen, 0); assert.equal(r.text, null);
});

test('Ohne Token wird gelesen, aber nie geschrieben', async () => {
  const r = repository(), handy = geraet(r, mitMassen(2, 100)), gast = geraet(r, zustand(2), false);
  await handy.abgleich.laufen(true);
  assert.equal(await gast.abgleich.laufen(true), 'aktuell', 'ein Gast mit dem Stand aus dem Repository ist aktuell');
  assert.equal(Object.keys(gast.z.stufen[0].masse).length, 5);
  gast.z.stufen[0].notiz = 'nur hier'; gast.z.stufen[0].zeit = 999;
  assert.equal(await gast.abgleich.laufen(true), 'nurLesen');
  assert.equal(r.schreibungen, 1);
  assert.equal(gast.z.stufen[0].notiz, 'nur hier', 'die eigene Eingabe bleibt am Gerät');
});

test('Hat inzwischen ein anderes Gerät gespeichert, wird neu gelesen, gemischt und dann geschrieben', async () => {
  const r = repository(), handy = geraet(r, zustand(3)), pc = geraet(r, zustand(3));
  handy.z.stufen[0].masse = { ...MASSE }; handy.z.stufen[0].zeit = 100;
  await handy.abgleich.laufen(true);
  await pc.abgleich.laufen(true);
  // beide ändern, das Handy lädt zuerst hoch; der PC weiß davon nichts und schreibt, ohne vorher zu lesen
  handy.z.stufen[1].masse = { v: '900' }; handy.z.stufen[1].zeit = 200;
  await handy.abgleich.laufen(false);
  pc.z.einst.fugeWand = 4; pc.z.einstZeit = 300;
  assert.equal(await pc.abgleich.laufen(false), 'aktuell');
  const fern = JSON.parse(r.text);
  assert.equal(fern.stufen[1].masse.v, '900', 'die Maße vom Handy sind noch da');
  assert.equal(fern.einst.fugeWand, 4, 'die Einstellung vom PC ist dazugekommen');
  assert.equal(pc.z.stufen[1].masse.v, '900', 'der PC zeigt jetzt auch die Maße vom Handy');
});

test('Ohne Netz bleibt der Stand am Gerät unberührt, der nächste Lauf holt alles nach', async () => {
  const r = repository(), handy = geraet(r, mitMassen(2, 100));
  r.netz = false;
  await assert.rejects(handy.abgleich.laufen(true), (e) => e.art === 'netz');
  assert.equal(Object.keys(handy.z.stufen[0].masse).length, 5);
  r.netz = true;
  assert.equal(await handy.abgleich.laufen(true), 'aktuell');
  assert.equal(r.schreibungen, 1);
});

test('Ein Abgleich ohne neue Eingaben schreibt nichts', async () => {
  const r = repository(), handy = geraet(r, mitMassen(2, 100));
  await handy.abgleich.laufen(true);
  await handy.abgleich.laufen(true); await handy.abgleich.laufen(false);
  assert.equal(r.schreibungen, 1);
});

test('Ein unlesbarer Stand im Repository wird durch den Stand des Geräts ersetzt', async () => {
  const r = repository(), handy = geraet(r, mitMassen(2, 100));
  r.text = 'kein json {'; r.sha = 'kaputt';
  assert.equal(await handy.abgleich.laufen(true), 'aktuell');
  assert.ok(A.gleich(JSON.parse(r.text), A.dokument(handy.z)));
});
