"""Agrega a public/data/barrios.geojson la distancia al río o riacho más cercano (OpenStreetMap).

Uso:  python scripts/cursos_agua.py   (lo ejecuta también build_data.py)
"""
import json
import math
import urllib.parse
import urllib.request
from pathlib import Path

ARCHIVO = Path(__file__).resolve().parent.parent / "public" / "data" / "barrios.geojson"
CAJAS = ["(-26.30,-58.34,-26.05,-58.05)", "(-25.37,-57.82,-25.20,-57.62)"]  # Formosa, Clorinda

q = "[out:json][timeout:120];(" + "".join(
    f'way["waterway"~"^(river|stream|canal)$"]{b};'
    f'way["natural"="water"]["water"~"^(river|oxbow)$"]{b};'
    f'relation["natural"="water"]["water"~"^(river|oxbow)$"]{b};'
    f'way["natural"="water"]["name"~"^(R[ií]o|Riacho|Arroyo)"]{b};'
    for b in CAJAS) + ");out geom;"
req = urllib.request.Request("https://overpass-api.de/api/interpreter",
                             urllib.parse.urlencode({"data": q}).encode(), {"User-Agent": "map-client/1.0"})
with urllib.request.urlopen(req, timeout=180) as r:
    elementos = json.load(r)["elements"]

lineas = []  # (nombre, [(lon, lat), ...])
for e in elementos:
    nombre = e.get("tags", {}).get("name", "")
    partes = [e] if e["type"] == "way" else e.get("members", [])
    for p in partes:
        g = [(n["lon"], n["lat"]) for n in p.get("geometry") or [] if n]
        if len(g) > 1:
            lineas.append((nombre, g))
if not lineas:
    raise SystemExit("OpenStreetMap no devolvió cursos de agua")


def distancia(p, a, b):
    """Metros del punto al segmento, con proyección plana local."""
    k = 111320 * math.cos(math.radians(p[1]))
    ax, ay = (a[0] - p[0]) * k, (a[1] - p[1]) * 110570
    bx, by = (b[0] - p[0]) * k, (b[1] - p[1]) * 110570
    dx, dy = bx - ax, by - ay
    t = max(0, min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) if dx or dy else 0
    return math.hypot(ax + t * dx, ay + t * dy)


datos = json.loads(ARCHIVO.read_text("utf-8"))
for f in datos["features"]:
    p = f["geometry"]["coordinates"]
    d, nombre = min((distancia(p, g[i], g[i + 1]), n) for n, g in lineas for i in range(len(g) - 1))
    f["properties"]["distAgua"] = round(d)
    f["properties"]["curso"] = nombre
ARCHIVO.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), "utf-8")
print(len(lineas), "tramos de agua;", sum(f["properties"]["distAgua"] <= 500 for f in datos["features"]), "barrios a menos de 500 m")
