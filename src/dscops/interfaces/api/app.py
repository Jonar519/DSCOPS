"""HTTP routes for DSCOPS.

Routes are intentionally thin: parse the request with Pydantic, call one app
use case, serialize the result. No compiler logic lives here.
"""

from __future__ import annotations

import os

from fastapi import APIRouter, FastAPI
from fastapi.responses import RedirectResponse

from dscops import __version__
from dscops.app import check_source, compile_source, target_infos
from dscops.interfaces.api.projects import install_error_handlers
from dscops.interfaces.api.projects import router as projects_router
from dscops.interfaces.api.schemas import (
    ArtifactModel,
    CheckResponse,
    CompileRequest,
    CompileResponse,
    DiagnosticModel,
    HealthResponse,
    SkippedTargetModel,
    SourceRequest,
    TargetModel,
)

_API_DESCRIPTION = """
Compilador declarativo de infraestructura con análisis de seguridad.

- `POST /v1/check`: valida sintaxis, semántica y reglas de seguridad.
- `POST /v1/compile`: valida y genera Docker Compose, Kubernetes, GitHub Actions o Terraform.
- `GET /v1/targets`: backends disponibles.
- `/v1/workspace`, `/v1/projects/...`: proyectos, documentos e historial (cabecera `X-Workspace-Id`).
- `GET /v1/storage`: modo de almacenamiento (memoria, PostgreSQL o degradado).
- `GET /docs`: documentación OpenAPI interactiva.

Los errores del usuario devuelven HTTP 200 con `ok: false` y diagnósticos.
Un problema propio de un destino (p. ej. un nombre que Kubernetes no acepta) omite solo
ese destino: va en `skipped` y el resto se genera.
Los errores de formato de la petición devuelven HTTP 422.
""".strip()


def _root_path() -> str:
    """Public prefix under which the API is reachable ("" when it is served at the root).

    On Vercel the API lives under ``/api`` of the shared domain and the service receives the
    original path (``/api/health``). Starlette strips ``root_path`` when a path starts with it,
    so ``/api/health`` and ``/health`` both work; it also makes Swagger call the public URL.
    Set ``DSCOPS_API_PREFIX`` if another proxy adds a prefix.
    """

    return os.environ.get("DSCOPS_API_PREFIX") or ("/api" if os.environ.get("VERCEL") else "")


app = FastAPI(
    root_path=_root_path(),
    title="DSCOPS API",
    version=__version__,
    description=_API_DESCRIPTION,
    contact={"name": "DSCOPS Team", "url": "https://github.com/Jonar519/DSCOPS"},
    license_info={"name": "MIT"},
)
router = APIRouter(prefix="/v1")


@app.get("/", include_in_schema=False)
def root() -> RedirectResponse:
    return RedirectResponse(url="/docs", status_code=307)


@app.get("/health", response_model=HealthResponse, tags=["health"])
def health() -> HealthResponse:
    return HealthResponse(status="ok", version=__version__)


@app.get("/v1/health", response_model=HealthResponse, tags=["health"], include_in_schema=False)
def health_v1() -> HealthResponse:
    return health()


@router.get("/targets", response_model=list[TargetModel], tags=["compiler"])
def targets() -> list[TargetModel]:
    """List every backend and its accepted aliases."""

    return [
        TargetModel(
            name=target.name,
            description=target.description,
            aliases=list(target.aliases),
        )
        for target in target_infos()
    ]


@router.post("/check", response_model=CheckResponse, tags=["compiler"])
def check(request: SourceRequest) -> CheckResponse:
    """Validate a source file without generating artifacts."""

    result = check_source(request.source)
    return CheckResponse(
        ok=result.ok,
        diagnostics=[DiagnosticModel.from_domain(item) for item in result.diagnostics],
    )


@router.post("/compile", response_model=CompileResponse, tags=["compiler"])
def compile_source_endpoint(request: CompileRequest) -> CompileResponse:
    """Validate and compile a source file into the requested targets."""

    result = compile_source(request.source, request.targets, strict=request.strict)
    return CompileResponse(
        ok=result.ok,
        diagnostics=[DiagnosticModel.from_domain(item) for item in result.diagnostics],
        artifacts=[
            ArtifactModel(path=artifact.path, content=artifact.content)
            for artifact in result.artifacts
        ],
        targets=list(result.targets),
        skipped=[
            SkippedTargetModel(
                target=item.target,
                diagnostics=[DiagnosticModel.from_domain(d) for d in item.diagnostics],
            )
            for item in result.skipped
        ],
    )


app.include_router(router)
app.include_router(projects_router)
install_error_handlers(app)
