# Fuentes (consultadas el 26/12/2026)

| Organismo | URL | Dato | Acceso | Frecuencia | Límites / confiabilidad |
|---|---|---|---|---|---|
| INA | https://alerta.ina.gob.ar/a5 | Alturas (series 57 Formosa, 55 Pilcomayo), niveles de alerta y evacuación, pronóstico (calibrado 312) | API JSON con CORS | Diaria | Oficial. El 26/12 el pronóstico de Formosa estaba 0,36 m por debajo de lo medido |
| Prefectura Naval | https://contenidosweb.prefecturanaval.gob.ar/alturas/ | Último registro | HTML, sin API | Cada 3 h aprox. | Oficial. Se lee con una función de Supabase en São Paulo; no responde desde GitHub Actions ni desde Estados Unidos |
| GEOFOR | Mapa entregado por el usuario | Cotas por franjas, agua 24/12 | Imagen | Puntual | Elaboración propia sobre MDE e IGN. Obra de terceros; se muestra con atribución |
| OpenStreetMap | https://overpass-api.de | Barrios, salud, seguridad, terraplenes | API | Al ejecutar el script | Colaborativa, incompleta. Licencia ODbL |
| OpenFreeMap | https://openfreemap.org | Mapa base | Teselas | — | Servicio gratuito sin garantía |
| Esri World Imagery | https://server.arcgisonline.com | Vista satelital | Teselas | Imágenes de archivo, no del momento | No muestra la crecida actual. Revisar condiciones de uso; con mucho tráfico conviene una clave de ArcGIS |
| Wikimapia | http://formosa.wikimapia.org | 22 barrios de Formosa que faltaban (`data/barrios_wikimapia.json`) | Lectura del mapa | Puntual | Colaborativa, sin verificar. CC BY-SA |
| Copernicus EMS (GFM) | https://geoserver.gfm.eodc.eu/geoserver/gfm/wms | Agua e inundación detectadas por Sentinel-1 | WMS público | Cada pasada del satélite (varios días) | Automático, sin validar. Falla entre casas y bajo árboles |
| Open-Meteo | https://open-meteo.com | Tiempo | API | 30 min | Modelo, no oficial. Uso gratuito no comercial |
| Prensa | — | Centros y teléfono de Clorinda | Búsqueda web | Puntual | Sin verificar |

Sin integrar: SMN (alertas, solo enlace), datos de Paraguay (DMH), Copernicus EMS, cartografía municipal.
