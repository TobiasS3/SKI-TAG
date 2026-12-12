"""Baut die Strecken für den Demo-Modus (Test-Codes wie SKUL38) aus dem Pistennetz der Browser-App.

Aufruf (im Ordner ios-app):  python3 tools/demo-strecken.py ../data/skimap/kitzski.json

Für jeden Demo-Lehrer (und die Gast-Familie) fährt ein Zufallsweg durchs Netz: Pisten bergab, Lifte bergauf.
Daraus wird eine Liste mit einem Punkt je Sekunde App-Zeit (die Demo läuft etwa achtmal schneller als echt).
Ergebnis: src/data/demo/strecken.json  { name: [[lat, lng, alt, art], ...] }, art 0 = Piste, 1 = Lift.
"""

import json
import math
import random
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else '../data/skimap/kitzski.json'
OUT = 'src/data/demo/strecken.json'

# Start und Fahrweise je Strecke (wie in data/fake/school.json bzw. groups.json)
STARTS = {
    'BLAU': ([47.42681, 12.37252], 'easy', 11),
    'ROT': ([47.41864, 12.35932], 'noblack', 12),
    'GRUEN': ([47.3951, 12.33167], 'all', 13),
    'PRIVAT': ([47.3656, 12.38056], 'all', 14),
    'MAX': ([47.42681, 12.37252], 'noblack', 15),
    'FAM': ([47.4262, 12.3712], 'noblack', 16),
}
TICKS = 1500           # Punkte je Strecke (= Sekunden App-Zeit)
PISTE_M = 26.0         # Meter je Tick auf der Piste (etwa 3,3 m/s echt bei achtfacher Zeit)
LIFT_M = 30.0          # Meter je Tick im Lift


def dist(a, b):
    dy = (a[0] - b[0]) * 111320
    dx = (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0]))
    return math.hypot(dx, dy)


def main():
    d = json.load(open(SRC, encoding='utf-8'))
    nodes, ele, pistes = d['nodes'], d['ele'], d['pistes']
    out = {}
    for name, (start, mode, seed) in STARTS.items():
        rnd = random.Random(seed)

        def ok(e):
            if e['kind'] == 'lift':
                return True
            if e['kind'] != 'piste':
                return False
            diff = pistes[e['ref']].get('diff') if e['ref'] is not None and e['ref'] < len(pistes) else None
            if mode == 'easy':
                return diff in ('easy', None)
            if mode == 'noblack':
                return diff != 'advanced'
            return True

        out_edges = {}
        for e in d['edges']:
            if ok(e):
                out_edges.setdefault(e['a'], []).append(e)
        here = min((i for i in out_edges), key=lambda i: dist(nodes[i], start))
        pts = []  # [lat, lng, alt, art]
        last_lift = None
        guard = 0
        while len(pts) < TICKS * 1.2 and guard < 5000:
            guard += 1
            choices = out_edges.get(here) or []
            if not choices:
                # Sackgasse: zurück zum nächsten Knoten mit Ausgang (kurzer Sprung, fällt in der Demo kaum auf)
                nxt = min(out_edges, key=lambda i: dist(nodes[i], nodes[here]) + (0 if i != here else 1e9))
                a, b = nodes[here], nodes[nxt]
                n = max(1, int(dist(a, b) / PISTE_M))
                for k in range(1, n + 1):
                    f = k / n
                    pts.append([round(a[0] + (b[0] - a[0]) * f, 5), round(a[1] + (b[1] - a[1]) * f, 5),
                                round(ele[here] + (ele[nxt] - ele[here]) * f), 0])
                here = nxt
                continue
            # Nicht gleich wieder denselben Lift nehmen, Pisten bevorzugen
            weights = [(0.4 if (e['kind'] == 'lift' and e is last_lift) else (1.0 if e['kind'] == 'piste' else 0.7)) for e in choices]
            e = rnd.choices(choices, weights)[0]
            if e['kind'] == 'lift':
                last_lift = e
            coords = e['coords']
            a_alt, b_alt = ele[e['a']], ele[e['b']]
            total = sum(dist(coords[i], coords[i + 1]) for i in range(len(coords) - 1)) or 1
            step = LIFT_M if e['kind'] == 'lift' else PISTE_M
            walked = 0.0
            for i in range(len(coords) - 1):
                p, q = coords[i], coords[i + 1]
                seg = dist(p, q)
                n = max(1, int(seg / step))
                for k in range(n):
                    f = k / n
                    lat = p[0] + (q[0] - p[0]) * f
                    lng = p[1] + (q[1] - p[1]) * f
                    w = (walked + seg * f) / total
                    pts.append([round(lat, 5), round(lng, 5), round(a_alt + (b_alt - a_alt) * w), 1 if e['kind'] == 'lift' else 0])
                walked += seg
            here = e['b']
        out[name] = pts[:TICKS]
        print(name, len(out[name]), 'Punkte')
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, separators=(',', ':'))


if __name__ == '__main__':
    main()
