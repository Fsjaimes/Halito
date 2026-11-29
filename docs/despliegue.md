# Despliegue de Hálito

Hay dos formas de publicarlo:

| | Demo en Cloudflare Pages (gratis) | Servidor propio |
|---|---|---|
| Costo | 0 | Un servidor virtual (unos 5 USD al mes) |
| Qué se publica | La web con una foto de los datos en archivos JSON | La base, la API y la web siempre encendidas |
| Datos al día | Hasta la fecha de la foto; se refresca cuando quieras | Cuando corre la tarea de ingesta |
| Mantenimiento | Ninguno | Actualizar el servidor y sus copias de seguridad |

Para mostrar el proyecto en un portafolio, **la demo en Cloudflare Pages es la opción
recomendada**: el visitante usa la misma interfaz, sin servidor y sin costo.

---

## Demo gratuita en Cloudflare Pages

```
Tu equipo                          GitHub                     Cloudflare Pages
make demo-data ──► .tar.gz ──► release «demo» ──► descarga ──► compila web/ ──► sitio
(exporta la base a JSON)                             los datos   en modo estático
```

- `make demo-data` exporta la base de desarrollo a JSON (`halito export`) y lo comprime en
  `data/halito-demo-data.tar.gz` (unos 4 MB).
- Ese archivo vive en una release de GitHub, no en el código.
- Cloudflare compila `web/` con `npm run build:demo`, que descarga el archivo, lo descomprime en
  `public/data` y compila la web para que lea esos archivos en lugar de la API.
- La página indica hasta qué día llegan los datos.

Cloudflare Pages gratis: tráfico ilimitado, 500 compilaciones al mes y hasta 20.000 archivos por
sitio (Hálito usa unos 430).

### Ponerlo en marcha (una sola vez)

1. **Empaquetar los datos**, en tu equipo y con la base de desarrollo encendida (`make up`):

   ```bash
   make demo-data
   ```

2. **Subirlos a una release llamada `demo`.** En GitHub: *Releases* → *Draft a new release* →
   en *Choose a tag* escribe `demo` y crea la etiqueta → título «Datos de la demo» → arrastra
   `data/halito-demo-data.tar.gz` → desmarca *Set as the latest release* → *Publish release*.

3. **Crear el proyecto en Cloudflare.** Con una cuenta gratuita en
   [dash.cloudflare.com](https://dash.cloudflare.com): *Workers & Pages* → *Create*. Cloudflare
   ofrece primero un *Worker*: no es lo que se busca. Baja hasta «Need to use the legacy Pages
   workflow? **Continue to Pages**» → *Import an existing Git repository* → autoriza GitHub y
   elige el repositorio `Halito`. El formulario correcto pide «Build output directory» y no tiene
   «Deploy command».

4. **Configurar la compilación** con estos valores:

   | Campo | Valor |
   |---|---|
   | Production branch | `main` |
   | Framework preset | `None` |
   | Build command | `npm run build:demo` |
   | Build output directory | `dist` |
   | Root directory (advanced) | `web` |

   La versión de Node la toma de `web/.node-version`.

5. **Save and Deploy.** En unos minutos el sitio queda en `https://<nombre-del-proyecto>.pages.dev`
   (la demo actual está en https://halito-60e.pages.dev). Pon ese enlace en el README y en tu
   portafolio.

Cada push a `main` vuelve a publicar la demo.

### Actualizar los datos de la demo

Cuando quieras mostrar datos más recientes:

```bash
make up && make ingest      # trae lo nuevo de los portales
make heat                   # opcional: imágenes Landsat nuevas
make demo-data              # vuelve a empaquetar
```

Reemplaza el archivo en la release `demo` (edita la release, borra el anterior y sube el nuevo)
y en Cloudflare, *Deployments* → *Retry deployment* sobre el último despliegue.

### Si algo falla

- **«No se pudieron descargar los datos de la demo (404)»**: falta la release `demo`, se llama
  distinto o el archivo no se llama `halito-demo-data.tar.gz`.
- **La página carga pero sin datos**: revisa que el *Root directory* sea `web` y el *Build output
  directory* sea `dist`.
- **Usar otro origen para los datos**: la variable de entorno `DEMO_DATA_URL` del proyecto en
  Cloudflare reemplaza la dirección de la release.

### Probarlo en tu equipo

```bash
make demo-data
cd web && DEMO_DATA_URL=../data/halito-demo-data.tar.gz npm run build:demo
```

`web/dist` queda igual a lo que publica Cloudflare.

---

## Opción con servidor propio

Todo corre con Docker Compose en un solo servidor: la base de datos, la API, la interfaz servida
por Caddy (que obtiene el certificado HTTPS solo) y dos tareas de ingesta que se lanzan a mano o
desde `cron`.

```
Internet ──► Caddy (web) ──► /        archivos de la interfaz
                         └─► /api/*   API (FastAPI) ──► PostgreSQL + TimescaleDB + PostGIS
```

### Qué servidor hace falta

- Linux con Docker y el plugin de Compose.
- 2 GB de RAM y unos 10 GB de disco bastan para los datos actuales.
- Puertos 80 y 443 abiertos.
- Un dominio o subdominio apuntando a la IP del servidor (registro `A`). Sin dominio funciona por
  HTTP en la IP, pero sin certificado.

### 1. Configurar

En el servidor, con una copia del repositorio:

```bash
cp .env.example .env
```

Y en `.env`:

```bash
HALITO_DB_PASSWORD=una-contraseña-larga-y-aleatoria
SITE_ADDRESS=halito.tudominio.com
HALITO_SOCRATA_APP_TOKEN=tu-token-de-datos.gov.co
```

Con `SITE_ADDRESS=:80` sirve por HTTP en cualquier dirección (útil para probar).

### 2. Levantar

```bash
docker compose -f docker-compose.prod.yml up -d --build --wait
```

La API aplica las migraciones al arrancar. Comprobación:

```bash
curl https://halito.tudominio.com/api/health
```

### 3. Cargar los datos

Hay dos caminos.

**a) Copiar los datos de tu equipo** (minutos). En tu equipo, con la base de desarrollo
encendida:

```bash
scripts/copy-data.sh dump
```

Sube `data/halito.dump` (unos 20 MB) al servidor, a la misma ruta, y allí:

```bash
scripts/copy-data.sh restore
```

La restauración reemplaza lo que haya en la base de producción.

**b) Descargarlo todo desde cero en el servidor** (horas, según el portal):

```bash
docker compose -f docker-compose.prod.yml run --rm ingest
docker compose -f docker-compose.prod.yml run --rm heat
```

### 4. Mantenerlo al día

El clima del IDEAM se publica con uno o dos días de retraso y Landsat pasa cada 8 días. Una
entrada de `crontab -e` en el servidor basta:

```cron
# Estaciones y episodios, cada día a las 5:30 a. m.
30 5 * * * cd /ruta/a/halito && docker compose -f docker-compose.prod.yml run --rm ingest >> ingest.log 2>&1
# Calor del suelo, los lunes
0 6 * * 1 cd /ruta/a/halito && docker compose -f docker-compose.prod.yml run --rm heat >> heat.log 2>&1
```

Las dos tareas son incrementales: solo piden lo nuevo y se pueden repetir sin duplicar datos. Si
el portal falla para una estación, la siguiente corrida la reintenta.

### 5. Copias de seguridad

```bash
docker compose -f docker-compose.prod.yml exec -T db \
  pg_dump -U halito -d halito --format=custom > halito-$(date +%F).dump
```

Se restaura igual que en el paso 3a.

### Actualizar a una versión nueva

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build --wait
```

### Probar este despliegue en tu equipo

El mismo despliegue corre en local con un proyecto aparte, sin tocar la base de desarrollo:

```bash
COMPOSE_PROJECT_NAME=halito-prod docker compose -f docker-compose.prod.yml up -d --build --wait
```

Con `HTTP_PORT=8080` y `HTTPS_PORT=8443` en el `.env` si los puertos 80 y 443 están ocupados.
