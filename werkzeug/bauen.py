#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Baut die Haus-Seite: Startseite, Raum-Übersicht, je Raum eine Unterseite, Übersicht Bad-Umbau.

Aufruf im Hauptordner des Repos:   python werkzeug/bauen.py

Quelle ist alle.html: alle Räume auf einer Seite, so wie sie früher als index.html erzeugt wurde.
Kommt von dort eine neue Fassung, wird sie als alle.html abgelegt und dieses Skript neu gestartet.

Erzeugt:  index.html, haus.css,
          raeume/index.html, raeume/<Nr>/index.html, raeume/vorschlaege.css, raeume/vorschlaege.js,
          badumbau/index.html, badumbau/skizzen/index.html,
          img/vorschau/<Nr>.jpg, img/vorschau/vorher-nachher.jpg, img/vorschau/skizzen.jpg
Bleibt unberührt:  bad/, stiege/, menu.js, alle.html und alle übrigen Bilder.
Die Vorschaubilder bad3d.jpg, stahlrahmen.jpg, stiege.jpg, komponentenliste.jpg und materialliste.jpg
in img/vorschau/ werden von Hand abgelegt (Bildschirmfotos).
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
.kacheln.gross{grid-template-columns:repeat(auto-fill,minmax(min(330px,100%),1fr));gap:20px;margin-top:16px}
.kachel{display:flex;flex-direction:column;background:var(--card);border-radius:12px;overflow:hidden;box-shadow:0 1px 4px #0002;color:inherit;text-decoration:none;border:2px solid transparent}
.kachel:hover,.kachel:focus-visible{border-color:var(--acc);outline:none}
.kachel img{display:block;width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;background:#8882}
.kachel .txt{padding:10px 14px 14px;display:flex;flex-direction:column;gap:2px}
.kachel b{font-size:1.05rem;color:var(--acc);text-wrap:balance}
.kacheln.gross .kachel b{font-size:1.25rem}
.kachel span span{color:var(--mut);font-size:.9rem}
.kachel .stand:empty{display:none}
.kachel .stand{color:var(--fg);font-size:.85rem}
.hinweis{color:var(--mut);font-size:.9rem;max-width:72ch}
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
    for name in ["vorher-nachher.jpg", "stiege.jpg"] + [b[1] for b in BAD]:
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

    n_vor = sum(r["anzahl"] for r in raeume)
    start = """<div class="kacheln gross">
%s
%s
%s
</div>
<h2 id="raeume">Vorher/Nachher nach Räumen</h2>
<p>Vorschläge je Raum zum Vergleichen und Bewerten.</p>
%s
<h2 id="badumbau">Bad-Umbau</h2>
<p>Planung des neuen Bads im Obergeschoss.</p>
%s""" % (
        kachel("raeume/", "img/vorschau/vorher-nachher.jpg", "Vorher/Nachher", "%d Räume mit %d Vorschlägen, mit Vorschaubild je Raum." % (len(raeume), n_vor)),
        kachel("badumbau/", "img/vorschau/bad3d.jpg", "Bad-Umbau", "3D-Modell, Stahlrahmen, Skizzen, Komponentenliste und Materialliste."),
        kachel("stiege/", "img/vorschau/stiege.jpg", "Treppenmaße", "Die Stiege Stufe für Stufe aufmessen und Zeichnungen für die Stufenbretter bekommen."),
        raumkacheln(""), badkacheln(""))
    schreib(ROOT / "index.html", seite(
        "Umgestaltung Haus", "",
        "<h1>Umgestaltung Haus</h1><p>Alle Umbaupläne an einem Ort: die Vorher/Nachher-Vorschläge je Raum, der Bad-Umbau mit 3D-Modell und Unterlagen, und das Aufmaß der Stiege.</p>",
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

    print("gebaut: %d Räume, %d Vorschläge, %d Bereiche" % (len(raeume), n_vor, len(gruppen)))


if __name__ == "__main__":
    main()
