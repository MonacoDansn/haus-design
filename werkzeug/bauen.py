#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Baut die Haus-Seite: Startseite, Raum-Übersicht, je Raum eine Unterseite, Übersichten Bad-Umbau und Zufahrt.

Aufruf im Hauptordner des Repos:   python werkzeug/bauen.py
Interaktiven Lageplan übernehmen:  python werkzeug/bauen.py --lageplan <Datei.html>

Quelle ist alle.html: alle Räume auf einer Seite, so wie sie früher als index.html erzeugt wurde.
Kommt von dort eine neue Fassung, wird sie als alle.html abgelegt und dieses Skript neu gestartet.

Erzeugt:  index.html, haus.css,
          raeume/index.html, raeume/<Nr>/index.html, raeume/vorschlaege.css, raeume/vorschlaege.js,
          badumbau/index.html, badumbau/skizzen/index.html,
          zufahrt/index.html, zufahrt/archiv/index.html,
          img/vorschau/<Nr>.jpg, img/vorschau/vorher-nachher.jpg, img/vorschau/skizzen.jpg,
          img/vorschau/zufahrt-*.jpg (aus Seite 1 der PDFs, braucht das Python-Paket PyMuPDF)
Bleibt unberührt:  bad/, stiege/, menu.js, alle.html und alle übrigen Bilder.
Die Vorschaubilder bad3d.jpg, stahlrahmen.jpg, stiege.jpg, komponentenliste.jpg, materialliste.jpg,
zufahrt-lageplan-interaktiv.jpg und zufahrt-kosten.jpg in img/vorschau/ werden von Hand abgelegt.

Zufahrt: Die PDFs werden von Hand nach zufahrt/plaene/ (aktuell) und zufahrt/archiv/ (überholt) kopiert
und unten in ZUFAHRT bzw. ZUFAHRT_ARCHIV eingetragen. Der interaktive Lageplan ist im Original ein
HTML-Bruchstück ohne Kopf, das Schriften von Google nachlädt: --lageplan macht daraus
zufahrt/lageplan/index.html als eigene Seite ohne fremde Nachladungen und mit dem Menü.
"""
import hashlib
import html
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Bereiche der Raum-Übersicht. Räume, die hier fehlen, landen unter "Weitere Räume".
GRUPPEN = [
    ("Wohnen und Essen", ["020", "022", "024", "036"]),
    ("Küche", ["022b", "037"]),
    ("Bad und WC", ["012", "012b", "012c", "012g", "014", "026"]),
    ("Schlafen", ["015", "015k", "013"]),
    ("Galerie und Kinder", ["016", "042", "019"]),
    ("Keller und Sauna", ["045", "003"]),
    ("Eingang", ["008"]),
    ("Garten und Terrasse", ["034", "038", "033"]),
]

# Kacheln zum Bad-Umbau: Ziel ab dem Hauptordner, Vorschaubild, Titel, Text
BAD = [
    ("bad/", "bad3d.jpg", "3D-Modell", "Das neue Bad zum Drehen und Hineingehen, mit Lichtvarianten, Maßen und Spritzwasser-Simulation."),
    ("bad/#stahlrahmen", "stahlrahmen.jpg", "Stahlrahmen für den Schlosser", "Zeichnungen und Zuschnittliste der beiden Stahlrahmen in den Trennwänden."),
    ("badumbau/skizzen/", "skizzen.jpg", "Skizzen", "Grundriss, Ansichten und Schnitte als Maßskizzen."),
    ("badumbau/Bad_Komponentenliste.pdf", "komponentenliste.jpg", "Komponentenliste (PDF)", "Die Hauptkomponenten mit Alternativen, Preisen und Links."),
    ("badumbau/Materialliste_Bad.xlsx", "materialliste.jpg", "Materialliste (Excel)", "Vollständige Materialliste mit Summen und dem Zuschnitt der Stahlrahmen."),
]

SKIZZEN = {
    "01_grundriss_224x258": "Grundriss 224 × 258 cm",
    "02_ansicht_waschtischwand": "Ansicht der Waschtischwand",
    "03_seitenschnitt_schubladen_offen": "Seitenschnitt mit offenen Schubladen",
    "04_grundriss_variante_a_ausschub": "Grundriss Variante A mit Auszügen",
    "05_grundriss_varianten_b_c": "Grundriss Varianten B und C",
    "06_ansicht_varianten_b_c": "Ansicht Varianten B und C",
    "07_duschwand_aussen_heizkoerper_dachfenster": "Duschwand außen mit Heizkörper und Dachfenster",
}

# Zufahrt und Garage. Je Kachel: Ziel ab dem Hauptordner, Vorschaubild, Titel, Text, Stand,
# Ausschnitt von Seite 1 für das Vorschaubild (Anteile der Seite: links, oben, rechts, unten; None = Bild von Hand)
PLAN_HOCH = (0.045, 0.030, 0.700, 0.377)    # Planentwürfe: Blatt 1 im Hochformat, oben die Garage
STUDIE_QUER = (0.034, 0.100, 0.630, 0.732)  # Studien und Lageplan: Blatt 1 im Querformat, links die Karte
ZP = "zufahrt/plaene/"
ZA = "zufahrt/archiv/"
ZUFAHRT = [
    ("Aktuelle Entwürfe", "Zwei Wege zum Abstellplatz auf Kellerniveau: mit Garage (Plan B) oder ohne Garage (Plan C). "
     "Die Kostenschätzung gehört zu Plan B.", [
        (ZP + "Planentwurf_B_Doppelgarage_5Stufen_Burgfriedstrasse114_Rev3.pdf", "zufahrt-plan-b.jpg",
         "Plan B: Doppelgarage mit Gründach (PDF)",
         "Doppelgarage am Westgiebel, 5 Stufen unter dem Keller, Rasen auf dem Dach. Zufahrt 57,1 m, höchstens 9,4 %.",
         "Rev. 3 vom 16.10.2026 · 4 Blätter A3", PLAN_HOCH),
        (ZP + "Planentwurf_C_Parkflaeche_Kellerzugang_Burgfriedstrasse114.pdf", "zufahrt-plan-c.jpg",
         "Plan C: Parkfläche mit Kellerzugang (PDF)",
         "Ohne Garage: ebene Parkfläche für 2 Pkw, neuer Kellerzugang, Böschungen statt Mauern, kein Abtransport von Aushub. "
         "Zufahrt 59,8 m, höchstens 11,9 %.",
         "Stand 14.12.2026 · 3 Blätter A3", (0.045, 0.030, 0.820, 0.441)),
        ("zufahrt/kosten/Kostenschaetzung_Grund3222_Garage_Zufahrt.xlsx", "zufahrt-kosten.jpg",
         "Kostenschätzung zu Plan B (Excel)",
         "Richtwerte für Grundkauf, Garage und Zufahrt, je Position mit niedrigem, mittlerem und hohem Ansatz. "
         "Keine Angebote, Genauigkeit etwa ±25 bis 30 %.",
         "Stand 16.10.2026 · 3 Tabellenblätter", None),
    ]),
    ("Grundlagen und Studien", "Lageplan, Flächen und der frühere Stand mit Carport.", [
        (ZP + "Uebersicht_Gst3222_Restflaeche_Burgfriedstrasse114.pdf", "zufahrt-uebersicht.jpg",
         "Übersicht Grundstück 3222 (PDF)",
         "Was vom Hang über der Steinmauer bleibt, wenn die Zufahrt nach Plan B gebaut ist: Flächen, Schnitt und Ideen zur Nutzung.",
         "Stand 16.10.2026 · 1 Blatt A3", (0.033, 0.100, 0.633, 0.737)),
        (ZP + "Lageplan_Staudenweg29_Gst3222.pdf", "zufahrt-lageplan.jpg",
         "Lageplan Grundstück 3222 (PDF)",
         "Grenzen, Gelände, Gefälle, Stützmauer und Zäune, dazu Geländeschnitte, Grenzlängen und Grenzpunkte.",
         "Stand 15.10.2026 · 2 Blätter A3", (0.033, 0.150, 0.600, 0.751)),
        ("zufahrt/lageplan/", "zufahrt-lageplan-interaktiv.jpg",
         "Lageplan interaktiv",
         "Derselbe Lageplan zum Umschalten: Gelände oder Luftbild, Höhenlinien, Gefälle und Schnitte.",
         "Stand 15.10.2026", None),
        (ZP + "Zufahrtsstudie_Burgfriedstrasse114_RevC.pdf", "zufahrt-studie-c.jpg",
         "Zufahrtsstudie Rev. C (PDF)",
         "Früherer Stand mit Carport statt Garage: zwei Lagen im Vergleich, noch mit angenommener Kellerhöhe.",
         "Stand 15.10.2026 · 2 Blätter A3", (0.110, 0.060, 0.550, 0.527)),
    ]),
]
ZUFAHRT_ARCHIV = [
    (ZA + "Planentwurf_B_Doppelgarage_5Stufen_Burgfriedstrasse114_Rev2.pdf", "zufahrt-archiv-b-rev2.jpg",
     "Plan B, Rev. 2 (PDF)", "Wie Rev. 3, noch ohne die Flügelmauern am Tor. Abgelöst durch Rev. 3.",
     "16.10.2026 · 4 Blätter A3", PLAN_HOCH),
    (ZA + "Planentwurf_B_Doppelgarage_5Stufen_Burgfriedstrasse114.pdf", "zufahrt-archiv-b-5stufen.jpg",
     "Plan B, 5 Stufen, erste Fassung (PDF)", "Erste Fassung mit 5 Stufen, Betonsteinpflaster, noch ohne die spätere Entwässerung.",
     "16.10.2026 · 4 Blätter A3", PLAN_HOCH),
    (ZA + "Planentwurf_B_Doppelgarage_4Stufen_Burgfriedstrasse114.pdf", "zufahrt-archiv-b-4stufen.jpg",
     "Plan B, 4 Stufen (PDF)", "Vorgänger mit 4 Stufen, lichte Höhe 2,38 m, Zufahrt höchstens 9,5 %.",
     "16.10.2026 · 4 Blätter A3", PLAN_HOCH),
    (ZA + "Planentwurf_A_Doppelgarage_stufenlos_Burgfriedstrasse114.pdf", "zufahrt-archiv-a.jpg",
     "Plan A: stufenlos (verworfen, PDF)", "Verworfen. Garage auf Kellerniveau ohne Stufen, lichte Höhe 2,20 m, Zufahrt höchstens 10,9 %.",
     "16.10.2026 · 4 Blätter A3", PLAN_HOCH),
    (ZA + "Planentwurf_Doppelgarage_Zufahrt_Burgfriedstrasse114_v1.pdf", "zufahrt-archiv-v1.jpg",
     "Erster Garagenentwurf (PDF)", "Garage stufenlos, Dach als Terrasse, Zufahrt gerade am Zaun mit höchstens 12,4 %.",
     "16.10.2026 · 4 Blätter A3", PLAN_HOCH),
    (ZA + "Zufahrtsstudie_Burgfriedstrasse114_RevB.pdf", "zufahrt-archiv-studie-b.jpg",
     "Zufahrtsstudie Rev. B (PDF)", "Varianten Ost und Süd auf Kellerniveau. Die Variante Ost über den Weg der Wohnanlage ist nicht möglich und verworfen.",
     "15.10.2026 · 2 Blätter A3", STUDIE_QUER),
    (ZA + "Zufahrtsstudie_Burgfriedstrasse114_RevA.pdf", "zufahrt-archiv-studie-a.jpg",
     "Zufahrtsstudie Rev. A (PDF)", "Erste Studie: Zufahrt zu einem Stell- und Wendeplatz oder bis auf Hausniveau.",
     "15.10.2026 · 2 Blätter A3", STUDIE_QUER),
]
ZUFAHRT_HINWEIS = ('<p class="hinweis"><b>Entwurf, kein Einreichplan.</b> Alle Pläne sind Studien als Grundlage für die weitere Planung. '
                   "Einen Einreichplan muss ein befugter Planverfasser prüfen und unterfertigen. Die Grenzen stammen aus dem Grenzkataster, "
                   "Gelände und Höhen aus dem Laserscan: vor der Planung vor Ort einmessen lassen.</p>")
ZUFAHRT_QUELLEN = ('<p class="hinweis">Datengrundlagen der Pläne: Kataster © <a href="https://www.bev.gv.at/">BEV</a> (CC BY 4.0) · '
                   "Geländemodell aus dem Laserscan © Land Salzburg, SAGIS · "
                   'Luftbild: Datenquelle <a href="https://www.basemap.at/">basemap.at</a> (CC BY 4.0). '
                   "Die Pläne sind daraus abgeleitet und bearbeitet.</p>")

# Bedienelemente der Raumseiten, die erst nach dem PIN reagieren (siehe menu.js)
SPERRE = ".daumen button,.chip,#zuruck,#senden,textarea"

HAUS_CSS = """:root{--bg:#f6f3ee;--fg:#2a2622;--mut:#7a7168;--card:#fff;--acc:#8a6a45;--line:#8883}
@media (prefers-color-scheme:dark){:root{--bg:#1c1a18;--fg:#eee8e0;--mut:#a59b90;--card:#272421;--acc:#d2aa78}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,Segoe UI,sans-serif;padding-bottom:48px}
header.kopf{max-width:1300px;margin:auto;padding:20px 16px 4px}
h1{margin:0;font-size:1.8rem;text-wrap:balance}
header.kopf p{color:var(--mut);margin:.3em 0 0;max-width:72ch}
header.kopf p.pfad{font-size:.9rem;margin:0 0 4px} .pfad a{color:var(--acc)}
main{max-width:1300px;margin:auto;padding:4px 16px}
h2{margin:1.6em 0 0;font-size:1.35rem;scroll-margin-top:12px}
h2+p{color:var(--mut);margin:.2em 0 0}
h3{margin:1.2em 0 0;font-size:1.05rem;color:var(--mut);font-weight:600}
.kacheln{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(230px,100%),1fr));gap:16px;margin-top:10px}
.kacheln.gross{grid-template-columns:repeat(4,1fr);gap:20px;margin-top:16px}
.kacheln.mittel{grid-template-columns:repeat(auto-fill,minmax(min(330px,100%),1fr));gap:20px}
@media (max-width:1100px){.kacheln.gross{grid-template-columns:repeat(2,1fr)}}
@media (max-width:560px){.kacheln.gross{grid-template-columns:1fr}}
.kachel{display:flex;flex-direction:column;background:var(--card);border-radius:12px;overflow:hidden;box-shadow:0 1px 4px #0002;color:inherit;text-decoration:none;border:2px solid transparent}
.kachel:hover,.kachel:focus-visible{border-color:var(--acc);outline:none}
.kachel img{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;background:#8882}
.kachel .txt{padding:10px 14px 14px;display:flex;flex-direction:column;gap:2px}
.kachel b{font-size:1.05rem;color:var(--acc);text-wrap:balance}
.kacheln.gross .kachel b,.kacheln.mittel .kachel b{font-size:1.2rem}
.kachel span span{color:var(--mut);font-size:.9rem}
.kachel .stand:empty{display:none}
.kachel .stand{color:var(--fg);font-size:.85rem}
.hinweis{color:var(--mut);font-size:.9rem;max-width:72ch}
.hinweis a{color:var(--acc)} .hinweis b{color:var(--fg)}
.skizzen{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(440px,100%),1fr));gap:18px;margin-top:14px}
figure{margin:0;background:var(--card);border-radius:12px;overflow:hidden;box-shadow:0 1px 4px #0002}
figure img{display:block;width:100%;height:auto;background:#fff}
figcaption{padding:8px 14px 12px}
"""

RAUM_CSS = """
/* Zusätze für die Raum-Unterseiten (werkzeug/bauen.py) */
.pfad{font-size:.9rem;margin:0 0 4px!important} .pfad a{color:var(--acc)}
h1 small{color:var(--mut);font-weight:400;font-size:.8rem;margin-left:6px}
section>h2{display:none}
details.hilfe{margin-top:6px} details.hilfe p{margin:.3em 0 0}
"""

# Zeigt auf den Übersichten je Raum, was auf diesem Gerät schon bewertet ist
STAND_JS = """<script>
(function(){try{var st=JSON.parse(localStorage.getItem("haus-feedback-v1")||"{}"),k=st.karten||{},z={};
Object.keys(k).forEach(function(id){var s=k[id];if(!s||!s.v)return;var r=id.slice(0,id.lastIndexOf("_"));z[r]=z[r]||{ja:0,nein:0};z[r][s.v]++});
document.querySelectorAll("[data-raum]").forEach(function(e){var x=z[e.dataset.raum];if(x)e.textContent="Bewertet: "+x.ja+" gefällt, "+x.nein+" nicht"})}catch(e){}})();
</script>
"""


def lies(pfad):
    return io.open(pfad, encoding="utf-8").read()


def schreib(pfad, text):
    pfad.parent.mkdir(parents=True, exist_ok=True)
    io.open(pfad, "w", encoding="utf-8", newline="\n").write(text)


def kurz(text, n=10):
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:n]


def vorschau(quelle, ziel, groesse=(720, 540), rand=False):
    """Vorschaubild in fester Größe. rand=True: ganzes Bild auf weißem Grund statt Ausschnitt."""
    from PIL import Image, ImageOps
    if ziel.exists() and ziel.stat().st_mtime >= quelle.stat().st_mtime:
        return
    ziel.parent.mkdir(parents=True, exist_ok=True)
    bild = Image.open(quelle).convert("RGB")
    if rand:
        bild = ImageOps.pad(bild, groesse, Image.LANCZOS, color="#ffffff")
    else:
        bild = ImageOps.fit(bild, groesse, Image.LANCZOS, centering=(0.5, 0.5))
    bild.save(ziel, quality=80, optimize=True)


def collage(quellen, ziel, feld=(400, 300)):
    from PIL import Image, ImageOps
    ziel.parent.mkdir(parents=True, exist_ok=True)
    blatt = Image.new("RGB", (feld[0] * 2, feld[1] * 2), "#ffffff")
    for i, q in enumerate(quellen[:4]):
        teil = ImageOps.fit(Image.open(q).convert("RGB"), feld, Image.LANCZOS)
        blatt.paste(teil, ((i % 2) * feld[0], (i // 2) * feld[1]))
    blatt.save(ziel, quality=80, optimize=True)


def pdf_vorschau(pdf, ziel, ausschnitt, groesse=(720, 540)):
    """Vorschaubild aus Seite 1 eines PDF. ausschnitt = (links, oben, rechts, unten) als Anteile der Seite."""
    if ziel.exists() and ziel.stat().st_mtime >= pdf.stat().st_mtime:
        return True
    try:
        import fitz  # PyMuPDF
    except ImportError:
        return False
    from PIL import Image, ImageOps
    blatt = fitz.open(str(pdf))[0]
    r = blatt.rect
    x0, y0, x1, y1 = ausschnitt
    clip = fitz.Rect(r.x0 + x0 * r.width, r.y0 + y0 * r.height, r.x0 + x1 * r.width, r.y0 + y1 * r.height)
    zoom = 2.0 * groesse[0] / clip.width
    pm = blatt.get_pixmap(matrix=fitz.Matrix(zoom, zoom), clip=clip, alpha=False)
    bild = Image.frombytes("RGB", (pm.width, pm.height), pm.samples)
    ziel.parent.mkdir(parents=True, exist_ok=True)
    ImageOps.fit(bild, groesse, Image.LANCZOS, centering=(0.5, 0.5)).save(ziel, quality=84, optimize=True)
    return True


def lageplan_uebernehmen(quelle_pfad):
    """Macht aus dem interaktiven Lageplan (HTML-Bruchstück ohne Kopf) die Seite zufahrt/lageplan/index.html."""
    text = lies(quelle_pfad)
    text, n = re.subn(r'<link[^>]+fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*', "", text)
    fremd = [u for u in re.findall(r'https?://[^\s"\'<>)]+', text) if "www.w3.org" not in u]
    assert not fremd, "Der Lageplan lädt noch Fremdes nach: %s" % fremd[:3]
    assert "<html" not in text.lower() and "<body" not in text.lower(), "erwartet wird ein Bruchstück ohne html und body"
    schnitt = text.find("</style>") + len("</style>")
    assert schnitt > len("</style>") and "<title>" in text[:schnitt], "Titel und Stil am Anfang nicht gefunden"
    seite_html = """<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
%s
<style>:root{--fg:var(--ink);--card:var(--sheet);--line:var(--rule);--acc:var(--slope)}</style>
</head><body>
%s
<script src="../../menu.js" defer></script>
</body></html>
""" % (text[:schnitt].strip(), text[schnitt:].strip())
    schreib(ROOT / "zufahrt" / "lageplan" / "index.html", seite_html)
    print("Lageplan übernommen: zufahrt/lageplan/index.html (%d Schrift-Verweise entfernt)" % n)


def kachel(ziel, bild, titel, text="", zusatz=""):
    return ('<a class="kachel" href="%s"><img src="%s" alt="" loading="lazy" width="720" height="540">'
            '<span class="txt"><b>%s</b>%s%s</span></a>' % (ziel, bild, titel, "<span>%s</span>" % text if text else "", zusatz))


def seite(titel, rel, kopf, inhalt, vers, skript=""):
    return """<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta http-equiv="Cache-Control" content="no-cache">
<title>%s</title>
<link rel="stylesheet" href="%shaus.css?v=%s">
</head><body>
<header class="kopf">%s</header>
<main>
%s
</main>
%s<script src="%smenu.js?v=%s" defer></script>
</body></html>
""" % (titel, rel, vers["haus"], kopf, inhalt, skript, rel, vers["menu"])


def main():
    if len(sys.argv) > 1:
        if len(sys.argv) == 3 and sys.argv[1] == "--lageplan":
            return lageplan_uebernehmen(Path(sys.argv[2]))
        sys.exit("Aufruf: python werkzeug/bauen.py   oder   python werkzeug/bauen.py --lageplan <Datei.html>")
    quelle_pfad = ROOT / "alle.html"
    if not quelle_pfad.exists():
        sys.exit("alle.html fehlt: die Seite mit allen Räumen als alle.html in den Hauptordner legen.")
    quelle = lies(quelle_pfad)

    # ---------- Quelle zerlegen ----------
    css = re.search(r"<style[^>]*>(.*?)</style>", quelle, re.S).group(1)
    skripte = re.findall(r"<script[^>]*>(.*?)</script>", quelle, re.S)
    assert len(skripte) == 1, "erwartet wird genau ein Skript in alle.html"
    js = skripte[0]
    hilfe = re.search(r"<header>.*?<p>(.*?)</p>\s*</header>", quelle, re.S).group(1)
    filterleiste = re.search(r'<div class="filter".*?</div>', quelle, re.S).group(0)
    ende = quelle.rfind("</section>") + len("</section>")
    fuss = quelle[ende:quelle.find("<script", ende)].strip()
    assert 'id="dlg"' in fuss and 'id="oeffnen"' in fuss, "Feedback-Leiste oder Dialog nicht gefunden"

    raeume = []
    for rid, innen in re.findall(r'<section id="r([^"]+)">(.*?)</section>', quelle, re.S):
        kopf = re.search(r"<h2>(.*?)<small>(.*?)</small></h2>", innen, re.S)
        nr = re.search(r'class="raumtext" data-raum="([^"]+)"', innen)
        vorher = re.search(r'src="(img/vorher/[^"?]+)', innen)
        nachher = re.search(r'src="(img/nachher/[^"?]+)', innen)
        raeume.append({
            "id": rid, "nr": nr.group(1) if nr else rid, "html": innen,
            "name_html": kopf.group(1).strip(), "name": html.unescape(re.sub(r"<[^>]+>", "", kopf.group(1))).strip(),
            "foto": kopf.group(2).strip(), "anzahl": innen.count('<article class="var"'),
            "vorher": vorher.group(1) if vorher else None, "nachher": nachher.group(1) if nachher else None,
        })
    assert raeume, "keine Räume in alle.html gefunden"
    nach_id = {r["id"]: r for r in raeume}
    gruppen = [(titel, [nach_id[i] for i in ids if i in nach_id]) for titel, ids in GRUPPEN]
    bekannt = {i for _, ids in GRUPPEN for i in ids}
    rest = [r for r in raeume if r["id"] not in bekannt]
    if rest:
        gruppen.append(("Weitere Räume", rest))
    gruppen = [g for g in gruppen if g[1]]
    gruppe_von = {r["id"]: titel for titel, liste in gruppen for r in liste}
    reihenfolge = [r for _, liste in gruppen for r in liste]

    # ---------- gemeinsame Dateien der Raumseiten ----------
    js2, n = re.subn(r',\s*BUILD="[0-9a-f]+";', ";", js, count=1)
    assert n == 1, "BUILD-Angabe im Skript nicht gefunden"
    alt = ("const raumNr={};document.querySelectorAll('.raumtext').forEach(t=>raumNr[t.dataset.raum]="
           "t.closest('section').querySelector('h2').firstChild.textContent.trim());")
    assert alt in js2, "Stelle für die Raumnamen im Skript nicht gefunden"
    js2 = js2.replace(alt, "const raumNr=Object.assign({},RAEUME);")
    raum_js = ("/* Erzeugt von werkzeug/bauen.py aus alle.html. Nicht von Hand ändern. */\n"
               "const RAEUME=" + json.dumps({r["nr"]: r["name"] for r in raeume}, ensure_ascii=False) + ";\n" + js2.strip() + "\n")
    raum_css = "/* Erzeugt von werkzeug/bauen.py aus alle.html. Nicht von Hand ändern. */" + css.rstrip() + "\n" + RAUM_CSS
    schreib(ROOT / "raeume" / "vorschlaege.js", raum_js)
    schreib(ROOT / "raeume" / "vorschlaege.css", raum_css)
    schreib(ROOT / "haus.css", HAUS_CSS)
    vers = {"raum": kurz(raum_js + raum_css), "haus": kurz(HAUS_CSS), "menu": kurz(lies(ROOT / "menu.js"))}

    # ---------- Vorschaubilder ----------
    vdir = ROOT / "img" / "vorschau"
    for r in raeume:
        if r["vorher"]:
            vorschau(ROOT / r["vorher"], vdir / (r["id"] + ".jpg"))
    titelbilder = [ROOT / nach_id[i]["nachher"] for i in ("020", "037", "012b", "038") if i in nach_id and nach_id[i]["nachher"]]
    if len(titelbilder) == 4:
        collage(titelbilder, vdir / "vorher-nachher.jpg")
    skizzen = sorted((ROOT / "badumbau" / "skizzen").glob("*.png"))
    if skizzen:
        vorschau(skizzen[0], vdir / "skizzen.jpg", rand=True)
    zufahrt_alle = [k for _, _, liste in ZUFAHRT for k in liste] + ZUFAHRT_ARCHIV
    for ziel, bild, _, _, _, ausschnitt in zufahrt_alle:
        if not (ROOT / ziel).exists():
            print("Hinweis: Datei fehlt:", ziel)
        elif ausschnitt and not pdf_vorschau(ROOT / ziel, vdir / bild, ausschnitt):
            print("Hinweis: PyMuPDF fehlt, Vorschaubild nicht erzeugt:", "img/vorschau/" + bild)
    archivbilder = [vdir / k[1] for k in ZUFAHRT_ARCHIV if (vdir / k[1]).exists()]
    if len(archivbilder) >= 4:
        collage([archivbilder[i] for i in (3, 0, 5, 4)] if len(archivbilder) >= 6 else archivbilder[:4], vdir / "zufahrt-archiv.jpg")
    for name in ["vorher-nachher.jpg", "stiege.jpg", "zufahrt-archiv.jpg"] + [b[1] for b in BAD] + [k[1] for k in zufahrt_alle]:
        if not (vdir / name).exists():
            print("Hinweis: Vorschaubild fehlt:", "img/vorschau/" + name)

    # ---------- je Raum eine Unterseite ----------
    for i, r in enumerate(reihenfolge):
        vor = reihenfolge[i - 1] if i else None
        nach = reihenfolge[i + 1] if i + 1 < len(reihenfolge) else None
        blaettern = ('<nav aria-label="Blättern">'
                     + ('<a href="../%s/">← %s</a>' % (vor["id"], vor["name_html"]) if vor else "")
                     + '<a href="../">Alle Räume</a>'
                     + ('<a href="../%s/">%s →</a>' % (nach["id"], nach["name_html"]) if nach else "")
                     + "</nav>")
        rumpf = """<header><p class="pfad"><a href="../">Vorher/Nachher</a> › %s</p>
<h1>%s <small>%s</small></h1>
<details class="hilfe"><summary>So funktioniert das Bewerten</summary><p>%s</p></details></header>
%s
%s
<section id="r%s">%s</section>
%s
""" % (gruppe_von[r["id"]], r["name_html"], r["foto"], hilfe, blaettern, filterleiste, r["id"],
            r["html"].replace('src="img/', 'src="../../img/'), fuss)
        build = kurz(rumpf + vers["raum"], 12)
        schreib(ROOT / "raeume" / r["id"] / "index.html", """<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta http-equiv="Cache-Control" content="no-cache">
<title>%s · Vorher/Nachher</title>
<link rel="stylesheet" href="../vorschlaege.css?v=%s">
</head><body>
%s<script>const BUILD="%s";</script>
<script src="../vorschlaege.js?v=%s"></script>
<script src="../../menu.js?v=%s" defer data-sperre="%s"></script>
</body></html>
""" % (html.escape(r["name"]), vers["raum"], rumpf, build, vers["raum"], vers["menu"], SPERRE))

    # ---------- Übersichten ----------
    def raumkacheln(rel):
        teile = []
        for titel, liste in gruppen:
            teile.append("<h3>%s</h3>\n<div class=\"kacheln\">" % titel)
            for r in liste:
                wort = "Vorschlag" if r["anzahl"] == 1 else "Vorschläge"
                teile.append(kachel("%sraeume/%s/" % (rel, r["id"]), "%simg/vorschau/%s.jpg" % (rel, r["id"]), r["name_html"],
                                    "%d %s" % (r["anzahl"], wort), '<span class="stand" data-raum="%s"></span>' % r["id"]))
            teile.append("</div>")
        return "\n".join(teile)

    def badkacheln(rel):
        return "<div class=\"kacheln\">\n" + "\n".join(
            kachel(rel + ziel, "%simg/vorschau/%s" % (rel, bild), titel, text) for ziel, bild, titel, text in BAD) + "\n</div>"

    def plankachel(rel, k):
        ziel, bild, titel, text, stand, _ = k
        return kachel(rel + ziel, "%simg/vorschau/%s" % (rel, bild), titel, text, '<span class="stand">%s</span>' % stand)

    archivkachel = ("zufahrt/archiv/", "zufahrt-archiv.jpg", "Archiv",
                    "Ältere Fassungen zum Nachschlagen: frühere Garagenentwürfe, die verworfene Variante A und die ersten Zufahrtsstudien.",
                    "%d Pläne" % len(ZUFAHRT_ARCHIV), None)

    def zufahrtkacheln(rel, gegliedert):
        teile = []
        if gegliedert:
            for i, (titel, text, liste) in enumerate(ZUFAHRT):
                teile.append('<h2>%s</h2>\n<p>%s</p>\n<div class="kacheln%s">' % (titel, text, "" if i else " mittel"))
                teile += [plankachel(rel, k) for k in liste]
                teile.append("</div>")
            teile.append('<h2>Ältere Fassungen</h2>\n<p>Abgelöste und verworfene Stände.</p>\n<div class="kacheln">')
            teile += [plankachel(rel, archivkachel), "</div>"]
        else:
            teile.append('<div class="kacheln">')
            teile += [plankachel(rel, k) for _, _, liste in ZUFAHRT for k in liste] + [plankachel(rel, archivkachel), "</div>"]
        return "\n".join(teile)

    n_vor = sum(r["anzahl"] for r in raeume)
    start = """<div class="kacheln gross">
%s
%s
%s
%s
</div>
<h2 id="raeume">Vorher/Nachher nach Räumen</h2>
<p>Vorschläge je Raum zum Vergleichen und Bewerten.</p>
%s
<h2 id="badumbau">Bad-Umbau</h2>
<p>Planung des neuen Bads im Obergeschoss.</p>
%s
<h2 id="zufahrt">Zufahrt und Garage</h2>
<p>Entwürfe für die Zufahrt auf Kellerniveau, mit Garage oder mit Parkfläche.</p>
%s""" % (
        kachel("raeume/", "img/vorschau/vorher-nachher.jpg", "Vorher/Nachher", "%d Räume mit %d Vorschlägen, mit Vorschaubild je Raum." % (len(raeume), n_vor)),
        kachel("badumbau/", "img/vorschau/bad3d.jpg", "Bad-Umbau", "3D-Modell, Stahlrahmen, Skizzen, Komponentenliste und Materialliste."),
        kachel("stiege/", "img/vorschau/stiege.jpg", "Treppenmaße", "Die Stiege Stufe für Stufe aufmessen und Zeichnungen für die Stufenbretter bekommen."),
        kachel("zufahrt/", "img/vorschau/zufahrt-plan-b.jpg", "Zufahrt und Garage", "Pläne für die Zufahrt auf Kellerniveau: Doppelgarage mit Gründach oder Parkfläche mit Kellerzugang, dazu Lageplan und Studien."),
        raumkacheln(""), badkacheln(""), zufahrtkacheln("", False))
    schreib(ROOT / "index.html", seite(
        "Umgestaltung Haus", "",
        "<h1>Umgestaltung Haus</h1><p>Alle Umbaupläne an einem Ort: die Vorher/Nachher-Vorschläge je Raum, der Bad-Umbau mit 3D-Modell und Unterlagen, das Aufmaß der Stiege und die Pläne für Zufahrt und Garage.</p>",
        start, vers, STAND_JS))

    schreib(ROOT / "raeume" / "index.html", seite(
        "Vorher/Nachher · Umgestaltung Haus", "../",
        '<p class="pfad"><a href="../">Start</a> › Vorher/Nachher</p><h1>Vorher/Nachher</h1>'
        "<p>%d Räume mit %d Vorschlägen. Ein Raum öffnet seine Vorschläge zum Vergleichen und Bewerten.</p>" % (len(raeume), n_vor),
        raumkacheln("../"), vers, STAND_JS))

    schreib(ROOT / "badumbau" / "index.html", seite(
        "Bad-Umbau · Umgestaltung Haus", "../",
        '<p class="pfad"><a href="../">Start</a> › Bad-Umbau</p><h1>Bad-Umbau</h1>'
        "<p>Planung des neuen Bads im Obergeschoss, 224 × 258 cm unter der Dachschräge.</p>",
        badkacheln("../") + '\n<h2>Vorschläge zum Bad</h2>\n<p>Die Vorher/Nachher-Bilder zum Bad stehen bei den Räumen.</p>\n<div class="kacheln">\n'
        + "\n".join(kachel("../raeume/%s/" % r["id"], "../img/vorschau/%s.jpg" % r["id"], r["name_html"],
                           "%d %s" % (r["anzahl"], "Vorschlag" if r["anzahl"] == 1 else "Vorschläge"))
                    for r in dict(gruppen).get("Bad und WC", [])) + "\n</div>", vers))

    if skizzen:
        bilder = "\n".join(
            '<figure><a href="%s"><img src="%s" alt="%s" loading="lazy"></a><figcaption>%s</figcaption></figure>'
            % (p.name, p.name, html.escape(SKIZZEN.get(p.stem, p.stem)), html.escape(SKIZZEN.get(p.stem, p.stem))) for p in skizzen)
        schreib(ROOT / "badumbau" / "skizzen" / "index.html", seite(
            "Skizzen · Bad-Umbau", "../../",
            '<p class="pfad"><a href="../../">Start</a> › <a href="../">Bad-Umbau</a> › Skizzen</p><h1>Skizzen zum Bad</h1>'
            "<p>Maßskizzen aus der Planung. Ein Klick öffnet die Skizze in voller Größe.</p>",
            '<p class="hinweis">Die Skizzen 01, 04 und 05 zeigen das Duschsystem noch an der rechten Wand. '
            'Geplant ist es inzwischen mittig an der Türwand, so wie im <a href="../../bad/">3D-Modell</a>.</p>\n'
            '<div class="skizzen">\n' + bilder + "\n</div>", vers))

    schreib(ROOT / "zufahrt" / "index.html", seite(
        "Zufahrt und Garage · Umgestaltung Haus", "../",
        '<p class="pfad"><a href="../">Start</a> › Zufahrt und Garage</p><h1>Zufahrt und Garage</h1>'
        "<p>Entwürfe für eine Zufahrt vom Staudenweg auf Kellerniveau, über den Grünstreifen an der Grenze zum Grundstück 3222: "
        "mit Doppelgarage unter einem Rasendach oder als Parkfläche mit neuem Kellerzugang.</p>",
        ZUFAHRT_HINWEIS + "\n" + zufahrtkacheln("../", True) + "\n" + ZUFAHRT_QUELLEN, vers))

    schreib(ROOT / "zufahrt" / "archiv" / "index.html", seite(
        "Archiv · Zufahrt und Garage", "../../",
        '<p class="pfad"><a href="../../">Start</a> › <a href="../">Zufahrt und Garage</a> › Archiv</p><h1>Archiv Zufahrt und Garage</h1>'
        "<p>Ältere Fassungen zum Nachschlagen. Maßgeblich sind die aktuellen Entwürfe auf der Seite davor.</p>",
        ZUFAHRT_HINWEIS + '\n<div class="kacheln">\n' + "\n".join(plankachel("../../", k) for k in ZUFAHRT_ARCHIV) + "\n</div>\n"
        + ZUFAHRT_QUELLEN, vers))

    print("gebaut: %d Räume, %d Vorschläge, %d Bereiche, %d Unterlagen zur Zufahrt"
          % (len(raeume), n_vor, len(gruppen), len(zufahrt_alle)))


if __name__ == "__main__":
    main()
