"""Genera public/data/* a partir del mapa de GEOFOR y de OpenStreetMap.

Uso:  python scripts/build_data.py
Requiere: numpy, opencv-python-headless, pillow

Georreferenciación: se toman las marcas de coordenadas impresas en el marco.
  x=213 px -> 58°15'O ; x=875 px -> 58°09'O
  y=413 px -> 26°09'S ; y=1151 px -> 26°15'S
"""
import json
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)

PX_LON = (875 - 213) / 0.10   # px por grado
PX_LAT = (1151 - 413) / 0.10
FRAME = (96, 38, 982, 1310)   # x0, y0, x1, y1 del área cartografiada
# Recuadros de título, logo, leyenda, ubicación y escala (no son terreno)
BOXES = [(540, 40, 982, 132), (98, 380, 276, 440), (96, 1016, 589, 1310),
         (599, 1052, 817, 1310), (826, 1234, 982, 1310), (830, 520, 982, 562)]
CLASSES = {1: (209, 94, 109), 2: (246, 177, 146), 3: (251, 230, 160),
           4: (192, 226, 152), 5: (91, 180, 126)}
WATER = (105, 150, 205)
S = 4  # sobremuestreo para contornos suaves


def lonlat(x, y):
    return [round(-58.25 + (x - 213) / PX_LON, 6), round(-26.15 - (y - 413) / PX_LAT, 6)]


def topx(lon, lat):
    return (213 + (lon + 58.25) * PX_LON, 413 - (lat + 26.15) * PX_LAT)


img = np.array(Image.open(ROOT / "mapa_alturas.jpeg").convert("RGB"))
H, W = img.shape[:2]
valid = np.zeros((H, W), bool)
valid[FRAME[1]:FRAME[3], FRAME[0]:FRAME[2]] = True
for x0, y0, x1, y1 in BOXES:
    valid[y0:y1, x0:x1] = False

smooth = cv2.medianBlur(img, 3).astype(float)
refs = np.array(list(CLASSES.values()) + [WATER], float)
dist = np.stack([np.linalg.norm(smooth - r, axis=2) for r in refs])
best = dist.argmin(0)
# Umbral más estricto para amarillo: el fondo del mapa base es parecido
limit = np.array([42, 36, 30, 30, 42, 48])[best]
label = np.where((dist.min(0) < limit) & valid, best + 1, 0).astype(np.uint8)  # 6 = agua
water = (label == 6).astype(np.uint8)


def keep_big(mask, min_px):
    n, comp, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    big = [i for i in range(1, n) if stats[i, cv2.CC_STAT_AREA] >= min_px]
    return np.isin(comp, big).astype(np.uint8)


ker = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))
zone = ((label >= 1) & (label <= 5)).astype(np.uint8)
zone = cv2.morphologyEx(zone, cv2.MORPH_OPEN, ker(3))   # quita rutas y ruido
# Une manzanas separadas por líneas de barrio antes de descartar manchas chicas
zone = zone & keep_big(cv2.morphologyEx(zone, cv2.MORPH_CLOSE, ker(11)), 1500)
# Rellena textos y líneas negras dentro de la mancha con la clase más cercana
foot = cv2.morphologyEx(zone, cv2.MORPH_CLOSE, ker(11))
foot = foot & valid.astype(np.uint8) & (1 - cv2.morphologyEx(water, cv2.MORPH_OPEN, ker(5)))
# Rellena huecos chicos (cajas de rótulos) rodeados por la mancha urbana
_, holes, st, _ = cv2.connectedComponentsWithStats((1 - foot).astype(np.uint8), 4)
small = np.isin(holes, np.where(st[:, cv2.CC_STAT_AREA] < 2500)[0][1:])
foot = np.where(small & valid & (water == 0), 1, foot).astype(np.uint8)
seeds = zone > 0
_, idx = cv2.distanceTransformWithLabels((~seeds).astype(np.uint8), cv2.DIST_L2, 5,
                                         labelType=cv2.DIST_LABEL_PIXEL)
lut = np.zeros(idx.max() + 1, np.uint8)
lut[idx[seeds]] = label[seeds]
classes = np.where(foot > 0, lut[idx], 0).astype(np.uint8)
classes = np.where(foot > 0, cv2.medianBlur(classes, 5), 0)


def polygons(mask, min_px):
    big = cv2.resize(mask, None, fx=S, fy=S, interpolation=cv2.INTER_LINEAR)
    cs, hier = cv2.findContours((big > 0).astype(np.uint8), cv2.RETR_CCOMP,
                                cv2.CHAIN_APPROX_SIMPLE)
    polys = []
    if hier is None:
        return polys

    def ring(c):
        a = cv2.approxPolyDP(c, 2.2, True)[:, 0, :]
        if len(a) < 3:
            return None
        pts = [lonlat(x / S, y / S) for x, y in a]
        return pts + [pts[0]]

    for i, c in enumerate(cs):
        if hier[0][i][3] != -1 or cv2.contourArea(c) < min_px * S * S:
            continue
        outer = ring(c)
        if not outer:
            continue
        rings, j = [outer], hier[0][i][2]
        while j != -1:
            if cv2.contourArea(cs[j]) >= 12 * S * S:
                r = ring(cs[j])
                if r:
                    rings.append(r)
            j = hier[0][j][0]
        polys.append(rings)
    return polys


def feature(geom_type, coords, **props):
    return {"type": "Feature", "properties": props,
            "geometry": {"type": geom_type, "coordinates": coords}}


def dump(name, features):
    (OUT / name).write_text(json.dumps({"type": "FeatureCollection", "features": features},
                                       ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(name, len(features))


dump("zonas.geojson", [feature("MultiPolygon", polygons((classes == c).astype(np.uint8), 8), clase=c)
                       for c in CLASSES])
# Imagen original recortada, para superponerla georreferenciada
x0, y0, x1, y1 = FRAME
Image.fromarray(img[y0:y1, x0:x1]).save(OUT / "geofor.jpg", quality=90)
(OUT / "geofor.json").write_text(json.dumps(
    {"coordinates": [lonlat(x0, y0), lonlat(x1, y0), lonlat(x1, y1), lonlat(x0, y1)]}))


# ---------- OpenStreetMap ----------
def overpass(q):
    req = urllib.request.Request("https://overpass-api.de/api/interpreter",
                                 urllib.parse.urlencode({"data": q}).encode(),
                                 {"User-Agent": "map-client/1.0"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.load(r)["elements"]


F, C = "(-26.27,-58.30,-26.08,-58.10)", "(-25.34,-57.78,-25.24,-57.68)"
parts = "".join(
    f'nwr(area.ar){f}{b};' for b in (F, C) for f in
    ('["amenity"~"^(hospital|clinic|police|fire_station)$"]["name"]',
     '["place"~"^(neighbourhood|suburb|quarter)$"]["name"]'))
banks = "".join(f'way["man_made"~"^(dyke|embankment)$"]{b};' for b in (F, C))
els = overpass(f'[out:json][timeout:120];area["ISO3166-1"="AR"]["admin_level"="2"]->.ar;'
               f'({parts});out center tags;({banks});out geom tags;')

# Barrios de Formosa publicados en Wikimapia (CC BY-SA) que no están en OpenStreetMap
for b in json.loads((ROOT / "data" / "barrios_wikimapia.json").read_text("utf-8")):
    kind = b["ref"].rsplit("/", 1)[1]
    els.append({"type": "wikimapia", "id": kind, "lat": b["lat"], "lon": b["lon"],
                "tags": {"place": "neighbourhood", "name": b["nombre"]}})
services, barrios, dykes, seen = [], [], [], set()
px_m = PX_LAT / 111000.0
yy, xx = np.mgrid[0:H, 0:W]
for e in els:
    t = e.get("tags", {})
    if t.get("man_made") in ("dyke", "embankment"):
        dykes.append(feature("LineString", [[p["lon"], p["lat"]] for p in e["geometry"]],
                             nombre=t.get("name", "Terraplén")))
        continue
    lat = e.get("lat", e.get("center", {}).get("lat"))
    lon = e.get("lon", e.get("center", {}).get("lon"))
    city = "Clorinda" if lat > -25.5 else "Formosa"
    name = t["name"]
    if (name, city) in seen:
        continue
    seen.add((name, city))
    osm = (f"https://wikimapia.org/{e['id']}" if e["type"] == "wikimapia"
           else f"https://www.openstreetmap.org/{e['type']}/{e['id']}")
    if "place" in t:
        props = dict(nombre=name, ciudad=city, osm=osm)
        x, y = topx(lon, lat)
        if city == "Formosa" and 0 <= x < W and 0 <= y < H:
            near = classes[((xx - x) ** 2 + (yy - y) ** 2) <= (300 * px_m) ** 2]
            inside = near[near > 0]
            if inside.size >= 0.4 * near.size:
                props["franjas"] = [round(100 * float((inside == c).mean())) for c in CLASSES]
        barrios.append(feature("Point", [lon, lat], **props))
    else:
        services.append(feature(
            "Point", [lon, lat], nombre=name, ciudad=city, tipo=t["amenity"], osm=osm,
            telefono=t.get("phone") or t.get("contact:phone") or "",
            direccion=" ".join(filter(None, [t.get("addr:street"), t.get("addr:housenumber")]))))

dump("servicios.geojson", services)
dump("barrios.geojson", barrios)
dump("terraplenes.geojson", dykes)
# Distancia de cada barrio al río o riacho más cercano
subprocess.run([sys.executable, str(ROOT / "scripts" / "cursos_agua.py")], check=True)
