# Despliegue en Vercel

DSCOPS son **dos proyectos de Vercel** que salen del mismo repositorio. Se despliegan en orden:
primero la API, después el front (que necesita la URL de la API).

| Proyecto | Root Directory | Qué es |
|---|---|---|
| `dscops-api` | `./` (raíz) | FastAPI como función Python (`api/index.py` + `vercel.json`) |
| `dscops-web` | `web` | Next.js (inicio, playground y documentación) |

```text
Navegador ──► dscops-web (Next.js) ──rewrite /api/*──► dscops-api (FastAPI)
```

El navegador solo conoce la URL del front, por eso no hace falta CORS.

## Antes de empezar

- [ ] La rama con estos cambios está fusionada en `main` (Vercel despliega `main` en producción).
- [ ] Tienes una cuenta de Vercel con acceso al repositorio de GitHub. Si es de una organización,
      instala la *Vercel GitHub App* en ella (Vercel lo pide al importar).

Se usa **Importar** (no el botón *Deploy*): el botón clona el repositorio a otra cuenta y el
despliegue dejaría de seguir a vuestro repo.

## Paso 1 · API (3 minutos)

1. Vercel → **Add New… → Project** → importa el repositorio.
2. **Project Name**: `dscops-api`. **Framework Preset**: *Other*. **Root Directory**: `./`.
   No toques *Build*, *Output* ni *Install* (se dejan vacíos).
3. No añadas variables de entorno. **Deploy**.
4. Cuando termine: **Settings → Deployment Protection → Vercel Authentication → Disabled**.
   Si queda activa, el front recibe un 401 en vez de JSON.
5. Copia el dominio de producción (p. ej. `https://dscops-api.vercel.app`). Comprueba que
   `/health` responde `{"status":"ok","version":"…"}`.

Python 3.12 sale de `.python-version`; las dependencias, de `pyproject.toml`.

## Paso 2 · Web (3 minutos)

1. **Add New… → Project** → el mismo repositorio.
2. **Project Name**: `dscops-web`. **Root Directory**: pulsa *Edit* y elige `web`.
   *Framework Preset* se detecta solo (*Next.js*).
3. **Environment Variables** → `DSCOPS_API_URL` = la URL del paso 1, sin `/` final. **Deploy**.
   Se lee **al compilar**: si la cambias, redespliega. El build falla a propósito, con un mensaje
   claro, si falta.

## Paso 3 · Verificar (30 segundos)

```bash
scripts/verify-deploy.sh https://dscops-api.vercel.app https://dscops-web.vercel.app
```

Comprueba la salud de la API, que el front llega a la API, una compilación real, `/docs` y el
modo de almacenamiento. Termina con `Todo listo.` o con el motivo exacto del fallo.

Haz esto en una *Preview Deployment* antes de asignar un dominio.

## Opcional · Guardar proyectos de verdad

Sin base de datos los proyectos se guardan en el navegador (ver abajo). Para que persistan en el
servidor: en el proyecto `dscops-api`, **Storage → Create → Postgres (Neon)** y conéctalo; Vercel
inyecta `DATABASE_URL`. Redespliega la API. Las migraciones se aplican solas en el primer uso y el
indicador del playground pasa a **PostgreSQL**.

## Opcional · Antes de hacerlo público

- **Rate limiting**: *Vercel Firewall → Rate Limiting* sobre `/api/v1/*`. La aplicación no lo trae.
- **Dominio propio**: *Settings → Domains* en `dscops-web`.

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

- **Sin rate limiting propio.** Cualquiera con la URL puede compilar. Usa *Vercel Firewall →
  Rate Limiting* sobre `/api/v1/*` antes de hacerlo público. El tamaño ya está limitado
  (100 000 caracteres por archivo, 16 targets).
- **Arranque en frío**: la primera petición a la API puede tardar unos segundos; el front
  espera hasta 20 s antes de mostrar un error.
- **CSP**: solo se envía `frame-ancestors 'none'`. Una CSP completa en Next exige nonces.
- **Sin cuentas**: el workspace es un id aleatorio guardado en el navegador. Cada navegador o equipo
  tiene sus propios proyectos y no ve los de otro. Borrar los datos del sitio los deja huérfanos
  (en la base, sin forma de llegar a ellos); sin base, la copia del navegador también se borra.

## Comprobación manual

Lo mismo que hace `scripts/verify-deploy.sh`, por si prefieres hacerlo a mano:

1. `https://<dscops-api>/health` responde `{"status":"ok","version":"…"}`.
2. `https://<dscops-web>/playground` muestra «API v…» y un proyecto con `app.dscops`.
3. Pulsa **Compilar**: aparecen `compose.yaml` y `k8s.yaml`.
4. `https://<dscops-web>/docs` abre la referencia OpenAPI (confirma que el rewrite llega a la API).
5. Con `DATABASE_URL` definida, el indicador del playground dice **PostgreSQL**.
