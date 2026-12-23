/* Stiege aufmessen: Bedienung, Speicherung im Browser, Ausgabe. */
(function () {
  'use strict';
  var G = window.StiegeGeo, Z = window.StiegeZeichnung, A = window.StiegeAbgleich, Q = window.StiegeQr;
  var SCHLUESSEL = 'stiege-aufmass-v1';
  /* Zugriff erst beim Aufruf, weil schon window.localStorage in manchen Browsern einen Fehler wirft. */
  var SP = window.StiegeSpeicher.speicher({
    getItem: function (k) { return window.localStorage.getItem(k); },
    setItem: function (k, v) { window.localStorage.setItem(k, v); }
  }, SCHLUESSEL);
  var STANDARD = { ueberstand: 30, schuerze: 45, rueckkantung: 25, staerke: 11, fugeWand: 2, fugeHinten: 0, altUeberstand: 0, setzstufe: 0,
    fugeMin: 1, fugeMax: 4, brettBreite: 170, brettLaenge: 1800, blatt: 5, vorderbrett: 0 };
  var EINST = [
    { key: 'ueberstand', name: 'Überstand', hilfe: 'So weit steht die neue Vorderkante vor der Setzstufe darunter.' },
    { key: 'schuerze', name: 'Schürze', hilfe: 'Sichtbare Höhe der gefalteten Vorderkante. 0 ergibt ein flaches Brett ohne Faltung.' },
    { key: 'rueckkantung', name: 'Rückkantung', hilfe: 'Streifen, der unten wieder nach hinten gefaltet wird. 0 heißt keine. Im Bauplan gilt das Maß als Wunsch: Die Rückkantung wird so breit, wie im Faltbrett Platz bleibt.' },
    { key: 'staerke', name: 'Materialstärke', hilfe: 'Dicke der Parkettbretter.' },
    { key: 'fugeHinten', name: 'Fuge hinten', hilfe: 'Kleinste Luft zur nächsten Setzstufe. Läuft sie leicht schief, bleibt der Längsschnitt gerade und die Fuge wird an einem Ende größer. Stößt das Brett an eine neue Setzstufenverkleidung, hier deren Dicke eintragen. Die Luft zur Wand links und rechts stellst du beim Bauplan ein.' },
    { key: 'altUeberstand', name: 'Alter Überstand', hilfe: 'So weit steht die alte Stufenkante heute über die Setzstufe darunter vor. Einmal messen, 0 wenn bündig.' },
    { key: 'setzstufe', name: 'Neue Setzstufe', hilfe: 'Dicke einer neuen Verkleidung der Setzstufen. 0, wenn die Setzstufen bleiben, wie sie sind.' },
    /* wo: 'bauplan' = diese Felder stehen im Abschnitt Bauplan */
    { key: 'fugeMin', wo: 'bauplan', name: 'Fuge zur Wand mindestens', hilfe: 'So eng plant die Seite die Fuge an ihrer engsten Stelle. Die Teile werden damit eher groß, zu Enges nimmst du vor Ort mit dem Hobel ab.' },
    { key: 'fugeMax', wo: 'bauplan', name: 'Fuge zur Wand höchstens', hilfe: 'So weit darf sie an ihrer weitesten Stelle werden. In diesem Band bleiben die Schnitte gerade mit 90°, erst darüber gibt es einen Winkelschnitt.' },
    { key: 'brettBreite', wo: 'bauplan', name: 'Brettbreite nutzbar', hilfe: 'Breite der Sichtseite, nachdem die Nase weggeschnitten ist.' },
    { key: 'brettLaenge', wo: 'bauplan', max: 10000, name: 'Brettlänge', hilfe: 'Länge eines Parkettbretts.' },
    { key: 'blatt', wo: 'bauplan', name: 'Sägeblatt', hilfe: 'Schnittbreite des Sägeblatts. So viel kostet jeder gerade Schnitt, ein Gehrungsschnitt mit 45° das 1,41-fache.' },
    { key: 'vorderbrett', wo: 'bauplan', name: 'Breite Vorderbrett', hilfe: 'Sichtbare Breite der vordersten Reihe, auf jeder Stufe gleich. 0 heißt: Die Seite wählt sie so, dass Vorderbrett, Schürze und Rückkantung aus einem Brett kommen.' }
  ];

  /* Abgleich mit dem Repository: Die Maße liegen dort als Datei in einem eigenen Zweig. */
  var ORT = { besitzer: 'MonacoDansn', repo: 'haus-design', zweig: 'daten', pfad: 'stiege/aufmass.json' };
  var TOKEN_SCHLUESSEL = 'stiege-github-token', MERKER_SCHLUESSEL = 'stiege-aufmass-abgleich';
  function ablageLesen(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function ablageSchreiben(k, v) {
    try { if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v); return true; }
    catch (e) { return false; }
  }
  function token() { return (ablageLesen(TOKEN_SCHLUESSEL) || '').trim(); }

  var zustand, letztesDoc = null, aktivesMass = null, ausgabeTimer = null;
  var $ = function (id) { return document.getElementById(id); };

  /* Stiege laut Einreichplan: Eckpunkte in mm im Stiegenschacht, nur als Vorlage für Skizzen und Richtwerte. */
  function planStiege() {
    var p = [
      { form: 'viereck', links: 'offen', rechts: 'wand', plan: [[-280, 970], [-280, 0], [0, 0], [0, 970]], info: 'Antrittsstufe, ragt in den Raum' },
      { form: 'viereck', plan: [[0, 970], [0, 0], [630, 0], [0, 1070]], info: 'gewendelt' },
      { form: 'eck_rechts', plan: [[0, 1070], [630, 0], [1000, 0], [1000, 260], [0, 1220]], info: 'Eckstufe' },
      { form: 'viereck', plan: [[0, 1220], [1000, 260], [1000, 880], [0, 1330]], info: 'gewendelt' },
      { form: 'viereck', plan: [[0, 1330], [1000, 880], [1000, 1440], [0, 1440]], info: 'gewendelt' }
    ];
    for (var k = 0; k < 9; k++) {
      var y = 1440 + 250 * k;
      p.push({ form: 'viereck', plan: [[0, y], [1000, y], [1000, y + 250], [0, y + 250]], info: 'gerade' });
    }
    return p.map(neueStufe);
  }
  function neueStufe(v) {
    v = v || {};
    return { form: v.form || 'viereck', masse: {}, links: v.links || 'wand', rechts: v.rechts || 'wand',
      zugabeLinks: 0, zugabeRechts: 0, notiz: '', plan: v.plan || null, info: v.info || '', zeit: 0 };
  }
  function neuerZustand() {
    return { version: 1, einst: Object.assign({}, STANDARD), stufen: planStiege(), aktiv: 0, gespiegelt: false, einstZeit: 0, anzahlZeit: 0 };
  }

  function zeitVon(v) { v = Number(v); return (isFinite(v) && v > 0) ? Math.floor(v) : 0; }

  function pruefeZustand(z) {
    if (!z || typeof z !== 'object' || !Array.isArray(z.stufen) || !z.stufen.length || z.stufen.length > 40) return null;
    var out = { version: 1, einst: Object.assign({}, STANDARD), stufen: [], aktiv: 0, gespiegelt: !!z.gespiegelt,
      einstZeit: zeitVon(z.einstZeit), anzahlZeit: zeitVon(z.anzahlZeit) };
    EINST.forEach(function (f) {
      var w = z.einst ? Number(z.einst[f.key]) : NaN;
      if (isFinite(w) && w >= 0 && w < (f.max || 1000)) out.einst[f.key] = w;
    });
    for (var i = 0; i < z.stufen.length; i++) {
      var s = z.stufen[i] || {}, form = G.FORMEN[s.form] ? s.form : 'viereck';
      var st = neueStufe({ form: form, links: s.links === 'offen' ? 'offen' : 'wand', rechts: s.rechts === 'offen' ? 'offen' : 'wand', info: typeof s.info === 'string' ? s.info.slice(0, 80) : '' });
      st.zugabeLinks = isFinite(Number(s.zugabeLinks)) ? Number(s.zugabeLinks) : 0;
      st.zugabeRechts = isFinite(Number(s.zugabeRechts)) ? Number(s.zugabeRechts) : 0;
      st.notiz = typeof s.notiz === 'string' ? s.notiz.slice(0, 300) : '';
      if (Array.isArray(s.plan) && s.plan.length === G.FORMEN[form].ecken.length &&
          s.plan.every(function (q) { return Array.isArray(q) && isFinite(Number(q[0])) && isFinite(Number(q[1])); })) {
        st.plan = s.plan.map(function (q) { return [Number(q[0]), Number(q[1])]; });
      }
      if (s.masse && typeof s.masse === 'object') {
        G.FORMEN[form].masse.forEach(function (m) {
          var w = s.masse[m.key];
          if (typeof w === 'string' || typeof w === 'number') st.masse[m.key] = String(w).slice(0, 12);
        });
      }
      st.zeit = zeitVon(s.zeit);
      out.stufen.push(st);
    }
    var a = Number(z.aktiv);
    out.aktiv = (isFinite(a) && a >= 0 && a < out.stufen.length) ? Math.floor(a) : 0;
    return out;
  }

  /* Liest den Stand aus dem Browserspeicher. Ein Stand von vor dem Abgleich hat noch keine Zeiten:
     Was dort von der Vorlage abweicht, gilt als Eingabe und bekommt die Zeit 1. */
  function gespeicherterStand() {
    var roh = SP.lesen(), z = pruefeZustand(roh);
    if (z && roh.einstZeit === undefined) {
      // Die erste Fassung der Seite hatte 3 mm Wandfuge als Vorgabe, gewünscht sind 2 mm. Ein alter Stand, der noch die
      // 3 mm trägt, würde sie sonst beim ersten Abgleich als eigene Einstellung auf alle Geräte bringen.
      if (z.einst.fugeWand === 3) z.einst.fugeWand = STANDARD.fugeWand;
      A.altbestand(z, neuerZustand());
    }
    return z;
  }
  function laden() {
    return gespeicherterStand() || neuerZustand();   // nichts gespeichert oder nicht lesbar: mit der Vorlage starten
  }
  var standTimer = null;
  function standMeldung(txt) {
    var el = $('standMeldung');
    window.clearTimeout(standTimer);
    el.textContent = txt; el.hidden = !txt;
    if (txt) standTimer = window.setTimeout(function () { el.hidden = true; }, 20000);
  }
  /* Übernimmt den gespeicherten Stand, wenn inzwischen ein anderer Tab oder ein anderes Fenster gespeichert hat.
     Ohne das würde eine Seite, die noch einen alten Stand zeigt, beim nächsten Antippen die neueren Maße überschreiben. */
  function abgleichen(beimSpeichern) {
    if (!SP.fremdGeaendert()) return false;
    var z = gespeicherterStand();
    if (!z) return false;                                   // fremder Stand unbrauchbar: den eigenen behalten
    zustand = z; letztesDoc = A.dokument(zustand); aktivesMass = null; allesZeigen();
    standMeldung('In einem anderen Tab oder Fenster wurde inzwischen etwas geändert. Diese Seite zeigt jetzt den neuesten Stand.' +
      (beimSpeichern ? ' Deine letzte Eingabe hier wurde deshalb nicht übernommen, bitte wiederhole sie.' : ''));
    return true;
  }
  /* erzwingen: Sicherung laden und Zurücksetzen ersetzen den Stand bewusst, auch wenn ein anderer Tab gespeichert hat. */
  function speichern(erzwingen) {
    if (!erzwingen && abgleichen(true)) return;
    var geaendert = A.stempeln(letztesDoc, zustand, Date.now());   // merkt sich, was wann geändert wurde
    letztesDoc = A.dokument(zustand);
    try { SP.schreiben(zustand); $('speicherHinweis').hidden = true; }
    catch (e) { $('speicherHinweis').hidden = false; }
    if (geaendert) planeRepoAbgleich();
  }

  /* ---------- Abgleich mit dem Repository ---------- */
  var REPO = A.abgleicher({
    dienst: A.github({ besitzer: ORT.besitzer, repo: ORT.repo, zweig: ORT.zweig, pfad: ORT.pfad, token: token,
      fetch: function (u, o) { return window.fetch(u, o); } }),
    lokal: function () { abgleichen(false); return A.dokument(zustand); },   // erst nachsehen, ob ein anderer Tab gespeichert hat
    uebernehmen: function (doc) {
      // Einstellungen, die eine ältere Fassung der Seite auf einem anderen Gerät nicht kennt, fehlen im Dokument: die eigenen behalten.
      var z = pruefeZustand({ einst: Object.assign({}, zustand.einst, doc.einst), einstZeit: doc.einstZeit, anzahlZeit: doc.anzahlZeit, stufen: doc.stufen,
        aktiv: zustand.aktiv, gespiegelt: zustand.gespiegelt });
      if (!z || A.gleich(z, zustand)) return;
      zustand = z; letztesDoc = A.dokument(zustand); aktivesMass = null;
      try { SP.schreiben(zustand); } catch (e) { /* bleibt bis zum Schließen der Seite im Arbeitsspeicher */ }
      allesZeigen();
      standMeldung('Neuere Maße aus dem Repository übernommen.');
    },
    hatToken: function () { return !!token(); },
    merker: {
      lesen: function () { try { return JSON.parse(ablageLesen(MERKER_SCHLUESSEL) || 'null'); } catch (e) { return null; } },
      schreiben: function (m) { ablageSchreiben(MERKER_SCHLUESSEL, JSON.stringify(m)); }
    }
  });
  /* Kurztext für die Anzeige oben, Klasse, ausführlicher Text für den Abschnitt Daten */
  var REPO_TEXT = {
    laeuft: ['Abgleich läuft', '', 'Der Abgleich mit dem Repository läuft.'],
    aktuell: ['Abgeglichen', 'gut', 'Abgeglichen um {zeit}. Alle verbundenen Geräte sehen diesen Stand.'],
    gast: ['Nur lesen', 'pruefen', 'Dieses Gerät ist nicht verbunden. Die Seite liest den Stand aus dem Repository mit (zuletzt um {zeit}). Änderungen hier bleiben nur auf diesem Gerät.'],
    nurLesen: ['Nur auf diesem Gerät', 'pruefen', 'Dieses Gerät ist nicht verbunden. Deine Änderungen hier bleiben nur auf diesem Gerät.'],
    wartet: ['Wird hochgeladen', '', 'Die letzte Änderung wird gleich hochgeladen.'],
    netz: ['Kein Netz', 'pruefen', 'Keine Verbindung zu GitHub. Die Maße sind auf diesem Gerät gespeichert und werden hochgeladen, sobald wieder Netz da ist.'],
    token: ['Schlüssel abgelehnt', 'schlecht', 'GitHub lehnt den Schlüssel ab. Er ist falsch oder abgelaufen, bitte leg einen neuen an. Die Maße sind auf diesem Gerät gespeichert.'],
    recht: ['Schlüssel darf nicht schreiben', 'schlecht', 'Der Schlüssel darf in dieses Repository nicht schreiben. Beim Anlegen muss haus-design ausgewählt sein und Contents auf Read and write stehen. Die Maße sind auf diesem Gerät gespeichert.'],
    gesperrt: ['Abgleich pausiert', 'pruefen', 'GitHub nimmt gerade keine Abfragen ohne Anmeldung an (höchstens 60 je Stunde). Später noch einmal versuchen oder dieses Gerät verbinden.'],
    konflikt: ['Abgleich wiederholen', 'pruefen', 'Ein anderes Gerät hat gleichzeitig gespeichert. Der nächste Abgleich holt das nach, die Maße sind auf diesem Gerät gespeichert.'],
    fehler: ['Abgleich fehlgeschlagen', 'schlecht', 'Der Abgleich ist fehlgeschlagen. Die Maße sind auf diesem Gerät gespeichert.']
  };
  var repoTimer = null, letztesHolen = 0;
  function uhrzeit() { var d = new Date(); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function zeigeRepo(art) {
    if (art === 'aktuell' && !token()) art = 'gast';
    var e = REPO_TEXT[art] || REPO_TEXT.fehler, kurz = $('abgleichKurz');
    kurz.textContent = e[0]; kurz.className = e[1];
    $('abgleichStatus').textContent = e[2].replace('{zeit}', uhrzeit());
    $('abgleichStatus').className = e[1];
  }
  /* holen: vorher im Repository nachsehen, ob ein anderes Gerät etwas gespeichert hat */
  function repoAbgleich(holen) {
    window.clearTimeout(repoTimer); repoTimer = null;
    if (holen) letztesHolen = Date.now();
    zeigeRepo('laeuft');
    REPO.laufen(holen).then(function (s) { zeigeRepo(repoTimer ? 'wartet' : s); },
      function (e) { zeigeRepo((e && e.art) || 'fehler'); });
  }
  /* Nach einer Eingabe kurz warten, damit nicht jede getippte Ziffer eine eigene Fassung im Repository wird. */
  function planeRepoAbgleich() {
    window.clearTimeout(repoTimer);
    repoTimer = window.setTimeout(function () { repoAbgleich(false); }, 4000);
    zeigeRepo(token() ? 'wartet' : 'nurLesen');
  }
  function zeigeToken() {
    var t = token(), h;
    if (t) {
      h = '<p class="klein">Dieses Gerät ist verbunden (Schlüssel endet auf ' + Z.esc(t.slice(-4)) + '). Jede Änderung wird nach wenigen Sekunden hochgeladen.</p>' +
        '<div class="knoepfe"><button type="button" class="haupt" data-akt="handyVerbinden">Handy verbinden</button>' +
        '<button type="button" data-akt="abgleichJetzt">Jetzt abgleichen</button>' +
        '<button type="button" data-akt="tokenEntfernen">Verbindung trennen</button></div>' +
        '<div id="verbindenFeld" hidden></div>';
    } else {
      h = '<label class="notiz">Schlüssel von GitHub<input type="password" id="tokenFeld" autocomplete="off" spellcheck="false" placeholder="github_pat_ …"></label>' +
        '<div class="knoepfe"><button type="button" class="haupt" data-akt="tokenSpeichern">Schlüssel speichern</button>' +
        '<button type="button" data-akt="abgleichJetzt">Stand aus dem Repository holen</button></div>';
    }
    $('tokenBereich').innerHTML = h;
  }

  function leseZahl(txt) {
    if (txt === undefined || txt === null) return undefined;
    var t = String(txt).trim().replace(',', '.');
    if (t === '') return undefined;
    return /^\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
  }
  function werteVon(st) {
    var out = {};
    G.FORMEN[st.form].masse.forEach(function (m) {
      var w = leseZahl(st.masse[m.key]);
      if (w !== undefined) out[m.key] = w;
    });
    return out;
  }
  function vorlagePunkte(st) {
    if (st.plan && st.plan.length === G.FORMEN[st.form].ecken.length) {
      return G.lokal(st.plan.map(function (q) { return G.P(q[0], q[1]); }));
    }
    return G.FORMEN[st.form].vorlage;
  }

  /* Rechnet eine Stufe durch. status: leer, offen, fehler, gut, pruefen, schlecht */
  function rechne(st) {
    var werte = werteVon(st), r = G.loesen(st.form, werte), status;
    if (!Object.keys(werte).length) status = 'leer';
    else if (!r.ok) status = (r.fehler.length ? 'fehler' : 'offen');
    else if (!r.konvex) status = 'schlecht';
    else if (r.maxAbw > 6) status = 'schlecht';
    else if (r.maxAbw > 3) status = 'pruefen';
    else status = 'gut';
    var out = { werte: werte, r: r, status: status };
    if (r.ok) {
      out.fertig = G.fertig(st.form, r.punkte, zustand.einst, st);
      out.abw = G.abwicklung(st.form, out.fertig.punkte, zustand.einst.schuerze, zustand.einst.rueckkantung);
    }
    return out;
  }

  var STATUSTEXT = { leer: 'noch nicht gemessen', offen: 'unvollständig', fehler: 'Maße passen nicht', gut: 'gemessen', pruefen: 'nachmessen empfohlen', schlecht: 'bitte nachmessen' };
  function formName(st) { return st.info || G.FORMEN[st.form].kurz; }
  function z1(v) { return String(Math.round(v * 10) / 10).replace('.', ','); }

  /* ---------- Einstellungen ---------- */
  function zeigeEinstellungen() {
    function feld(f) {
      return '<label class="feld"><span class="n">' + f.name + '<small>' + f.hilfe + '</small></span>' +
        '<input type="text" inputmode="decimal" data-einst="' + f.key + '" value="' + z1(zustand.einst[f.key]).replace(',', '.') + '" aria-label="' + f.name + ' in Millimeter"><span class="e">mm</span></label>';
    }
    $('einstFelder').innerHTML = EINST.filter(function (f) { return !f.wo; }).map(feld).join('');
    $('bpEinst').innerHTML = EINST.filter(function (f) { return f.wo === 'bauplan'; }).map(feld).join('');
    zeigeEinstInfo();
  }
  function zeigeEinstInfo() {
    var e = zustand.einst, h = G.hinweise(e), html = '';
    html += '<p>Die neue Vorderkante liegt <b>' + z1(G.zugabeVorne(e)) + ' mm</b> vor der alten Stufenkante (Überstand plus neue Setzstufe minus alter Überstand).</p>';
    h.forEach(function (x) { html += '<p class="warn">' + Z.esc(x.text) + '</p>'; });
    var l = G.leiste(e);
    if (l.noetig && !l.mitAlterKante) {
      html += '<p><b>Hinterfütterung:</b> Hinter der Schürze bleibt ein Hohlraum von <b>' + z1(l.tiefe) + ' × ' + z1(l.hoehe) + ' mm</b> (Tiefe × Höhe). Dort gehört eine Leiste hinein, sonst trägt das Parkett den Überstand allein. Die Leiste etwa 1 mm kleiner hobeln, an die Setzstufe kleben oder schrauben, oben bündig mit der alten Stufe. Die Längen stehen in der Zuschnittliste.</p>';
    } else if (l.noetig) {
      html += '<p><b>Hinterfütterung:</b> Zwischen Schürze und alter Stufenkante bleiben <b>' + z1(l.tiefe) + ' mm</b> Luft, die Schürze ist innen ' + z1(l.hoehe) + ' mm hoch. Füll den Spalt mit einem Futterstreifen aus. Wie viel Platz unter der alten Kante bleibt, hängt von ihrer Dicke ab.</p>';
    } else if (Number(e.schuerze) > 0) {
      html += '<p><b>Hinterfütterung:</b> Hinter der Schürze bleibt kein nennenswerter Hohlraum, eine Leiste ist nicht nötig.</p>';
    }
    $('einstInfo').innerHTML = html;
    $('profil').innerHTML = Z.profil(e);
  }

  /* ---------- Aufmaß ---------- */
  function zeigeChips() {
    var fertig = 0;
    $('chips').innerHTML = zustand.stufen.map(function (st, i) {
      var s = rechne(st).status;
      if (s === 'gut' || s === 'pruefen' || s === 'schlecht') fertig++;
      return '<button type="button" class="chip ' + s + (i === zustand.aktiv ? ' an' : '') + '" data-stufe="' + i + '" title="Stufe ' + (i + 1) + ': ' + STATUSTEXT[s] + '" aria-label="Stufe ' + (i + 1) + ', ' + STATUSTEXT[s] + '">' + (i + 1) + '</button>';
    }).join('');
    $('fortschritt').textContent = fertig + ' von ' + zustand.stufen.length + ' Stufen gemessen';
  }

  function zeigeStufe() {
    var i = zustand.aktiv, st = zustand.stufen[i], f = G.FORMEN[st.form], vp = vorlagePunkte(st);
    var richt = st.plan ? G.masseAus(st.form, vp) : null, h = '';
    h += '<div class="kopf"><h3>Stufe ' + (i + 1) + ' <small>' + Z.esc(formName(st)) + '</small></h3><div class="blaettern">' +
      '<button type="button" data-akt="vor"' + (i === 0 ? ' disabled' : '') + ' aria-label="vorige Stufe">&#8249; vorige</button>' +
      '<button type="button" data-akt="weiter"' + (i === zustand.stufen.length - 1 ? ' disabled' : '') + ' aria-label="nächste Stufe">nächste &#8250;</button></div></div>';
    h += '<div class="zeile">';
    h += '<label class="breit">Form<select data-st="form">' + Object.keys(G.FORMEN).map(function (id) {
      return '<option value="' + id + '"' + (id === st.form ? ' selected' : '') + '>' + G.FORMEN[id].titel + '</option>';
    }).join('') + '</select></label>';
    ['links', 'rechts'].forEach(function (seite) {
      var gross = seite === 'links' ? 'Links' : 'Rechts';
      h += '<label>' + (seite === 'links' ? 'Linke Seite' : 'Rechte Seite') + '<select data-st="' + seite + '"><option value="wand"' + (st[seite] === 'wand' ? ' selected' : '') + '>Wand</option>' +
        '<option value="offen"' + (st[seite] === 'offen' ? ' selected' : '') + '>offen</option></select></label>';
      if (st[seite] === 'offen') {
        h += '<label>Zugabe ' + seite + '<span class="mitEinheit"><input type="text" inputmode="decimal" data-st="zugabe' + gross + '" value="' + st['zugabe' + gross] + '"><span class="e">mm</span></span></label>';
      }
    });
    h += '</div><p class="klein seitenHinweis">Wand: Die Wandfuge wird abgezogen. Offen: kein Abzug, die Kante liegt frei, eine Zugabe ist möglich.</p>';
    h += '<div class="zweispaltig"><div id="skizze" class="skizzeFeld"></div><div class="felder">';
    function massFeld(m) {
      var wert = st.masse[m.key] === undefined ? '' : st.masse[m.key], grad = m.art === 'winkel';
      return '<label class="feld' + (m.pflicht ? '' : ' frei') + '" data-feld="' + m.key + '"><span class="k">' + (m.zeichen || m.key) + '</span>' +
        '<span class="n">' + m.name + '<small>' + m.text + '</small></span>' +
        '<input type="text" inputmode="decimal" autocomplete="off" data-mass="' + m.key + '" value="' + Z.esc(wert) + '"' +
        (richt ? ' placeholder="ca. ' + Z.mm(richt[m.key]) + '"' : '') + ' aria-label="' + m.name + ', ' + m.text + (grad ? ', in Grad' : ', in Millimeter') + '"><span class="e">' + (grad ? '°' : 'mm') + '</span></label>';
    }
    var winkelMasse = f.masse.filter(function (m) { return m.art === 'winkel'; });
    h += f.masse.filter(function (m) { return m.art !== 'winkel'; }).map(massFeld).join('');
    // Winkel sind eine zweite Art, die Form festzulegen: Jeder ersetzt eine Diagonale, jeder weitere ist eine Kontrolle.
    h += '<details class="winkelFelder"' + (winkelMasse.some(function (m) { return st.masse[m.key] !== undefined; }) ? ' open' : '') + '>' +
      '<summary>Winkel eintragen, statt oder zusätzlich zu den Diagonalen</summary>' +
      '<p class="klein">Ein Winkel legt zusammen mit den Kanten die Form fest, genau wie eine Diagonale. Miss ihn mit Winkelmesser oder Schmiege auf der Trittfläche, an den beiden Kanten, die in der Ecke zusammenlaufen. Jedes weitere Maß, Winkel oder Diagonale, dient als Kontrolle. 0,1° entsprechen bei diesen Stufen etwa 0,4 mm.</p>' +
      winkelMasse.map(massFeld).join('') + '</details>';
    h += '</div></div>';
    h += '<div id="ergebnis" class="ergebnis" aria-live="polite"></div>';
    h += '<div class="knoepfe">' +
      (i > 0 && zustand.stufen[i - 1].form === st.form ? '<button type="button" data-akt="kopieren">Maße der vorigen Stufe übernehmen</button>' : '') +
      '<button type="button" data-akt="leeren">Maße dieser Stufe löschen</button></div>';
    h += '<label class="notiz">Notiz zur Stufe<input type="text" data-st="notiz" maxlength="300" value="' + Z.esc(st.notiz) + '" placeholder="zum Beispiel: Sockelleiste rechts, Heizungsrohr"></label>';
    $('stufe').innerHTML = h;
    zeigeErgebnis();
  }

  function zeigeErgebnis() {
    var i = zustand.aktiv, st = zustand.stufen[i], f = G.FORMEN[st.form], c = rechne(st), r = c.r, h = '';
    var punkte = r.ok ? r.punkte : vorlagePunkte(st);
    var zahlen = {};
    Object.keys(c.werte).forEach(function (k) { if (isFinite(c.werte[k])) zahlen[k] = c.werte[k]; });
    $('skizze').innerHTML = Z.messskizze(st.form, punkte, { aktiv: aktivesMass, werte: zahlen, fehlend: r.fehlend, links: st.links, rechts: st.rechts, winkel: r.ok });

    Array.prototype.forEach.call(document.querySelectorAll('#stufe [data-feld]'), function (el) {
      var k = el.getAttribute('data-feld');
      el.classList.toggle('falsch', (r.ungueltig || []).indexOf(k) >= 0 || (r.konflikt || []).indexOf(k) >= 0);
      el.classList.toggle('an', k === aktivesMass);
    });

    if (c.status === 'leer') {
      h = '<p>Trag die Maße in Millimeter ein. Tippst du in ein Feld, zeigt die Skizze, wo das Maß zu nehmen ist.' + (st.plan ? ' Die grauen Zahlen sind grobe Richtwerte aus dem Einreichplan.' : '') + '</p>';
    } else if (!r.ok && r.fehler.length) {
      h = r.fehler.map(function (x) { return '<p class="schlecht">' + Z.esc(x) + '</p>'; }).join('');
    } else if (!r.ok) {
      h = '<p>Es fehlen noch: <b>' + r.fehlend.join(', ') + '</b>' + (r.winkelStatt ? '. Statt der Diagonale geht auch ein Winkel.' : '') + '</p>';
    } else {
      if (!r.konvex) h += '<p class="schlecht">Die Form hat eine einspringende Ecke. Das ist bei Stufen unüblich, bitte die Maße prüfen.</p>';
      if (!r.kontrolle.length) {
        var frei = f.masse.filter(function (m) { return m.art !== 'winkel' && st.masse[m.key] === undefined; })[0];
        h += '<p>Form berechnet. Trag noch ' + (frei ? '<b>' + frei.key + '</b> (' + frei.text + ') oder einen Winkel' : 'einen Winkel') + ' ein, dann siehst du, wie genau die Messung ist.</p>';
      }
      r.kontrolle.forEach(function (k) {
        var a = Math.abs(k.abw), kl = a > 6 ? 'schlecht' : a > 3 ? 'pruefen' : 'gut';
        var urteil = a > 6 ? 'Das ist zu viel, bitte die Stufe nachmessen.' : a > 3 ? 'Brauchbar, nachmessen empfohlen.' : a > (Number(zustand.einst.fugeMin) || 0) ? 'Für die Form in Ordnung.' : 'Passt.';
        if (k.winkel) h += '<p class="' + kl + '">Kontrolle Winkel ' + k.key.slice(1) + ': gemessen ' + Z.grad(k.gemessen) + ', aus den anderen Maßen ' + Z.grad(k.berechnet) + '. Das entspricht <b>' + z1(a) + ' mm</b> an der Diagonale. ' + urteil + '</p>';
        else h += '<p class="' + kl + '">Kontrolle ' + k.key + ': gemessen ' + z1(k.gemessen) + ', aus den anderen Maßen ' + z1(k.berechnet) + ', Abweichung <b>' + z1(a) + ' mm</b>. ' + urteil + '</p>';
      });
      var fuge = Infinity;                       // engste Stelle der geplanten Wandfugen
      c.fertig.kanten.forEach(function (k) { if (k.art === 'wand') fuge = Math.min(fuge, k.fugeMin); });
      if (r.kontrolle.length && isFinite(fuge) && r.maxAbw > fuge + 0.05 && r.maxAbw <= 6) {
        h += '<p class="pruefen">Die Abweichung ist größer als die engste geplante Wandfuge von ' + z1(fuge) + ' mm. Besser nachmessen, sonst kann das Brett an der Wand klemmen.</p>';
      }
      h += '<p>Winkel der Ecken: <b>' + Z.winkelText(st.form, r.punkte) + '</b></p>' +
        '<p class="klein">Innenwinkel der Trittfläche, aus deinen Maßen gerechnet, sie stehen auch in der Skizze. 1 mm Messfehler verändert den Winkel an einer 250 mm langen Seite um etwa 0,2°.</p>';
      var bb = c.abw.bbox;
      h += '<p>Zuschnitt für dieses Brett: <b>' + Z.mm(bb.laenge) + ' × ' + Z.mm(bb.breite) + ' mm</b> (Länge entlang der Vorderkante). Die Zeichnung steht unten bei den Zeichnungen.</p>';
      h += window.StiegeBauplan.kurz(st.form, c.fertig, zustand.einst);
      if (i > 0) {
        var vor = zustand.stufen[i - 1], rv = G.loesen(vor.form, werteVon(vor));
        if (rv.ok && isFinite(c.werte.v)) {
          var hv = werteVon(vor).h, diff = Math.abs(hv - c.werte.v);
          if (diff > 20) h += '<p class="pruefen">Die Hinterkante von Stufe ' + i + ' (' + z1(hv) + ') und die Vorderkante dieser Stufe (' + z1(c.werte.v) + ') unterscheiden sich um ' + z1(diff) + ' mm. Beide liegen an derselben Setzstufe und sollten fast gleich sein.</p>';
        }
      }
    }
    $('ergebnis').innerHTML = h;
  }

  /* ---------- Übersicht und Zeichnungen ---------- */
  function planeAusgabe() {
    window.clearTimeout(ausgabeTimer);
    ausgabeTimer = window.setTimeout(zeigeAusgabe, 250);
  }

  function zeigeAusgabe() {
    var liste = [], alleDa = true, erg = zustand.stufen.map(rechne);
    zustand.stufen.forEach(function (st, i) {
      var c = erg[i];
      if (!c.r.ok) alleDa = false;
      liste.push({ form: st.form, punkte: c.r.ok ? c.r.punkte : vorlagePunkte(st), nr: i + 1, klasse: c.r.ok ? c.status : 'plan' });
    });
    var k = G.kette(liste, zustand.einst.altUeberstand);
    $('plan').innerHTML = Z.uebersicht(liste.map(function (l, i) { return { punkte: k.teile[i], nr: l.nr, klasse: l.klasse + (i === zustand.aktiv ? ' an' : '') }; }), { W: 360 });
    var dr = Math.round(k.drehung * 10) / 10, drText;
    if (Math.abs(dr) < 0.05) drText = 'Die Stiege läuft gerade.';
    else drText = 'Die Stiege dreht insgesamt um <b>' + z1(Math.abs(dr)) + '°</b> nach ' + (dr > 0 ? 'links' : 'rechts') + '.';
    $('planText').innerHTML = alleDa
      ? '<p>' + drText + ' Bei einer Viertelwendelung sollten es ungefähr 90° sein.</p>'
      : '<p>Gestrichelte Stufen sind noch nicht gemessen und nach dem Plan gezeichnet. ' + drText + '</p>';

    var lst = G.leiste(zustand.einst), leisteSumme = 0;
    var zeilen = '', summe = 0, karten = '', breite = Math.max(420, Math.min(900, ($('karten').clientWidth || 720) - 28));
    zustand.stufen.forEach(function (st, i) {
      var c = erg[i];
      if (!c.r.ok) {
        zeilen += '<tr class="fehltnoch"><td>' + (i + 1) + '</td><td>' + Z.esc(formName(st)) + '</td><td colspan="' + (lst.noetig ? 4 : 3) + '">' + STATUSTEXT[c.status] + '</td></tr>';
        return;
      }
      var bb = c.abw.bbox, fl = bb.laenge * bb.breite / 1e6, F = c.fertig.punkte;
      summe += fl;
      var leisteLang = G.dist(F[0], F[1]);
      if (lst.noetig) leisteSumme += leisteLang;
      zeilen += '<tr><td>' + (i + 1) + '</td><td>' + Z.esc(formName(st)) + '</td><td class="r">' + Z.mm(bb.laenge) + '</td><td class="r">' + Z.mm(bb.breite) + '</td><td class="r">' + fl.toFixed(2).replace('.', ',') + '</td>' + (lst.noetig ? '<td class="r">' + Z.mm(leisteLang) + '</td>' : '') + '</tr>';
      var tab = '<table class="punkte"><thead><tr><th>Nr.</th><th>Punkt</th><th class="r">X</th><th class="r">Y</th></tr></thead><tbody>';
      c.abw.kontur.forEach(function (p, n) {
        tab += '<tr><td>' + (n + 1) + '</td><td>' + c.abw.namen[n] + '</td><td class="r">' + Z.mm(p.x) + '</td><td class="r">' + Z.mm(p.y) + '</td></tr>';
      });
      tab += '</tbody></table>';
      var wtxt = Z.winkelText(st.form, F);
      var hinw = [];
      if (st.links === 'offen') hinw.push('Linke Seite offen: die Schürze endet an der Kante, eine seitliche Blende ist nicht gezeichnet.');
      if (st.rechts === 'offen') hinw.push('Rechte Seite offen: die Schürze endet an der Kante, eine seitliche Blende ist nicht gezeichnet.');
      if (c.status === 'schlecht') hinw.push('Die Kontrolle dieser Stufe weicht stark ab. Vor dem Zuschnitt nachmessen.');
      if (c.status === 'pruefen') hinw.push('Die Kontrolle dieser Stufe weicht um ' + z1(c.r.maxAbw) + ' mm ab.');
      if (!c.r.kontrolle.length) hinw.push('Ohne Kontrollmaß gemessen.');
      if (lst.noetig) hinw.push('Leiste zur Hinterfütterung: ' + z1(lst.tiefe) + ' × ' + z1(lst.hoehe) + ' mm, Länge ' + Z.mm(leisteLang) + ' mm, Enden nach dem Wandwinkel schneiden.');
      if (st.notiz) hinw.push('Notiz: ' + st.notiz);
      karten += '<article class="karte ' + c.status + '"><header><h3>Stufe ' + (i + 1) + ' <small>' + Z.esc(formName(st)) + '</small></h3>' +
        '<p>Zuschnitt ' + Z.mm(bb.laenge) + ' × ' + Z.mm(bb.breite) + ' mm' + (zustand.gespiegelt ? ' · Ansicht von der Rückseite' : ' · Ansicht von oben') + '</p></header>' +
        '<div class="rollen">' + Z.brett(st.form, F, c.abw, { W: breite, gespiegelt: zustand.gespiegelt }) + '</div>' +
        '<div class="unterZeichnung"><div><h4>Punkte zum Anreißen</h4>' + tab + '<p class="klein">X entlang der Vorderkante ab VL, Y nach hinten. Negative Y liegen in Schürze und Rückkantung.</p></div>' +
        '<div><h4>Winkel der Trittfläche</h4><p>' + wtxt + '</p>' + hinw.map(function (x) { return '<p class="klein">' + Z.esc(x) + '</p>'; }).join('') + '</div></div></article>';
    });
    $('karten').innerHTML = karten || '<p class="leerHinweis">Sobald eine Stufe vollständig gemessen ist, erscheint hier ihre Zeichnung.</p>';
    $('zuschnitt').innerHTML = '<table><thead><tr><th>Stufe</th><th>Form</th><th class="r">Länge mm</th><th class="r">Breite mm</th><th class="r">Fläche m²</th>' + (lst.noetig ? '<th class="r">Leiste mm</th>' : '') + '</tr></thead><tbody>' + zeilen +
      '</tbody><tfoot><tr><td colspan="4">Summe (ohne Verschnitt)</td><td class="r">' + summe.toFixed(2).replace('.', ',') + '</td>' +
      (lst.noetig ? '<td class="r">' + (leisteSumme / 1000).toFixed(2).replace('.', ',') + ' m</td>' : '') + '</tr></tfoot></table>' +
      (lst.noetig ? '<p class="klein">Leiste zur Hinterfütterung: Querschnitt ' + z1(lst.tiefe) + ' × ' + z1(lst.hoehe) + ' mm (Tiefe × Höhe des Hohlraums, etwa 1 mm kleiner hobeln). Die Länge entspricht der fertigen Vorderkante der Stufe.</p>' : '');
    $('gespiegelt').checked = !!zustand.gespiegelt;
    window.StiegeBauplan.zeigen($('bpAusgabe'), { einst: zustand.einst, aktiv: zustand.aktiv, stufen: zustand.stufen.map(function (st, i) {
      var c = erg[i];
      return { nr: i + 1, name: formName(st), form: st.form, status: c.status, statusText: STATUSTEXT[c.status], notiz: st.notiz,
        maxAbw: c.r.ok ? c.r.maxAbw : 0, kontrolle: !!(c.r.ok && c.r.kontrolle.length), fertig: c.fertig || null };
    }) });
  }

  /* ---------- Daten ---------- */
  function herunterladen(name, inhalt, typ) {
    var a = document.createElement('a'), url = URL.createObjectURL(new Blob([inhalt], { type: typ }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    window.setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function datum() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }

  function allesZeigen() { zeigeEinstellungen(); zeigeChips(); zeigeStufe(); zeigeAusgabe(); }
  function geheZu(i) {
    zustand.aktiv = Math.max(0, Math.min(zustand.stufen.length - 1, i));
    aktivesMass = null; speichern(); zeigeChips(); zeigeStufe(); planeAusgabe();
  }
  function meldung(txt) { $('datenMeldung').textContent = txt; }

  /* ---------- Ereignisse ---------- */
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.matches('[data-einst]')) {
      var w = leseZahl(t.value);
      t.classList.toggle('falsch', !(w === undefined || isFinite(w)));
      zustand.einst[t.getAttribute('data-einst')] = (w === undefined || !isFinite(w)) ? 0 : w;
      speichern(); zeigeEinstInfo(); zeigeErgebnis(); planeAusgabe();
    } else if (t.matches('[data-mass]')) {
      var st = zustand.stufen[zustand.aktiv], k = t.getAttribute('data-mass');
      if (t.value.trim() === '') delete st.masse[k]; else st.masse[k] = t.value.trim();
      speichern(); zeigeErgebnis(); zeigeChips(); planeAusgabe();
    } else if (t.matches('[data-st="notiz"]')) {
      zustand.stufen[zustand.aktiv].notiz = t.value; speichern(); planeAusgabe();
    } else if (t.matches('[data-st="zugabeLinks"], [data-st="zugabeRechts"]')) {
      var z = leseZahl(t.value);
      zustand.stufen[zustand.aktiv][t.getAttribute('data-st')] = (z === undefined || !isFinite(z)) ? 0 : z;
      speichern(); zeigeErgebnis(); planeAusgabe();
    }
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target, st = zustand.stufen[zustand.aktiv];
    if (t.matches('select[data-st]')) {
      var feld = t.getAttribute('data-st');
      if (feld === 'form' && t.value !== st.form) {
        var alt = st.masse; st.form = t.value; st.masse = {}; st.plan = null; st.info = '';
        G.FORMEN[st.form].masse.forEach(function (m) { if (alt[m.key] !== undefined) st.masse[m.key] = alt[m.key]; });
      } else if (feld === 'links' || feld === 'rechts') {
        st[feld] = t.value === 'offen' ? 'offen' : 'wand';
      }
      aktivesMass = null; speichern(); zeigeChips(); zeigeStufe(); planeAusgabe();
    } else if (t.id === 'gespiegelt') {
      zustand.gespiegelt = t.checked; speichern(); zeigeAusgabe();
    } else if (t.id === 'importDatei' && t.files && t.files[0]) {
      var leser = new FileReader();
      leser.onload = function () {
        var z = null;
        try { z = pruefeZustand(JSON.parse(String(leser.result))); } catch (e) { z = null; }
        if (!z) { meldung('Die Datei konnte nicht gelesen werden. Es muss eine Sicherung dieser Seite sein.'); }
        else if (window.confirm('Die Maße aus der Datei ersetzen alles, was jetzt eingetragen ist. Fortfahren?')) {
          zustand = z; aktivesMass = null; speichern(true); allesZeigen(); meldung('Sicherung geladen: ' + z.stufen.length + ' Stufen.');
        }
        t.value = '';
      };
      leser.readAsText(t.files[0]);
    }
  });

  document.addEventListener('focusin', function (ev) {
    if (ev.target.matches && ev.target.matches('[data-mass]')) { aktivesMass = ev.target.getAttribute('data-mass'); zeigeErgebnis(); }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' || !ev.target.matches || !ev.target.matches('[data-mass]')) return;
    var alle = Array.prototype.filter.call(document.querySelectorAll('#stufe [data-mass]'), function (el) { return el.offsetParent !== null; }), pos = alle.indexOf(ev.target);
    ev.preventDefault();
    if (pos >= 0 && pos < alle.length - 1) alle[pos + 1].focus(); else ev.target.blur();
  });

  document.addEventListener('click', function (ev) {
    if (ev.target.id === 'standMeldung') { standMeldung(''); return; }   // Antippen blendet die Meldung aus
    var chip = ev.target.closest('[data-stufe]');
    if (chip) {
      geheZu(Number(chip.getAttribute('data-stufe')));
      if (chip.closest('#plan')) $('aufmass').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    var mass = ev.target.closest('#skizze .mass');
    if (mass) {
      var feld = document.querySelector('#stufe [data-mass="' + mass.getAttribute('data-key') + '"]');
      if (feld) feld.focus();
      return;
    }
    var knopf = ev.target.closest('[data-akt]');
    if (!knopf) return;
    var akt = knopf.getAttribute('data-akt'), i = zustand.aktiv, st = zustand.stufen[i];
    if (akt === 'vor') geheZu(i - 1);
    else if (akt === 'weiter') geheZu(i + 1);
    else if (akt === 'kopieren' && i > 0) {
      st.masse = Object.assign({}, zustand.stufen[i - 1].masse);
      speichern(); zeigeChips(); zeigeStufe(); planeAusgabe();
    } else if (akt === 'leeren') {
      if (!Object.keys(st.masse).length || window.confirm('Alle Maße von Stufe ' + (i + 1) + ' löschen?')) {
        st.masse = {}; speichern(); zeigeChips(); zeigeStufe(); planeAusgabe();
      }
    } else if (akt === 'hinzufuegen') {
      if (zustand.stufen.length < 40) { zustand.stufen.push(neueStufe({ info: '' })); geheZu(zustand.stufen.length - 1); }
    } else if (akt === 'entfernen') {
      var letzte = zustand.stufen[zustand.stufen.length - 1];
      if (zustand.stufen.length > 1 && (!Object.keys(letzte.masse).length || window.confirm('Die letzte Stufe (' + zustand.stufen.length + ') samt ihren Maßen entfernen?'))) {
        zustand.stufen.pop(); geheZu(Math.min(zustand.aktiv, zustand.stufen.length - 1));
      }
    } else if (akt === 'drucken') {
      window.print();
    } else if (akt === 'dxf') {
      var bretter = [];
      zustand.stufen.forEach(function (s, n) { var c = rechne(s); if (c.r.ok) bretter.push({ name: 'Stufe ' + (n + 1), abw: c.abw }); });
      if (!bretter.length) meldung('Für die DXF-Datei muss mindestens eine Stufe vollständig gemessen sein.');
      else { herunterladen('stufenbretter-' + datum() + '.dxf', G.dxf(bretter), 'application/dxf'); meldung('DXF-Datei mit ' + bretter.length + ' Brettern gespeichert.'); }
    } else if (akt === 'export') {
      herunterladen('stiege-aufmass-' + datum() + '.json', JSON.stringify(zustand, null, 1), 'application/json');
      meldung('Sicherung gespeichert.');
    } else if (akt === 'import') {
      $('importDatei').click();
    } else if (akt === 'tokenSpeichern') {
      var neuesToken = ($('tokenFeld') ? $('tokenFeld').value : '').trim();
      if (!neuesToken) meldung('Bitte zuerst den Schlüssel in das Feld einfügen.');
      else if (!ablageSchreiben(TOKEN_SCHLUESSEL, neuesToken)) meldung('Dieser Browser erlaubt kein Speichern, der Schlüssel konnte nicht abgelegt werden.');
      else { zeigeToken(); meldung('Dieses Gerät ist jetzt verbunden.'); repoAbgleich(true); }
    } else if (akt === 'tokenEntfernen') {
      if (window.confirm('Verbindung auf diesem Gerät trennen? Die Maße bleiben hier und im Repository erhalten, dieses Gerät lädt dann aber nichts mehr hoch.')) {
        ablageSchreiben(TOKEN_SCHLUESSEL, null); zeigeToken(); zeigeRepo('nurLesen'); meldung('Verbindung getrennt.');
      }
    } else if (akt === 'abgleichJetzt') {
      repoAbgleich(true);
    } else if (akt === 'handyVerbinden') {
      var vf = $('verbindenFeld');
      if (!vf) return;
      if (!vf.hidden) { vf.hidden = true; vf.innerHTML = ''; return; }       // zweiter Druck schließt den Code wieder
      try {
        vf.innerHTML = '<div class="qrFeld">' + Q.svg(A.verbindungsAdresse(window.location.origin + window.location.pathname, token())) + '</div>' +
          '<p class="klein">Öffne am Handy die Kamera, halte sie auf den Code und tippe auf den Link, der erscheint. Das Handy ist dann verbunden, du musst dort nichts eintippen. ' +
          'Der Code enthält deinen Schlüssel: Zeig ihn niemandem und schließ ihn danach wieder.</p>' +
          '<div class="knoepfe"><button type="button" data-akt="handyVerbinden">Code schließen</button></div>';
        vf.hidden = false;
      } catch (e) { meldung('Der Code konnte nicht erzeugt werden.'); }
    } else if (akt === 'zuruecksetzen') {
      if (window.confirm('Wirklich alle Maße und Einstellungen löschen und mit der Vorlage neu beginnen?' +
          (token() ? ' Das gilt dann auch für den Stand im Repository und damit für alle Geräte. Frühere Stände bleiben dort im Verlauf.' : ''))) {
        zustand = neuerZustand(); aktivesMass = null; speichern(true); allesZeigen(); meldung('Alles zurückgesetzt.');
      }
    }
  });

  var breiteTimer = null, letzteBreite = 0;
  window.addEventListener('resize', function () {
    window.clearTimeout(breiteTimer);
    breiteTimer = window.setTimeout(function () {
      var b = $('karten').clientWidth;
      if (Math.abs(b - letzteBreite) > 40) { letzteBreite = b; zeigeAusgabe(); }
    }, 300);
  });

  window.addEventListener('storage', function (ev) { if (ev.key === SCHLUESSEL) abgleichen(false); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (repoTimer) repoAbgleich(false); return; }   // beim Verlassen sofort hochladen
    abgleichen(false);
    if (Date.now() - letztesHolen > (token() ? 20000 : 300000)) repoAbgleich(true);
  });
  window.addEventListener('pagehide', function () { if (repoTimer) repoAbgleich(false); });
  window.addEventListener('online', function () { repoAbgleich(true); });

  /* Zweites Gerät verbinden: Die Adresse aus dem Code trägt den Schlüssel hinter dem #.
     Er wird am Gerät abgelegt und sofort aus der Adresszeile entfernt. */
  function verbindenAusAdresse() {
    var t = A.tokenAusAdresse(window.location.hash);
    if (!t) return false;
    try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* Adresse bleibt stehen */ }
    var alt = token();
    if (alt && alt !== t && !window.confirm('Dieses Gerät ist schon verbunden. Den Schlüssel durch den neuen ersetzen?')) return false;
    if (!ablageSchreiben(TOKEN_SCHLUESSEL, t)) { meldung('Dieser Browser erlaubt kein Speichern, das Gerät konnte nicht verbunden werden.'); return false; }
    return true;
  }
  var VERBUNDEN_TEXT = 'Dieses Gerät ist jetzt verbunden. Die Maße werden abgeglichen.';
  window.addEventListener('hashchange', function () {
    if (verbindenAusAdresse()) { zeigeToken(); standMeldung(VERBUNDEN_TEXT); repoAbgleich(true); }
  });
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) abgleichen(false); });

  var neuVerbunden = verbindenAusAdresse();
  zustand = laden();
  letztesDoc = A.dokument(zustand);
  allesZeigen();
  zeigeToken();
  if (neuVerbunden) standMeldung(VERBUNDEN_TEXT);
  repoAbgleich(true);
  letzteBreite = $('karten').clientWidth;
})();
