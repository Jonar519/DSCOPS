# Despliegue en Vercel

DSCOPS son **dos proyectos de Vercel** que salen del mismo repositorio:

| Proyecto | Root Directory | Qué es |
|---|---|---|
| `dscops-api` | `.` (raíz) | FastAPI como función Python (`api/index.py` + `vercel.json`) |
| `dscops-web` | `web` | Next.js (página de inicio y playground) |

```text
Navegador ──► dscops-web (Next.js) ──rewrite /api/*──► dscops-api (FastAPI)
```

El navegador solo conoce la URL del front, por eso no hace falta CORS.

## 1. API

1. *Add New → Project*, importa el repo, **Root Directory = `.`**, Framework Preset = *Other*.
2. Variables de entorno: ninguna es obligatoria. Sin `DATABASE_URL` los proyectos viven en la
   memoria de la función (Vercel crea y destruye instancias, así que esa memoria se pierde).
   El navegador guarda una copia por nombres y la restaura sola, pero solo en ese navegador y
   sin historial. Para que se guarden de verdad y se compartan entre equipos, crea una base
   PostgreSQL (p. ej. Vercel Postgres / Neon desde *Storage*) y define `DATABASE_URL` en este
   proyecto. Las migraciones se aplican solas en el primer uso.
3. **Settings → Deployment Protection → Vercel Authentication: desactívala** para este
   proyecto. Si queda activa, el rewrite del front recibe un 401 en vez de JSON.
4. Comprueba: `https://<dscops-api>.vercel.app/health` → `{"status":"ok",...}`.

Python 3.12 sale de `requires-python` en `pyproject.toml`.

## 2. Web

1. Otro proyecto con el mismo repo, **Root Directory = `web`**, Framework Preset = *Next.js*.
2. Variable de entorno **`DSCOPS_API_URL`** = URL del proyecto de la API (sin `/` final).
   Se lee **al compilar**: si la cambias, redespliega. El build falla a propósito si falta.
3. Comprueba `/playground`: el indicador debe decir «API v…».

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
- No se desplegó en un proyecto real desde este repositorio: valida los pasos 1 y 2
  con una *Preview Deployment* antes de apuntar un dominio.
