"""Genera public/og.jpg (1200x630), la imagen que se ve al compartir el enlace.
Dibuja las franjas de cota reales de public/data/zonas.geojson. Requiere Pillow."""
import json, math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parent.parent
W, H, S = 1200, 630, 2  # se dibuja al doble y se reduce, para suavizar bordes
COLORES = {1: "#d15e6d", 2: "#f4ad8e", 3: "#fbe39a", 4: "#c0e298", 5: "#5bb47e"}  # las mismas de src/sim.ts

def fuente(nombre, t):
    return ImageFont.truetype(f"C:/Windows/Fonts/{nombre}", t * S)

img = Image.new("RGB", (W * S, H * S), "#123238")
d = ImageDraw.Draw(img)

zonas = json.loads((RAIZ / "public/data/zonas.geojson").read_text(encoding="utf8"))["features"]
pts = [p for f in zonas for poli in f["geometry"]["coordinates"] for p in poli[0]]
lon0, lon1 = min(p[0] for p in pts), max(p[0] for p in pts)
lat0, lat1 = min(p[1] for p in pts), max(p[1] for p in pts)
k = math.cos(math.radians((lat0 + lat1) / 2))
escala = min(600 / ((lon1 - lon0) * k), 590 / (lat1 - lat0))
ox = 1180 - (lon1 - lon0) * k * escala
oy = (H - (lat1 - lat0) * escala) / 2
xy = lambda p: ((ox + (p[0] - lon0) * k * escala) * S, (oy + (lat1 - p[1]) * escala) * S)

for f in sorted(zonas, key=lambda f: f["properties"]["clase"]):
    color = COLORES[f["properties"]["clase"]]
    for poli in f["geometry"]["coordinates"]:
        capa = Image.new("L", img.size, 0)
        m = ImageDraw.Draw(capa)
        m.polygon([xy(p) for p in poli[0]], fill=255)
        for hueco in poli[1:]:
            m.polygon([xy(p) for p in hueco], fill=0)
        img.paste(color, (0, 0), capa)

# velo para que el texto se lea, y olas del río al pie
velo = Image.new("L", (W, 1))
velo.putdata([255 if x < 520 else max(0, int(255 * (1 - (x - 520) / 260))) for x in range(W)])
img.paste("#123238", (0, 0), velo.resize(img.size))
d = ImageDraw.Draw(img, "RGBA")
for i, (base, color) in enumerate([(540, (43, 120, 184, 120)), (565, (31, 100, 160, 200)), (592, (23, 78, 130, 255))]):
    ola = [(x * S, (base + 14 * math.sin(x / 70 + i * 2)) * S) for x in range(0, W + 1, 4)]
    d.polygon(ola + [(W * S, H * S), (0, H * S)], fill=color)

t = lambda x, y, s, f, c: d.text((x * S, y * S), s, font=f, fill=c)
t(64, 66, "Formosa Capital · Clorinda", fuente("seguisb.ttf", 28), "#9fd8cc")
t(60, 112, "AlertaFormosa", fuente("segoeuib.ttf", 86), "#ffffff")
t(64, 240, "¿Cómo está el río\ny tu barrio?", fuente("segoeuib.ttf", 46), "#ffffff")
t(64, 384, "Altura del río · Cotas del terreno\nSimulador · Emergencias", fuente("segoeui.ttf", 30), "#c9e2df")
d.rounded_rectangle([64 * S, 478 * S, 522 * S, 534 * S], radius=28 * S, fill="#ffffff")
t(90, 486, "alertaformosa.github.io", fuente("segoeuib.ttf", 30), "#173e45")
t(64, 596, "Herramienta ciudadana, no oficial · Cotas: GEOFOR", fuente("segoeui.ttf", 18), "#d5e6f3")

img.resize((W, H), Image.LANCZOS).save(RAIZ / "public/og.jpg", quality=88, optimize=True)
