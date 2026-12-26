# Formosa Alerta

Altura del río Paraguay, cotas del terreno y servicios de emergencia de Formosa Capital y Clorinda.
**No reemplaza a los organismos oficiales de emergencia.**

Sitio: https://alertaformosa.github.io/

## Uso local
    npm install
    npm run fetch:pna   # último registro de Prefectura
    npm run dev
    npm test
    npm run build

## Regenerar las capas desde el mapa
    pip install numpy opencv-python-headless pillow
    python scripts/build_data.py
Las marcas de coordenadas y los recuadros están fijados en el script para `mapa_alturas.jpeg` (24/12/2026).
Si GEOFOR publica otro mapa con distinto encuadre, hay que ajustarlos.

## Publicación
`.github/workflows/deploy.yml` prueba, actualiza PNA, compila y publica en GitHub Pages (rama `main`,
ejecución manual y cada 30 min). En el repositorio: Settings → Pages → Source: **GitHub Actions**.
`base: './'` permite usar `usuario.github.io/repo/` o un dominio propio sin cambios.
No requiere claves ni variables de entorno.

## Limitaciones
- Las franjas se vectorizaron desde una imagen JPEG: los bordes tienen un error de decenas de metros
  y no reemplazan el modelo de elevación original. Conviene pedir a GEOFOR el archivo GIS.
- El simulador compara cotas. No modela defensas, conectividad, drenaje, profundidad, velocidad ni tiempos.
- Los porcentajes por barrio son un radio de 300 m alrededor del punto de OpenStreetMap.
- Sin cotas para Clorinda.
- El agua del 24/12 es la del mapa de GEOFOR (Sentinel-1) y está recortada donde había rótulos y recuadros.
- Servicios de OpenStreetMap sin verificar. Centros de evacuados de Clorinda según prensa, sin verificar.
- Las tareas programadas de GitHub pueden demorarse; la app muestra la fecha de cada dato.
- GitHub Actions no logra conectarse con Prefectura. Sin actualización manual, el río se toma del INA (un dato por día).

## Pendiente
Reportes ciudadanos, panel de administración, alertas push/correo (requieren Supabase);
ingreso y propagación de agua y comparación hidráulica (requieren MDE, traza y cota de defensas,
cauces y un modelo 2D como HEC-RAS o LISFLOOD-FP, con validación profesional); calles cortadas.

## Actualización de Prefectura
GitHub no llega al sitio de Prefectura, así que la tarea de Windows `FormosaAlerta-Prefectura` (cada 30 min)
sube `public/data/prefectura.json` desde una PC. Usa una copia propia en
`%LOCALAPPDATA%\alertaformosa-actualizador` (ahí está `actualizar.log`). Solo funciona con la PC encendida,
la sesión iniciada e internet.

- Pausar: `Disable-ScheduledTask FormosaAlerta-Prefectura`
- Eliminar: `Unregister-ScheduledTask FormosaAlerta-Prefectura`

Como la tarea hace commits, ejecutá `git pull --rebase` antes de editar el proyecto.
