/* Gemeinsames Menü der Haus-Seite und einmalige PIN-Abfrage vor Änderungen.

   Einbinden auf jeder Seite:   <script src="(Pfad zum Hauptordner)/menu.js" defer></script>
   Zusätze am script-Element:
     data-sperre="CSS-Auswahl"      Bedienelemente, die erst nach dem PIN reagieren
     data-in="CSS-Auswahl"          statt der Menüleiste nur ein Link zurück, eingehängt in dieses Element (für Vollbild-Seiten)
     data-zurueck="badumbau/"       Ziel dieses Links ab dem Hauptordner (ohne Angabe: Startseite)
     data-zurueck-text="…"          Text dieses Links

   Neue Unterseite: unten in SEITEN eintragen.
   Der PIN schützt nur vor versehentlichem Verstellen. Die Seite ist öffentlich, wer gezielt sucht, kommt daran vorbei. */
(function(){
  var skript = document.currentScript; if(!skript) return;
  var basis = new URL('.', skript.src).href;
  var SEITEN = [
    {pfad:'', titel:'Start'},
    {pfad:'raeume/', titel:'Vorher/Nachher'},
    {pfad:'badumbau/', titel:'Bad-Umbau', auch:['bad/']},
    {pfad:'stiege/', titel:'Treppenmaße'},
    {pfad:'zufahrt/', titel:'Zufahrt'}
  ];
  var hier = location.href.split('#')[0].split('?')[0].replace(/index\.html$/, '');
  function aktiv(s){
    if(!s.pfad) return hier === basis;
    return [s.pfad].concat(s.auch || []).some(function(p){ return hier.indexOf(basis + p) === 0; });
  }

  var stil = document.createElement('style');
  stil.textContent =
    '.hm{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;max-width:1300px;margin:0 auto;padding:10px 16px 0;font:15px/1.3 system-ui,Segoe UI,sans-serif}' +
    '.hm a{color:var(--fg,#2a2622);text-decoration:none;padding:6px 13px;border-radius:99px;background:var(--card,#fff);border:1px solid var(--line,#8883);white-space:nowrap}' +
    '.hm a:hover,.hm a:focus-visible{border-color:var(--acc,#8a6a45)}' +
    '.hm a[aria-current=page]{background:var(--acc,#8a6a45);border-color:var(--acc,#8a6a45);color:#fff}' +
    '.hm a.hm-marke{background:none;border-color:transparent;font-weight:700;padding-left:0;font-size:17px}' +
    '.hm-zurueck{display:inline-block;margin-top:4px;font:600 12.5px/1.2 system-ui,Segoe UI,sans-serif;color:#185FA5}' +
    '@media print{.hm,.hm-zurueck{display:none}}';
  document.head.appendChild(stil);

  var ziel = skript.dataset.in ? document.querySelector(skript.dataset.in) : null;
  if(ziel){
    var z = document.createElement('a');
    z.className = 'hm-zurueck'; z.href = basis + (skript.dataset.zurueck || '');
    z.textContent = skript.dataset.zurueckText || 'Zur Haus-Übersicht';
    ziel.appendChild(z);
  } else {
    var leiste = document.createElement('div');
    leiste.className = 'hm'; leiste.setAttribute('role', 'navigation'); leiste.setAttribute('aria-label', 'Seiten');
    var marke = document.createElement('a'); marke.className = 'hm-marke'; marke.href = basis; marke.textContent = 'Haus';
    leiste.appendChild(marke);
    SEITEN.forEach(function(s){
      var a = document.createElement('a'); a.href = basis + s.pfad; a.textContent = s.titel;
      if(aktiv(s)) a.setAttribute('aria-current', 'page');
      leiste.appendChild(a);
    });
    document.body.insertBefore(leiste, document.body.firstChild);
  }

  /* ---------- PIN: einmal je Gerät, bevor etwas verstellt wird ---------- */
  var auswahl = skript.dataset.sperre; if(!auswahl) return;
  var PRUEF = '1ixxqopd7u', SCHLUESSEL = 'haus-pin-ok', offenJetzt = false;
  function pruef(t){
    var h1 = 0xdeadbeef ^ 7, h2 = 0x41c6ce57 ^ 7;
    for(var i = 0, c; i < t.length; i++){ c = t.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  function offen(){
    if(offenJetzt) return true;
    try{ return localStorage.getItem(SCHLUESSEL) === PRUEF; }catch(e){ return false; }
  }
  var abgelehnt = 0;   // ein Antippen löst mehrere Ereignisse aus: nach einem Nein nicht gleich noch einmal fragen
  function frei(){
    if(offen()) return true;
    if(Date.now() - abgelehnt < 900) return false;
    var p = window.prompt('Zum Ändern bitte einmal den PIN eingeben:');
    if(p !== null && pruef('haus:' + p.trim()) === PRUEF){
      offenJetzt = true;
      try{ localStorage.setItem(SCHLUESSEL, PRUEF); }catch(e){}
      return true;
    }
    if(p !== null) window.alert('Der PIN stimmt nicht.');
    abgelehnt = Date.now();
    return false;
  }
  function texteingabe(t){
    return t.matches('textarea,select') || (t.matches('input') && !/^(checkbox|radio|range|button|submit|reset|file|color)$/.test(t.type));
  }
  document.addEventListener('click', function(e){
    var t = e.target.closest ? e.target.closest(auswahl) : null;
    if(!t || frei()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if(texteingabe(t)) t.blur();
  }, true);
  document.addEventListener('focusin', function(e){
    var t = e.target;
    if(t.matches && t.matches(auswahl) && texteingabe(t) && !frei()) t.blur();
  }, true);
  document.addEventListener('beforeinput', function(e){
    var t = e.target;
    if(t.matches && t.matches(auswahl) && !frei()) e.preventDefault();
  }, true);
})();
