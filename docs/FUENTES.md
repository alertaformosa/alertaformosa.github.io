# Fuentes (consultadas el 26/12/2026)

| Organismo | URL | Dato | Acceso | Frecuencia | Límites / confiabilidad |
|---|---|---|---|---|---|
| INA | https://alerta.ina.gob.ar/a5 | Alturas (series 57 Formosa, 55 Pilcomayo), niveles de alerta y evacuación, pronóstico (calibrado 312) | API JSON con CORS | Diaria | Oficial. El 26/12 el pronóstico de Formosa estaba 0,36 m por debajo de lo medido |
| Prefectura Naval | https://contenidosweb.prefecturanaval.gob.ar/alturas/ | Último registro | HTML, sin API | Cada 3 h aprox. | Oficial. **No responde desde GitHub Actions**: solo se actualiza con `npm run fetch:pna` en una PC y subiendo el archivo |
| GEOFOR | Mapa entregado por el usuario | Cotas por franjas, agua 24/12 | Imagen | Puntual | Elaboración propia sobre MDE e IGN. Obra de terceros; se muestra con atribución |
| OpenStreetMap | https://overpass-api.de | Barrios, salud, seguridad, terraplenes | API | Al ejecutar el script | Colaborativa, incompleta. Licencia ODbL |
| OpenFreeMap | https://openfreemap.org | Mapa base | Teselas | — | Servicio gratuito sin garantía |
| Open-Meteo | https://open-meteo.com | Tiempo | API | 30 min | Modelo, no oficial. Uso gratuito no comercial |
| Prensa | — | Centros y teléfono de Clorinda | Búsqueda web | Puntual | Sin verificar |

Sin integrar: SMN (alertas, solo enlace), datos de Paraguay (DMH), Copernicus EMS, cartografía municipal.
