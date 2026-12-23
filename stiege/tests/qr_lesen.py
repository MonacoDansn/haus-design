# Gegenprobe für stiege/qr.js mit einem fremden Leser: erzeugt Codes, zeichnet sie als Bild und liest sie mit OpenCV zurück.
# Aufruf im Repo: python stiege/tests/qr_lesen.py        (braucht node, numpy und opencv)
# Die Tests in qr.test.js prüfen den Aufbau, dieses Skript prüft, ob ein Lesegerät den Inhalt wirklich versteht.
import json
import os
import subprocess
import sys

import cv2
import numpy as np

HIER = os.path.dirname(os.path.abspath(__file__))
QR = os.path.join(HIER, '..', 'qr.js').replace('\\', '/')

# Größte Textlänge je Version bei Fehlerstufe L im Bytemodus: so wird jede Version 1 bis 15 einmal voll ausgenutzt
VOLL = [17, 32, 53, 78, 106, 134, 154, 192, 230, 271, 321, 367, 425, 458, 520]
ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-'
texte = ['HALLO', 'Größe ändern: 3 × 250 mm',
         'https://monacodansn.github.io/haus-design/stiege/#verbinden=github_pat_' + (ALPHABET * 2)[:82]]
texte += [''.join(ALPHABET[(i * 7 + n) % len(ALPHABET)] for i in range(n)) for n in VOLL]

code = "const Q=require(process.argv[1]);const t=JSON.parse(require('fs').readFileSync(0,'utf8'));" \
       "process.stdout.write(JSON.stringify(t.map(x=>Q.matrix(x))));"
aus = subprocess.run(['node', '-e', code, QR], input=json.dumps(texte).encode('utf-8'), capture_output=True, check=True)
codes = json.loads(aus.stdout.decode('utf-8'))

leser = cv2.QRCodeDetector()
fehler = 0
def bild(c, punkt, rand):
    n = c['groesse']
    b = np.full(((n + 2 * rand) * punkt, (n + 2 * rand) * punkt), 255, dtype=np.uint8)
    for y, zeile in enumerate(c['punkte']):
        for x, dunkel in enumerate(zeile):
            if dunkel:
                b[(y + rand) * punkt:(y + rand + 1) * punkt, (x + rand) * punkt:(x + rand + 1) * punkt] = 0
    return b


# OpenCV findet manche Bilder in einer bestimmten Größe nicht. Deshalb mehrere Größen: Ein Code gilt als richtig,
# wenn er in einer davon gelesen wird. Ein gelesener, aber anderer Inhalt ist immer ein Fehler.
GROESSEN = [(8, 4), (6, 8), (4, 8), (10, 8), (5, 4)]
for text, c in zip(texte, codes):
    urteil, gelesen = 'nicht gefunden', ''
    for punkt, rand in GROESSEN:
        gelesen, _, _ = leser.detectAndDecode(bild(c, punkt, rand))
        if gelesen:
            urteil = 'ok' if gelesen == text else 'FALSCH GELESEN'
            break
    fehler += 0 if urteil == 'ok' else 1
    print('%-14s Version %2d  Maske %d  %3d Bytes  %s' % (urteil, c['version'], c['maske'], len(text.encode('utf-8')),
                                                       text[:40] + ('…' if len(text) > 40 else '')))
    if urteil == 'FALSCH GELESEN':
        print('        gelesen:', repr(gelesen[:60]))
print('%d von %d Codes richtig gelesen' % (len(texte) - fehler, len(texte)))
sys.exit(1 if fehler else 0)
