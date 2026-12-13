"""Pisten und Lifte für die Karte aus dem Pistennetz der Browser-App (data/skimap/kitzski.json).

Aufruf (im Ordner ios-app):  python3 tools/pisten.py ../data/skimap/kitzski.json
Ergebnis: src/data/pisten.json  { pisten: [[diff, [[lat, lng], ...]], ...], lifte: [[name, [[lat, lng], ...]], ...] }
diff: 0 leicht (blau), 1 mittel (rot), 2 schwer (schwarz), 3 Skiroute (orange)
"""
import json
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else '../data/skimap/kitzski.json'
DIFF = {'easy': 0, 'intermediate': 1, 'advanced': 2, 'expert': 2, 'freeride': 3}

d = json.load(open(SRC, encoding='utf-8'))
pisten, lifte = [], []
for e in d['edges']:
    pts = [[round(a, 5), round(b, 5)] for a, b in e['coords']]
    if e['kind'] == 'piste':
        pisten.append([DIFF.get(d['pistes'][e['ref']].get('diff'), 0), pts])
    elif e['kind'] == 'lift':
        lifte.append([d['lifts'][e['ref']]['name'], pts])
json.dump({'pisten': pisten, 'lifte': lifte}, open('src/data/pisten.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(pisten), 'Pistenstücke,', len(lifte), 'Lifte')
