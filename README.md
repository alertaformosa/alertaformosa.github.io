# AlertaFormosa

Altura del río Paraguay, cotas del terreno y servicios de emergencia de Formosa Capital y Clorinda.
**No reemplaza a los organismos oficiales de emergencia.**

Sitio: https://alertaformosa.com.ar/

## Comunidad y administración
Reportes ciudadanos, centros de evacuados y avisos usan Supabase (`supabase/migrations`). Panel: `/#/admin`.
Para dar de alta un administrador: crear el usuario en Supabase (Authentication → Users) y ejecutar en el editor SQL
`insert into public.admins select id, 'superadmin' from auth.users where email = 'CORREO';`
Los reportes se publican solo tras verificarlos, sin descripción libre y con ubicación aproximada.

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
`.github/workflows/deploy.yml` prueba, compila y publica en GitHub Pages (rama `main`,
y ejecución manual). En el repositorio: Settings → Pages → Source: **GitHub Actions**.
`base: './'` permite usar `usuario.github.io/repo/` o un dominio propio sin cambios.
La web no usa claves ni variables de entorno.

## Limitaciones
- Las franjas se vectorizaron desde una imagen JPEG: los bordes tienen un error de decenas de metros
  y no reemplazan el modelo de elevación original. Conviene pedir a GEOFOR el archivo GIS.
- El simulador compara cotas. No modela defensas, conectividad, drenaje, profundidad, velocidad ni tiempos.
- Los porcentajes por barrio son un radio de 300 m alrededor del punto de OpenStreetMap.
- Sin cotas para Clorinda.
- «Mi plan de evacuación» (mochila, plan familiar, «Estoy a salvo») se guarda solo en el teléfono.
- El agua viene de Copernicus GFM (Sentinel-1): se actualiza con cada pasada y no detecta bien el agua entre casas.
- Servicios de OpenStreetMap sin verificar. Centros de evacuados de Clorinda según prensa, sin verificar.
- Si la función de Supabase falla, el río se toma del INA (un dato por día) o de la última copia.

## Pendiente
Alertas push y por correo; fotos en reportes; ingreso y propagación de agua y comparación hidráulica
(requieren MDE, traza y cota de defensas, cauces y un modelo 2D como HEC-RAS o LISFLOOD-FP, con validación profesional).

## Actualización de Prefectura
La web consulta la función `supabase/functions/alturas` (proyecto Supabase `alertaformosa`), que lee Prefectura
desde São Paulo y guarda la respuesta 15 minutos. Desde GitHub o desde Estados Unidos, PNA no responde.
`public/data/prefectura.json` es solo una copia de respaldo (`npm run fetch:pna` la renueva desde una PC).

Si el certificado de PNA está vencido, la función acepta únicamente ese certificado, identificado
por su huella (`supabase/functions/alturas/tls-fijado.ts`).

    npx supabase functions deploy alturas --project-ref kwsfdfpicqciqcrzslms --no-verify-jwt --use-api

El plan gratuito de Supabase puede pausar proyectos con poca actividad: revisar el panel antes de una crecida.
