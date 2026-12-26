#!/usr/bin/env python3
"""Relieve (IGN) y alturas (Catastro). Solo librería estándar.
  python scripts/geo/enrich.py                     descarga y procesa
  python scripts/geo/enrich.py --mdt f.asc --catastro f.zip   con ficheros bajados a mano
"""
import argparse, glob, hashlib, io, json, math, re, urllib.request, zipfile
import xml.etree.ElementTree as ET

CITY = 'public/city'
MDT = ('https://servicios.idee.es/wcs-inspire/mdt?service=WCS&version=1.0.0&request=GetCoverage'
       '&coverage=Elevacion4258_25&crs=EPSG:4258&format=application/asc&interpolationMethod=bilinear'
       '&bbox={w},{s},{e},{n}&width=720&height=630')
FEED = 'https://www.catastro.hacienda.gob.es/INSPIRE/buildings/50/ES.SDGC.bu.atom_50.xml'

def get(url):
    print('descargando', url)
    req = urllib.request.Request(url.replace(' ', '%20'), headers={'User-Agent': 'zaragoza-drivesim'})
    return urllib.request.urlopen(req, timeout=600).read()

def utm30(x, y):  # ETRS89 / UTM 30N -> lat, lon
    a, f, k = 6378137.0, 1 / 298.257222101, 0.9996
    e2 = f * (2 - f); ep = e2 / (1 - e2); e1 = (1 - math.sqrt(1 - e2)) / (1 + math.sqrt(1 - e2))
    mu = y / k / (a * (1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256))
    p = mu + (3*e1/2 - 27*e1**3/32)*math.sin(2*mu) + (21*e1**2/16 - 55*e1**4/32)*math.sin(4*mu) + 151*e1**3/96*math.sin(6*mu)
    c, t = ep * math.cos(p)**2, math.tan(p)**2
    n = a / math.sqrt(1 - e2 * math.sin(p)**2); r = a * (1 - e2) / (1 - e2 * math.sin(p)**2)**1.5
    d = (x - 500000) / (n * k)
    lat = p - n * math.tan(p) / r * (d*d/2 - (5 + 3*t + 10*c - 4*c*c - 9*ep)*d**4/24 + (61 + 90*t + 298*c + 45*t*t - 252*ep - 3*c*c)*d**6/720)
    lon = (d - (1 + 2*t + c)*d**3/6 + (5 - 2*c + 28*t - 3*c*c + 8*ep + 24*t*t)*d**5/120) / math.cos(p)
    return math.degrees(lat), -3 + math.degrees(lon)

ap = argparse.ArgumentParser(); ap.add_argument('--mdt'); ap.add_argument('--catastro'); args = ap.parse_args()
man = json.load(open(f'{CITY}/manifest.json', encoding='utf-8'))
s, w, n, e = man['bbox']; lat0, lon0 = man['origin']['lat'], man['origin']['lon']
ky, kx = 111132, 111320 * math.cos(math.radians(lat0))
xy = lambda lat, lon: ((lon - lon0) * kx, (lat - lat0) * ky)

# 1. Relieve: rejilla ASCII -> terrain.json
text = open(args.mdt).read() if args.mdt else get(MDT.format(s=s, w=w, n=n, e=e)).decode('latin-1')
tok = text.split(); head = {}; i = 0
while tok[i][0].isalpha(): head[tok[i].lower()] = float(tok[i + 1]); i += 2
nx, ny = int(head['ncols']), int(head['nrows'])
dx = head.get('cellsize', head.get('dx')); dy = head.get('cellsize', head.get('dy'))
vals = [float(v) for v in tok[i:]]
good = [v for v in vals if v != head.get('nodata_value', -9999)]
z0 = min(good)
x0, y0 = xy(head.get('yllcorner', 0) + dy / 2, head.get('xllcorner', 0) + dx / 2)
z = [round((v - z0) * 10) if v != head.get('nodata_value', -9999) else 0 for r in range(ny - 1, -1, -1) for v in vals[r * nx:(r + 1) * nx]]
json.dump({'x0': x0, 'y0': y0, 'dx': dx * kx, 'dy': dy * ky, 'nx': nx, 'ny': ny, 'z': z, 'source': 'MDT © Instituto Geográfico Nacional, CC BY 4.0'}, open(f'{CITY}/terrain.json', 'w'), separators=(',', ':'))
print(f'relieve {nx}x{ny}, cota mínima {z0:.0f} m')

# 2. Alturas: plantas de BuildingPart del Catastro
if args.catastro:
    raw = open(args.catastro, 'rb').read()
else:
    url = re.search(r'href="([^"]*50900[^"]*\.zip)"', get(FEED).decode('latin-1')).group(1)
    raw = get(url)
zf = zipfile.ZipFile(io.BytesIO(raw))
grid = {}
with zf.open(next(f for f in zf.namelist() if 'buildingpart' in f.lower())) as fh:
    for _, el in ET.iterparse(fh):
        if not el.tag.endswith('}BuildingPart'): continue
        fl = next((c.text for c in el.iter() if c.tag.endswith('}numberOfFloorsAboveGround')), None)
        pos = next((c.text for c in el.iter() if c.tag.endswith('}posList')), None)
        if fl and pos and int(fl) > 0:
            v = list(map(float, pos.split()))[:-2]
            px, py = xy(*utm30(sum(v[0::2]) / len(v[0::2]), sum(v[1::2]) / len(v[1::2])))
            grid.setdefault((int(px // 100), int(py // 100)), []).append((px, py, int(fl)))
        el.clear()

def inside(px, py, ring):
    c = False
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        if (ay > py) != (by > py) and px < ax + (py - ay) * (bx - ax) / (by - ay): c = not c
    return c

done = 0
for path in glob.glob(f'{CITY}/*_*.json'):
    d = json.load(open(path, encoding='utf-8'))
    for b in d['buildings']:
        ring = [(p[0] / 10, p[1] / 10) for p in b['pts']]
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        floors = [f for i in range(int(min(xs)//100), int(max(xs)//100) + 1) for j in range(int(min(ys)//100), int(max(ys)//100) + 1)
                  for px, py, f in grid.get((i, j), []) if inside(px, py, ring)]
        if floors: b['h'] = max(floors) * 3; b.pop('estimated', None); b['src'] = 'catastro'; done += 1
    json.dump(d, open(path, 'w', encoding='utf-8'), separators=(',', ':'))
print(f'alturas del Catastro aplicadas a {done} edificios')

# Catastro modifica los JSON. Mantener el manifiesto sincronizado es obligatorio:
# la aplicación y el validador usan bytes/SHA-256 para saber qué sector se ha publicado.
totals = {'buildings': 0, 'roads': 0, 'points': 0, 'areas': 0}
for entry in man['sectors']:
    path = f"{CITY}/{entry['key']}.json"
    with open(path, 'rb') as fh:
        raw = fh.read()
    data = json.loads(raw)
    for layer in totals:
        totals[layer] += len(data.get(layer, []))
    entry['bytes'] = len(raw)
    entry['sha256'] = hashlib.sha256(raw).hexdigest()
man['totals'] = totals
with open(f'{CITY}/manifest.json', 'w', encoding='utf-8') as fh:
    json.dump(man, fh, separators=(',', ':'))
    fh.write('\n')
print('manifiesto sincronizado:', totals)
