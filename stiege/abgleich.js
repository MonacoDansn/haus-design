/* Stiege aufmessen: Abgleich der Maße mit einer Datei im GitHub-Repository, damit Handy und PC denselben Stand sehen.
   Ohne Bildschirmzugriff, läuft im Browser und in Node.

   Grundsatz: Jeder Teil des Stands trägt die Zeit seiner letzten Änderung (jede Stufe, die Einstellungen, die Anzahl
   der Stufen). Beim Mischen zweier Stände gilt je Teil die spätere Änderung. So gehen Maße vom Handy nicht verloren,
   nur weil am PC inzwischen etwas anderes geändert wurde. Bei gleicher Zeit gewinnt die Stufe mit mehr eingetragenen
   Maßen, sonst der Stand aus dem Repository, damit alle Geräte beim selben Stand landen.
   Zeit 0 heißt: unberührte Vorlage. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.StiegeAbgleich = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function zeit(v) { v = Number(v); return (isFinite(v) && v > 0) ? Math.floor(v) : 0; }
  function sortiert(o) {
    var out = {};
    Object.keys(o || {}).sort().forEach(function (k) { out[k] = o[k]; });
    return out;
  }

  function stufeDoc(s) {
    s = s || {};
    return {
      form: String(s.form || 'viereck'),
      links: s.links === 'offen' ? 'offen' : 'wand',
      rechts: s.rechts === 'offen' ? 'offen' : 'wand',
      zugabeLinks: Number(s.zugabeLinks) || 0,
      zugabeRechts: Number(s.zugabeRechts) || 0,
      masse: sortiert(s.masse),
      notiz: String(s.notiz || ''),
      info: String(s.info || ''),
      plan: Array.isArray(s.plan) ? JSON.parse(JSON.stringify(s.plan)) : null,
      zeit: zeit(s.zeit)
    };
  }

  /* Der Stand in der Form, in der er im Repository liegt: immer gleiche Reihenfolge der Felder, eigene Kopie.
     Die angewählte Stufe und die gespiegelte Ansicht gehören nicht dazu, sie gelten nur am Gerät. */
  function dokument(z) {
    z = z || {};
    return {
      format: 'stiege-aufmass', version: 1,
      einst: sortiert(z.einst), einstZeit: zeit(z.einstZeit), anzahlZeit: zeit(z.anzahlZeit),
      stufen: (Array.isArray(z.stufen) ? z.stufen : []).map(stufeDoc)
    };
  }
  function text(d) { return JSON.stringify(dokument(d), null, 1); }
  function gleich(a, b) { return text(a) === text(b); }
  function inhalt(s) { var c = stufeDoc(s); delete c.zeit; return JSON.stringify(c); }
  function hatInhalt(d) {
    d = dokument(d);
    return d.einstZeit > 0 || d.anzahlZeit > 0 || d.stufen.some(function (s) { return s.zeit > 0; });
  }

  function spaeter(alt, jetzt) { return Math.max(zeit(jetzt), zeit(alt) + 1); }

  /* Vergleicht den Stand z der Seite mit dem Dokument vom letzten Speichern und setzt die Zeit an allem,
     was sich geändert hat. Ergebnis: true, wenn sich am Inhalt etwas geändert hat. */
  function stempeln(vorher, z, jetzt) {
    var neu = dokument(z), geaendert = false;
    vorher = dokument(vorher);
    if (JSON.stringify(neu.einst) !== JSON.stringify(vorher.einst)) { z.einstZeit = spaeter(z.einstZeit, jetzt); geaendert = true; }
    if (neu.stufen.length !== vorher.stufen.length) { z.anzahlZeit = spaeter(z.anzahlZeit, jetzt); geaendert = true; }
    z.stufen.forEach(function (s, i) {
      if (i >= vorher.stufen.length || inhalt(s) !== inhalt(vorher.stufen[i])) { s.zeit = spaeter(s.zeit, jetzt); geaendert = true; }
    });
    return geaendert;
  }

  /* Stand von vor dem Abgleich, noch ohne Zeiten: Was von der Vorlage abweicht, bekommt die Zeit 1.
     Das schlägt eine unberührte Vorlage, verliert aber gegen jede echte spätere Änderung.
     Leere Stufen bleiben bei 0, damit sie auf einem anderen Gerät keine gemessenen Stufen überschreiben. */
  function altbestand(z, vorlage) {
    var v = dokument(vorlage), d = dokument(z);
    z.einstZeit = JSON.stringify(d.einst) !== JSON.stringify(v.einst) ? 1 : 0;
    z.anzahlZeit = d.stufen.length !== v.stufen.length ? 1 : 0;
    z.stufen.forEach(function (s, i) { s.zeit = (i >= v.stufen.length || inhalt(s) !== inhalt(v.stufen[i])) ? 1 : 0; });
    return z;
  }

  function anzahlMasse(s) {
    return Object.keys(s.masse).filter(function (k) { return String(s.masse[k]).trim() !== ''; }).length;
  }

  /* Mischt den Stand des Geräts mit dem aus dem Repository. Ergebnis ist ein neues Dokument.
     Gleiche Zeit kommt vor allem beim ersten Abgleich alter Stände vor (alle mit Zeit 1): Dann darf eine Stufe,
     an der auf einem Gerät nur etwas umgestellt wurde, die gemessene Stufe des anderen Geräts nicht verdrängen. */
  function mischen(lokal, fern) {
    var l = dokument(lokal), f = dokument(fern);
    var n = (l.anzahlZeit > f.anzahlZeit ? l : f).stufen.length, stufen = [];
    for (var i = 0; i < n; i++) {
      var a = l.stufen[i], b = f.stufen[i];
      stufen.push(!b ? a : !a ? b : ((a.zeit > b.zeit || (a.zeit === b.zeit && anzahlMasse(a) > anzahlMasse(b))) ? a : b));
    }
    return {
      format: 'stiege-aufmass', version: 1,
      einst: l.einstZeit > f.einstZeit ? l.einst : f.einst,
      einstZeit: Math.max(l.einstZeit, f.einstZeit), anzahlZeit: Math.max(l.anzahlZeit, f.anzahlZeit),
      stufen: stufen
    };
  }

  /* ---------- Zugriff auf GitHub ---------- */

  /* art: netz (keine Verbindung), token (abgelehnt), recht (darf nicht schreiben), gesperrt (Lesen verweigert,
     meist zu viele Abfragen ohne Anmeldung), konflikt (jemand anderer hat inzwischen gespeichert), fehler (sonstiges) */
  function fehler(art, status) {
    var e = new Error('GitHub: ' + art + (status ? ' (' + status + ')' : ''));
    e.art = art; e.status = status || 0;
    return e;
  }
  function nachB64(t) {
    var b = new TextEncoder().encode(t), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s);
  }
  function ausB64(b) {
    var s = atob(String(b).replace(/\s/g, '')), a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return new TextDecoder('utf-8').decode(a);
  }

  /* o: { besitzer, repo, zweig, pfad, fetch, token: function () -> Text oder leer }
     Die Datei liegt in einem eigenen Zweig, damit nicht jedes Speichern die Seite neu baut. */
  function github(o) {
    var basis = 'https://api.github.com/repos/' + o.besitzer + '/' + o.repo + '/contents/' + o.pfad;
    function kopf(mitInhalt) {
      var h = { Accept: 'application/vnd.github+json' }, t = o.token();
      if (t) h.Authorization = 'Bearer ' + t;
      if (mitInhalt) h['Content-Type'] = 'application/json';
      return h;
    }
    function ruf(url, opt) {
      return Promise.resolve().then(function () { return o.fetch(url, opt); }).catch(function () { throw fehler('netz'); });
    }
    return {
      /* Ergebnis: { vorhanden, sha, text } */
      lesen: function () {
        return ruf(basis + '?ref=' + encodeURIComponent(o.zweig), { method: 'GET', headers: kopf(false), cache: 'no-store' }).then(function (r) {
          if (r.status === 404) return { vorhanden: false, sha: null, text: null };
          if (r.status === 401) throw fehler('token', 401);
          if (r.status === 403 || r.status === 429) throw fehler('gesperrt', r.status);
          if (!r.ok) throw fehler('fehler', r.status);
          return r.json().then(function (j) { return { vorhanden: true, sha: j.sha, text: ausB64(j.content || '') }; });
        });
      },
      /* sha: Fassung, die überschrieben wird (leer beim ersten Anlegen). Ergebnis: { sha } der neuen Fassung. */
      schreiben: function (inhaltText, sha) {
        var k = { message: 'Stiege: Aufmaß gespeichert', content: nachB64(inhaltText), branch: o.zweig };
        if (sha) k.sha = sha;
        return ruf(basis, { method: 'PUT', headers: kopf(true), body: JSON.stringify(k), cache: 'no-store', keepalive: true }).then(function (r) {
          if (r.status === 409 || r.status === 422) throw fehler('konflikt', r.status);
          if (r.status === 401) throw fehler('token', 401);
          if (r.status === 403 || r.status === 404) throw fehler('recht', r.status);
          if (!r.ok) throw fehler('fehler', r.status);
          return r.json().then(function (j) { return { sha: j.content.sha }; });
        });
      }
    };
  }

  /* ---------- Zweites Gerät verbinden ---------- */

  /* Adresse der Seite, die ein zweites Gerät verbindet. Der Schlüssel steht hinter dem #:
     Diesen Teil schickt der Browser nicht an den Server, er bleibt am Gerät. */
  function verbindungsAdresse(seite, token) {
    return String(seite).split('#')[0] + '#verbinden=' + encodeURIComponent(token);
  }
  /* Liest den Schlüssel aus dem Teil der Adresse hinter dem #. Ergebnis: Schlüssel oder leer. */
  function tokenAusAdresse(hash) {
    var m = /^#verbinden=([A-Za-z0-9_.~%-]+)$/.exec(String(hash || '')), t;
    if (!m) return '';
    try { t = decodeURIComponent(m[1]); } catch (e) { return ''; }
    return /^[A-Za-z0-9_.-]{12,400}$/.test(t) ? t : '';
  }

  /* ---------- Ablauf ---------- */

  /* o: { dienst (lesen, schreiben), lokal: function () -> Dokument des Geräts, uebernehmen: function (Dokument),
          hatToken: function () -> ja/nein, merker: { lesen(), schreiben({ sha, text }) } }
     merker hält fest, welche Fassung aus dem Repository dieses Gerät zuletzt gesehen hat.
     laufen(holen): holen = vorher im Repository nachsehen; sonst wird gleich geschrieben und nur bei einem Konflikt
     nachgelesen. Ergebnis: 'aktuell' oder 'nurLesen' (eigene Änderungen, aber kein Token). Fehler tragen .art. */
  function abgleicher(o) {
    function fernDoc(t) {
      if (!t) return null;
      try { var d = JSON.parse(t); return (d && Array.isArray(d.stufen) && d.stufen.length) ? dokument(d) : null; }
      catch (e) { return null; }
    }
    function einmal(holen, versuch) {
      var bekannt = o.merker.lesen();
      var geholt = (holen || !bekannt)
        ? o.dienst.lesen().then(function (r) { bekannt = { sha: r.sha, text: r.text }; o.merker.schreiben(bekannt); })
        : Promise.resolve();
      return geholt.then(function () {
        var fern = fernDoc(bekannt.text), lokal = o.lokal();
        if (fern) {
          var gemischt = mischen(lokal, fern);
          if (!gleich(gemischt, lokal)) { o.uebernehmen(gemischt); lokal = o.lokal(); }
          if (gleich(lokal, fern)) return 'aktuell';
        } else if (!hatInhalt(lokal)) return 'aktuell';
        if (!o.hatToken()) return 'nurLesen';
        var t = text(lokal);
        return o.dienst.schreiben(t, bekannt.sha).then(function (w) {
          o.merker.schreiben({ sha: w.sha, text: t });
          return 'aktuell';
        }, function (e) {
          if (!e || e.art !== 'konflikt' || versuch >= 3) throw e;
          return einmal(true, versuch + 1);
        });
      });
    }
    var kette = Promise.resolve();
    return {
      /* Läufe werden nacheinander abgearbeitet, nie gleichzeitig. */
      laufen: function (holen) {
        var p = kette.then(function () { return einmal(!!holen, 0); });
        kette = p.then(function () {}, function () {});
        return p;
      }
    };
  }

  return { dokument: dokument, text: text, gleich: gleich, hatInhalt: hatInhalt, stempeln: stempeln, altbestand: altbestand,
    mischen: mischen, github: github, abgleicher: abgleicher, verbindungsAdresse: verbindungsAdresse, tokenAusAdresse: tokenAusAdresse };
});
