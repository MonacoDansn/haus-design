// Aufruf: node --test stiege/tests/speicher.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../speicher.js');

const SCHLUESSEL = 'stiege-aufmass-v1';
// Ablage wie localStorage: ein gemeinsamer Speicher, den sich alle Tabs eines Browsers teilen
function ablage() {
  const daten = new Map();
  return {
    getItem: k => (daten.has(k) ? daten.get(k) : null),
    setItem: (k, v) => { daten.set(k, String(v)); },
    leeren: () => daten.clear()
  };
}
const MIT_MASSEN = { stufen: [{ masse: { v: '987', h: '990' } }], aktiv: 0 };
const LEER = { stufen: [{ masse: {} }], aktiv: 0 };

test('Der gespeicherte Stand kommt so zurück, wie er geschrieben wurde', () => {
  const a = ablage(), tab = S.speicher(a, SCHLUESSEL);
  assert.equal(tab.lesen(), null, 'vor dem ersten Speichern ist nichts da');
  tab.schreiben(MIT_MASSEN);
  assert.deepEqual(S.speicher(a, SCHLUESSEL).lesen(), MIT_MASSEN);
});

test('Ein Tab mit altem Stand merkt, dass ein zweiter Tab inzwischen gespeichert hat', () => {
  const a = ablage(), alt = S.speicher(a, SCHLUESSEL), neu = S.speicher(a, SCHLUESSEL);
  alt.schreiben(LEER);
  neu.lesen();
  assert.equal(alt.fremdGeaendert(), false, 'solange niemand sonst schreibt, ist der Stand aktuell');
  neu.schreiben(MIT_MASSEN);
  assert.equal(alt.fremdGeaendert(), true, 'der alte Tab darf jetzt nicht mehr blind speichern');
  assert.deepEqual(alt.lesen(), MIT_MASSEN, 'er bekommt die neueren Maße');
  assert.equal(alt.fremdGeaendert(), false, 'nach dem Nachladen ist er wieder aktuell');
});

test('Ein Tab, der noch nie gespeichert hat, merkt den ersten Stand eines anderen Tabs', () => {
  const a = ablage(), alt = S.speicher(a, SCHLUESSEL), neu = S.speicher(a, SCHLUESSEL);
  assert.equal(alt.lesen(), null);
  neu.schreiben(MIT_MASSEN);
  assert.equal(alt.fremdGeaendert(), true);
});

test('Eigenes Speichern gilt nicht als fremde Änderung', () => {
  const tab = S.speicher(ablage(), SCHLUESSEL);
  tab.schreiben(LEER); tab.schreiben(MIT_MASSEN);
  assert.equal(tab.fremdGeaendert(), false);
});

test('Ein geleerter Browserspeicher gilt nicht als fremde Änderung, die offene Seite behält ihre Maße', () => {
  const a = ablage(), tab = S.speicher(a, SCHLUESSEL);
  tab.schreiben(MIT_MASSEN);
  a.leeren();
  assert.equal(tab.fremdGeaendert(), false);
});

test('Nicht lesbarer oder kaputter Speicher führt zu keinem Absturz', () => {
  const gesperrt = { getItem: () => { throw new Error('gesperrt'); }, setItem: () => { throw new Error('gesperrt'); } };
  const tab = S.speicher(gesperrt, SCHLUESSEL);
  assert.equal(tab.lesen(), null);
  assert.equal(tab.fremdGeaendert(), false);
  assert.throws(() => tab.schreiben(LEER), /gesperrt/, 'die Seite muss erfahren, dass nichts gespeichert wurde');
  const a = ablage(); a.setItem(SCHLUESSEL, 'kein json {');
  assert.equal(S.speicher(a, SCHLUESSEL).lesen(), null);
});
