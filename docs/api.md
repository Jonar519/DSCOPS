# API REST

## Arranque

```bash
dscops serve --host 127.0.0.1 --port 8000
# o
uvicorn dscops.interfaces.api.app:app --reload
```

- OpenAPI/Swagger: <http://127.0.0.1:8000/docs>
- ReDoc: <http://127.0.0.1:8000/redoc>
- Health: <http://127.0.0.1:8000/health>

## Endpoints

### `GET /health`

```json
{"status": "ok", "version": "0.1.0"}
```

### `GET /v1/targets`

```json
[
  {
    "name": "compose",
    "description": "Docker Compose (compose.yaml)",
    "aliases": ["docker", "docker-compose"]
  },
  {
    "name": "kubernetes",
    "description": "Kubernetes manifests (Deployment/Service/Ingress/StatefulSet)",
    "aliases": ["k8s"]
  }
]
```

### `POST /v1/check`

```bash
curl -s http://127.0.0.1:8000/v1/check \
  -H 'Content-Type: application/json' \
  -d '{"source":"service api { image: \"python:3.12-slim\" }"}'
```

```json
{
  "ok": true,
  "diagnostics": []
}
```

Un archivo inválido también responde **200**, con `ok: false`:

```json
{
  "ok": false,
  "diagnostics": [
    {
      "code": "SYN001",
      "severity": "error",
      "message": "token inesperado '}'",
      "line": 1,
      "column": 15,
      "length": 1,
      "hint": "se esperaba: una cadena, un número, true o false..."
    }
  ]
}
```

### `POST /v1/compile`

```bash
curl -s http://127.0.0.1:8000/v1/compile \
  -H 'Content-Type: application/json' \
  -d '{
    "source": "service api { image: \"python:3.12-slim\" port: 8000 }",
    "targets": ["compose", "k8s"]
  }'
```

```json
{
  "ok": true,
  "diagnostics": [],
  "targets": ["compose", "kubernetes"],
  "artifacts": [
    {"path": "compose.yaml", "content": "services:\n  api:\n..."},
    {"path": "k8s.yaml", "content": "apiVersion: apps/v1\n..."}
  ]
}
```

Si hay errores de sintaxis o semántica, `artifacts` es `[]`. Un problema propio de un
destino (p. ej. un nombre que Kubernetes rechaza) omite solo ese destino: aparece en
`skipped` con sus diagnósticos y el resto se genera. `ok` es `true` cuando se generaron
todos los destinos pedidos.

`strict` (por defecto `true`): con `false`, los errores de las reglas de seguridad se
informan pero no bloquean la generación.

## Workspace: proyectos, documentos e historial

Todas las rutas llevan la cabecera `X-Workspace-Id` (22–64 caracteres `A-Za-z0-9_-`, la genera
el cliente). Sin ella o con un valor inválido, 422.

| Método y ruta | Qué hace |
|---|---|
| `GET /v1/workspace` | árbol de proyectos con sus documentos (sin contenido), límites y modo de almacenamiento |
| `POST /v1/projects` `{name}` | crea un proyecto (201) |
| `PATCH /v1/projects/{id}` `{name}` | renombra |
| `DELETE /v1/projects/{id}` | borra el proyecto, sus documentos y su historial (204) |
| `POST /v1/projects/{id}/documents` `{name, source}` | crea un documento (201); añade `.dscops` si falta |
| `GET/PATCH/DELETE /v1/projects/{id}/documents/{doc}` | lee, actualiza (`name` y/o `source`) o borra |
| `POST /v1/projects/{id}/documents/{doc}/versions` `{label}` | guarda una versión; `created: false` si no cambió |
| `GET /v1/projects/{id}/documents/{doc}/versions[/{version}]` | lista (más reciente primero) o devuelve una versión |
| `GET /v1/storage` · `POST /v1/storage/sync` | modo `memory` / `postgres` / `degraded` y reenvío de la cola |

Errores: 404 no existe, 409 límite alcanzado, 422 entrada inválida, 503 base de datos no
disponible. Los mensajes nunca incluyen la cadena de conexión.

## Reglas de error

| Situación | HTTP | Cuerpo |
|---|---|---|
| Código DSL inválido | 200 | `ok: false` + diagnósticos |
| Target desconocido | 200 | `ok: false` + `CFG002` |
| Sin targets | 200 | `ok: false` + `CFG001` |
| Fuente > 100 000 caracteres | 422 | error de validación |
| Falta `source` o tipo incorrecto | 422 | error de validación |
| Campo extra | 422 | error de validación |
| JSON malformado | 422 | error de validación |

La validación de la petición la hace Pydantic en el borde. Los schemas
(`interfaces/api/schemas.py`) no se filtran al dominio: se convierten a tipos
simples antes de llamar a `app`.

## Schemas

```python
class SourceRequest(BaseModel):
    source: str = Field(max_length=100_000)

class CompileRequest(SourceRequest):
    targets: list[str] = Field(max_length=16)

class CheckResponse(BaseModel):
    ok: bool
    diagnostics: list[DiagnosticModel]

class CompileResponse(CheckResponse):
    artifacts: list[ArtifactModel]
    targets: list[str]
```

`extra="forbid"` en todos los schemas evita que un cliente envíe campos que el
servidor ignore silenciosamente.

## Playground

La API no sirve HTML. El playground vive en [`web/`](../web/README.md) (Next.js) y
llama a estos mismos endpoints a través de un rewrite `/api/*`.

## Docker

```bash
docker build -t dscops-api .
docker run --rm -p 8000:8000 dscops-api
```

El contenedor corre como UID 10001 y expone `/health` para el `HEALTHCHECK`.

## Integración

Las rutas de compilación (`/v1/check`, `/v1/compile`) no guardan nada: cada petición es
independiente. Las de proyectos guardan a través de `storage/` (memoria o PostgreSQL). Para
producción, pon la API detrás de un proxy con TLS, limita el tamaño del cuerpo y aplica rate
limiting a nivel de plataforma además del límite de Pydantic.
