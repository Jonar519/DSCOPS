# Despliegue en Vercel

DSCOPS se despliega como **un solo proyecto de Vercel con dos servicios** ([Vercel Services][services]):
el front (Next.js) y la API (FastAPI). Comparten dominio, variables de entorno y despliegue.

| Servicio | Carpeta | Qué es | Ruta pública |
|---|---|---|---|
| `web` | `web/` | Next.js: inicio, playground y documentación | `/` |
| `api` | `./` (raíz) | FastAPI como función Python (`api/index.py`) | `/api/*`, `/docs`, `/openapi.json` |

```text
Navegador ──► tu-dominio.vercel.app ──┬─ /api/*, /docs, /openapi.json ─► servicio api (FastAPI)
                                      └─ todo lo demás ─────────────────► servicio web (Next.js)
```

Mismo origen: no hace falta CORS, ni URL de la API, ni desactivar la protección de despliegues.

## Cómo está configurado (`vercel.json`)

Reglas de Vercel Services que se respetan:

- Los servicios son **privados** hasta que un `rewrite` de nivel superior los publica; por eso hay
  cuatro `rewrites`, y el catch-all `/(.*)` → `web` va **el último**.
- En modo `services` no son válidos `functions`, `framework` ni los comandos de build a nivel
  superior: cada servicio los detecta solo.
- Un servicio recibe la **ruta original** (`/api/v1/check`, no `/v1/check`). En Vercel la API fija
  `root_path="/api"` (se activa con la variable `VERCEL`, o con `DSCOPS_API_PREFIX`), y Starlette
  acepta la ruta con y sin prefijo. No se usa la transformación `request.path` de Vercel: se probó
  en un despliegue real y no se aplicó.
- `root` es relativo a `vercel.json`. Los nombres de servicio solo llevan minúsculas, `-` y `_`.
- No hay *middleware* ni *Edge runtime* dentro de un servicio (el proyecto no usa ninguno).
- `.vercelignore` no puede ocultar `web/` ni `src/`: ambos servicios se construyen del mismo repo.
- Con `root_path`, Swagger (`/docs`) llama a `/api/...`, la URL pública correcta.

`tests/unit/test_deploy_config.py` comprueba estas reglas en cada ejecución de pytest.

## Antes de empezar

- [ ] La rama con estos cambios está fusionada en `main` (Vercel despliega `main` en producción).
- [ ] Tienes una cuenta de Vercel con acceso al repositorio de GitHub. Si es de una organización,
      instala la *Vercel GitHub App* en ella (Vercel lo pide al importar).

Se usa **Importar** (no el botón *Deploy*): el botón clona el repositorio a otra cuenta y el
despliegue dejaría de seguir a vuestro repo.

## Desplegar (3 minutos)

1. Vercel → **Add New… → Project** → importa el repositorio.
2. **Project Name**: `dscops`. **Root Directory**: `./` (el valor por defecto).
3. **Framework Preset**: **Services** (Vercel lo exige para proyectos con varios servicios).
4. No toques *Build*, *Output* ni *Install* (cada servicio usa los suyos) y no hace falta ninguna
   variable de entorno. **Deploy**.

Python 3.12 sale de `.python-version`; las dependencias de la API, de `pyproject.toml`; las del
front, de `web/package-lock.json`.

## Verificar (30 segundos)

```bash
scripts/verify-deploy.sh https://dscops.vercel.app
```

Comprueba la salud de la API, que el front responde, una compilación real, `/docs` y el modo de
almacenamiento. Termina con `Todo listo.` o con el motivo exacto del fallo. Hazlo en una *Preview
Deployment* antes de asignar un dominio.

## Plan Hobby (gratis)

Pensado para el plan gratuito. Lo que importa de sus límites ([funciones][limits], [firewall][waf]):

| Límite en Hobby | Valor | Cómo nos afecta |
|---|---|---|
| Memoria de la función | 2 GB / 1 vCPU | de sobra: compilar un archivo tarda milisegundos |
| Duración máxima | 300 s | el front corta a los 20 s y avisa; no se acerca |
| Cuerpo de petición | 4,5 MB | el límite de la API es 100 000 caracteres (~0,1 MB) |
| Tamaño de la función Python | 500 MB descomprimida | el bundle son unas decenas de MB |
| Reglas de rate limiting | **1** (dentro de 3 reglas personalizadas) | úsala, ver abajo |
| Uso | personal / no comercial | encaja con una demo o un portafolio |

- **Arranque en frío**: sin tráfico la función se duerme; la primera petición tarda unos segundos
  (el playground espera hasta 20 s antes de mostrar un error).
- **Repositorio**: en Hobby el proyecto se importa desde el usuario de GitHub conectado a Vercel.
  Si el repo es de otra persona, que sea esa cuenta la que despliegue (o haced un fork).
- **Services en Hobby**: la documentación de Vercel no indica restricción por plan, pero es una
  función en beta; si tu cuenta no ofrece el preset, usa la alternativa de dos proyectos del final.
- **Base de datos**: no hace falta. Si la quieres, conecta una gratuita desde *Storage* (Neon).

### La regla de rate limiting (la única que da Hobby)

*Project → Firewall → Configure → New Rule*:

- **If**: *Request Path* · *Starts with* · `/api/v1/`
- **Then**: *Rate Limit* · ventana fija · **300 peticiones por minuto** por IP · acción *Too Many Requests (429)*.
- Guardar y **Publish**.

Frena bucles y abusos sin molestar a un usuario normal. El playground valida y guarda mientras
escribes (cada 600–800 ms de pausa), todo bajo `/api/v1/`, por eso el tope es alto: una regla más
estricta cortaría el autoguardado. Hobby solo permite una regla, así que no se puede separar
`compile` del resto.

[limits]: https://vercel.com/docs/functions/limitations
[waf]: https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting

## Opcional · Guardar proyectos de verdad

Sin base de datos los proyectos se guardan en el navegador (ver abajo). Para que persistan en el
servidor: **Storage → Create → Postgres (Neon)** y conéctala al proyecto; Vercel inyecta
`DATABASE_URL`. Redespliega. Las migraciones se aplican solas en el primer uso y el indicador del
playground pasa a **PostgreSQL**.

## Opcional · Antes de hacerlo público

- **Rate limiting**: la aplicación no lo trae; configura la regla de la sección anterior.
- **Dominio propio**: *Settings → Domains*.

## Almacenamiento: local frente a Vercel

| Dónde | `DATABASE_URL` | Modo | Qué pasa con los datos |
|---|---|---|---|
| Local sin base | no | `memory` | el navegador conserva una copia y la restaura si la API se reinicia |
| Local con `compose.dev.yaml` | sí | `postgres` | persisten en el volumen de Docker |
| Vercel sin base | no | `memory` | el navegador conserva una copia y la restaura cuando la función pierde su memoria |
| Vercel con Postgres | sí | `postgres` | persisten |

Si la base deja de responder, la API pasa a `degraded`: guarda en memoria, encola los cambios y
los reenvía al volver (botón **Sincronizar** del playground o `POST /v1/storage/sync`).

## SonarQube / SonarCloud

El job `sonar` de `.github/workflows/ci.yml` **no contiene ninguna clave**: lee tres valores de
GitHub (*Settings → Secrets and variables → Actions*) y se omite solo si faltan, sin fallar el CI.

| Nombre | Tipo | Valor |
|---|---|---|
| `SONAR_TOKEN` | Secret | token de análisis del proyecto |
| `SONAR_HOST_URL` | Secret | `https://sonarcloud.io` o la URL de tu SonarQube |
| `SONAR_ORGANIZATION` | Variable | solo SonarCloud: clave de la organización |

El proyecto debe existir en Sonar con la clave `Jonar519_DSCOPS` (`sonar-project.properties`). Los
PR desde forks no reciben secrets, así que ahí el job se omite. No pegues el token en el
repositorio ni en issues.

## Límites conocidos

- **Sin rate limiting propio.** Cualquiera con la URL puede compilar. Configura la regla de
  *Vercel Firewall* de la sección «Plan Hobby» antes de hacerlo público. El tamaño ya está limitado
  (100 000 caracteres por archivo, 16 targets).
- **Arranque en frío**: la primera petición a la API puede tardar unos segundos; el front
  espera hasta 20 s antes de mostrar un error.
- **Vercel Services es una función en beta.** Si cambia su esquema, `tests/unit/test_deploy_config.py`
  protege la forma de `vercel.json`; para la alternativa estable, ver el final de esta guía.
- **CSP**: solo se envía `frame-ancestors 'none'`. Una CSP completa en Next exige nonces.
- **Sin cuentas**: el workspace es un id aleatorio guardado en el navegador. Cada navegador o equipo
  tiene sus propios proyectos y no ve los de otro. Borrar los datos del sitio los deja huérfanos
  (en la base, sin forma de llegar a ellos); sin base, la copia del navegador también se borra.

## Comprobación manual

Lo mismo que hace `scripts/verify-deploy.sh`, por si prefieres hacerlo a mano:

1. `https://<tu-dominio>/api/health` responde `{"status":"ok","version":"…"}`.
2. `https://<tu-dominio>/playground` muestra «API v…» y un proyecto con `app.dscops`.
3. Pulsa **Compilar**: aparecen `compose.yaml` y `k8s.yaml`.
4. `https://<tu-dominio>/docs` abre la referencia OpenAPI (confirma que `/docs` llega a la API).
5. Con `DATABASE_URL` definida, el indicador del playground dice **PostgreSQL**.

## Alternativa estable: dos proyectos

Si tu cuenta no ofrece Services o prefieres no depender de una función en beta, se puede separar
en dos proyectos. Sustituye el contenido de `vercel.json` por:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "rewrites": [{ "source": "/(.*)", "destination": "/api/index" }],
  "functions": {
    "api/index.py": { "includeFiles": "src/**" }
  }
}
```

Y restaura en `.vercelignore` la línea `web`. Después:

1. **API**: importa el repo, *Root Directory* `./`, *Framework Preset* **Other**, sin variables.
   En *Settings → Deployment Protection* desactiva *Vercel Authentication* o el front recibirá 401.
2. **Web**: importa el mismo repo, *Root Directory* `web`, y define **`DSCOPS_API_URL`** = URL de la
   API sin `/` final. Se lee al compilar: si la cambias, redespliega.
3. `scripts/verify-deploy.sh https://<web>.vercel.app https://<api>.vercel.app`.

[services]: https://vercel.com/docs/services
