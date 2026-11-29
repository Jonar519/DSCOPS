# Arquitectura de DSCOPS

## 1. Pipeline

```text
source .dscops
   │
   ▼
frontend (Lark LALR) ──> domain.ast.SourceFile
   │                         │
   │                         ▼
   │                  semantic.resolver ──> domain.model.InfraModel
   │                                              │
   │                         ┌────────────────────┴───────────────────┐
   │                         ▼                                        ▼
   │                  analysis.run_rules                     backends.registry
   │                         │                                        │
   │                         ▼                                        ▼
   │                  list[Diagnostic]                         list[Artifact]
   │                         └──────────────┬─────────────────────────┘
   │                                        ▼
   └──────────────────────────────> app.compile_source
                                            │
                              ┌─────────────┴─────────────┐
                              ▼                           ▼
                         CLI (Typer)                 API (FastAPI)
```

`app.check_source` ejecuta frontend + semántica + reglas. `app.compile_source`
hace lo mismo y, solo si no hay errores, invoca los backends solicitados.

## 2. Capas y regla de dependencias

```text
interfaces ──> app ──> frontend
                  ├──> semantic
                  ├──> analysis ──> domain
                  ├──> backends ──> domain
                  ├──> storage        (solo stdlib y psycopg)
                  └──> domain
```

| Módulo | Responsabilidad | Puede importar |
|---|---|---|
| `domain` | AST, IR, `Diagnostic`, `Severity` | stdlib |
| `shared` | helpers puros (imágenes, tamaños, texto de env) | stdlib |
| `frontend` | lexer, parser, AST | `domain` |
| `semantic` | validación y construcción del IR | `domain`, `shared` |
| `analysis` | motor y reglas | `domain`, `shared` |
| `backends` | generación de artefactos | `domain`, `shared` |
| `storage` | persistencia de proyectos, documentos e historial (memoria / PostgreSQL) | stdlib, `psycopg` |
| `app` | casos de uso | todos los anteriores |
| `interfaces` | CLI y HTTP | `app`, `domain` (solo tipos) |

`frontend`, `semantic`, `analysis` y `backends` **no se importan entre sí**. Eso
permite reemplazar el parser o un backend sin tocar el resto.

`interfaces` no contiene reglas: lee archivos o cuerpos HTTP, llama a `app` y
presenta el resultado.

## 3. Contratos

### Diagnóstico

```python
@dataclass(frozen=True, slots=True)
class Diagnostic:
    code: str
    severity: Severity          # error | warning | info
    message: str
    line: int | None = None
    column: int | None = None
    hint: str | None = None
    length: int | None = None
```

`length` permite dibujar el `^^^^` del CLI sin volver a parsear el texto.

### AST

El AST es literal: conserva cada propiedad y cada valor con su posición. No
decide si `port` es válido ni si `image` es obligatoria. Eso es semántica.

### IR neutral

```python
InfraModel(services=..., databases=..., links=...)
```

`Service` contiene `image`, `port`, `replicas`, `env`, `public`, `user`,
`resources`, `command` y posición. `Database` contiene `engine`, `version`,
`size`, `public`, `port`. Nada de Docker ni Kubernetes.

### Backend

```python
class Backend(Protocol):
    name: str
    description: str
    def validate(self, model: InfraModel) -> list[Diagnostic]: ...
    def generate(self, model: InfraModel) -> list[Artifact]: ...
```

`validate` devuelve los problemas que solo afectan a ese destino (`K8S001`, `CMP001`,
`TF001`, `TF002`). Un error aquí omite ese destino; los demás se siguen generando.

`Artifact` es una ruta relativa más el contenido UTF-8 completo. El CLI decide
dónde escribir; la API lo devuelve en JSON.

### Regla

```python
class Rule(Protocol):
    code: str
    def check(self, model: InfraModel) -> list[Diagnostic]: ...
```

## 4. Flujo de una compilación

1. **Tamaño**: se rechaza un fuente de más de 100 000 caracteres (`CFG003`).
2. **Parseo**: `UnexpectedToken`, `UnexpectedCharacters` y `UnexpectedEOF` se
   convierten en `SYN001` con línea, columna y ayuda.
3. **Semántica**: tabla de símbolos, duplicados (`SEC009`), referencias
   (`SEC008`), propiedades obligatorias, tipos y valores por defecto.
4. **Seguridad**: se ejecutan las 8 reglas de `analysis` sobre el IR. Se
   ejecutan incluso si la semántica falló para mostrar más contexto.
5. **Corte**: bloquean todos los destinos los errores de sintaxis, semántica y
   petición. Los errores de las reglas de seguridad también, salvo con
   `strict=false`.
6. **Backends**: se resuelven todos los targets antes de generar. Un target
   desconocido produce `CFG002` y no se escribe nada. Cada backend valida el
   modelo (`validate`); si falla, ese destino va a `skipped` y el resto se genera.
7. **Salida**: artefactos deterministas; el mismo modelo produce el mismo texto.

## 4b. Almacenamiento de proyectos

```text
ProjectService (app) ──> ProjectStore (puerto)
                          ├── MemoryStore     volátil, LRU por workspace
                          ├── PostgresStore   psycopg 3, pool, migraciones SQL
                          └── HybridStore     Postgres + respaldo en memoria
```

- **Sin base de datos** (por defecto, también en Vercel): `MemoryStore`. Los datos viven lo que
  viva la instancia. Para que no se pierdan, el frontend (`web/src/lib/mirror.ts`) guarda en
  `localStorage` una copia por nombres y, si la API devuelve un workspace vacío, la restaura.
  No incluye el historial, y si un documento está en ambos lados gana el del servidor.
- **Con `DATABASE_URL`** (o `DSCOPS_DATABASE_URL`): `HybridStore`. Todo va a PostgreSQL. Si no
  responde, las escrituras se guardan en memoria y se encolan; al volver la base se reenvían en
  orden (`POST /v1/storage/sync` o en la siguiente llamada). Mientras está caída, las lecturas ven
  solo lo que escribió ese proceso (documentado en `storage/hybrid.py`).
- **Esquema**: solo mediante `storage/migrations/NNN_*.sql`, aplicadas al primer uso con un
  `pg_advisory_xact_lock` para que dos instancias no migren a la vez.
- **Sin cuentas**: cada navegador genera un `X-Workspace-Id` aleatorio y todo se separa por él.
  Quien conozca ese id puede leer ese workspace; no es autenticación.
- **Límites**: 20 proyectos, 30 documentos por proyecto, 20 versiones por documento y 2 000 000
  de caracteres por workspace (`app/projects.py`).

## 5. Registro simple

`backends/registry.py` es un diccionario con nombre canónico y alias. No hay
entry points, plugins dinámicos ni factories. Es suficiente para cuatro
backends y evita sobreingeniería.

`analysis/engine.py` mantiene una tupla `RULES`. Agregar una regla es agregar un
módulo y una entrada.

## 6. Generación de formatos

- **Compose / Kubernetes / GitHub Actions**: `dict` + `yaml.safe_dump`. No se
  concatenan strings YAML.
- **Terraform**: Jinja2 porque HCL no es un formato estructurado. Aun así, los
  datos se preparan en Python y se escapan comillas e interpolaciones.
- **Nombres de secretos**: sufijo `-secrets` en Kubernetes y variables `${...}`
  en Compose. Nunca se escribe el valor del secreto.

## 7. Seguridad por diseño

- El parser no ejecuta nada.
- El compilador no accede a red, base de datos ni secretos.
- La API no escribe archivos. Guarda proyectos solo mediante `storage/`, aislados por workspace.
- El CLI valida que la ruta del artefacto quede dentro de `--out`.
- La imagen Docker corre como UID 10001.
- Los ejemplos inseguros están separados y el CI no los trata como válidos.

## 8. Extensión

- **Nueva regla**: `analysis/rules/secXXX.py`, registrarla, dos tests.
- **Nuevo backend**: `backends/foo.py`, registrarlo, test de snapshot.
- **Nuevo target de lenguaje**: gramática + AST + semántica + IR + backends; por
  eso el MVP mantiene la gramática pequeña.

## 9. Decisiones

| Decisión | Motivo |
|---|---|
| Lark LALR | gramática declarativa, errores con posición, sin escribir un lexer a mano |
| IR separado | backends independientes y testeables |
| `dataclasses` en dominio | stdlib, sin Pydantic en el núcleo |
| Pydantic solo en API | validación en el borde |
| PyYAML para YAML | estructura verificable; sin bugs de indentación |
| Jinja2 solo para HCL | el texto no estructurado sí se beneficia de plantilla |
| Typer + Rich | CLI pequeña y salida legible |
| Sin plugins | KISS; un registro es suficiente |

## 10. Riesgos conocidos

- Los tags de imagen de las bases de datos se fijan por defecto, pero un engine
  custom puede terminar en `:latest`.
- Kubernetes referencia secretos que deben existir; no se generan valores.
- Terraform usa el provider Docker, no un clúster real.
- Sin autenticación: el workspace es un secreto de portador generado por el cliente. Para uso
  multiusuario real hace falta autenticación y propiedad de los datos.
- El workflow de GitHub Actions no depende del modelo; hoy ningún dato lo puede romper.
- Compose con réplicas > 1 publica un rango de puertos; requiere Compose v2.
- No hay rate limiting en la aplicación: se delega en la plataforma de despliegue.
