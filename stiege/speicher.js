/* Stiege aufmessen: Speicherung im Browser, ohne Bildschirmzugriff, läuft im Browser und in Node.
   Alle Tabs und Fenster eines Browsers teilen sich denselben Speicher. Eine Seite, die länger offen ist,
   kennt nur den Stand, den sie selbst zuletzt gelesen oder geschrieben hat. Schreibt sie blind, überschreibt sie
   Maße, die inzwischen in einem anderen Tab eingetragen wurden. Deshalb merkt sich jede Seite ihren letzten Stand
   und kann vor dem Schreiben prüfen, ob jemand anderer gespeichert hat. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StiegeSpeicher = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ablage: Objekt mit getItem und setItem wie localStorage. */
  function speicher(ablage, schluessel) {
    var bekannt = null;   // Text, den diese Seite zuletzt gelesen oder geschrieben hat
    function roh() {
      try { var t = ablage.getItem(schluessel); return typeof t === 'string' ? t : null; }
      catch (e) { return null; }
    }
    return {
      /* Liest den gespeicherten Stand und merkt ihn sich. Ergebnis: Objekt oder null. */
      lesen: function () {
        bekannt = roh();
        if (!bekannt) return null;
        try { return JSON.parse(bekannt); } catch (e) { return null; }
      },
      /* true, wenn inzwischen ein anderer Tab einen anderen Stand gespeichert hat.
         Ein geleerter Speicher zählt nicht: Dann behält die offene Seite ihre Maße und schreibt sie wieder hinein. */
      fremdGeaendert: function () {
        var t = roh();
        return t !== null && t !== bekannt;
      },
      /* Schreibt den Stand. Wirft, wenn der Browser kein Speichern erlaubt. */
      schreiben: function (zustand) {
        var t = JSON.stringify(zustand);
        ablage.setItem(schluessel, t);
        bekannt = t;
      }
    };
  }

  return { speicher: speicher };
});
