"""Pydantic schemas for the HTTP boundary.

These types never leak into the compiler core: routes translate them to plain
domain values and back.
"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from dscops.app import MAX_SOURCE_LENGTH
from dscops.domain.diagnostics import Diagnostic
from dscops.domain.diagnostics import Severity as DomainSeverity


class _StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SourceRequest(_StrictModel):
    source: str = Field(
        max_length=MAX_SOURCE_LENGTH,
        description="Contenido completo de un archivo .dscops.",
    )


class CompileRequest(SourceRequest):
    targets: list[str] = Field(
        max_length=16,
        description="Backends a generar. Ejemplo: ['compose', 'kubernetes'].",
    )
    strict: bool = Field(
        default=True,
        description=(
            "true: los errores de las reglas de seguridad bloquean la generación. "
            "false: se informan pero no bloquean."
        ),
    )


class DiagnosticModel(_StrictModel):
    code: str
    severity: DomainSeverity
    message: str
    line: int | None = None
    column: int | None = None
    length: int | None = None
    hint: str | None = None

    @classmethod
    def from_domain(cls, diagnostic: Diagnostic) -> DiagnosticModel:
        return cls(
            code=diagnostic.code,
            severity=diagnostic.severity,
            message=diagnostic.message,
            line=diagnostic.line,
            column=diagnostic.column,
            length=diagnostic.length,
            hint=diagnostic.hint,
        )


class CheckResponse(_StrictModel):
    ok: bool
    diagnostics: list[DiagnosticModel]


class ArtifactModel(_StrictModel):
    path: str
    content: str


class SkippedTargetModel(_StrictModel):
    target: str
    diagnostics: list[DiagnosticModel]


class CompileResponse(CheckResponse):
    """``ok`` es true cuando se generaron todos los targets pedidos."""

    artifacts: list[ArtifactModel]
    targets: list[str]
    skipped: list[SkippedTargetModel]


class TargetModel(_StrictModel):
    name: str
    description: str
    aliases: list[str]


class HealthResponse(_StrictModel):
    status: str
    version: str


# --------------------------------------------------------------------------- projects
class ProjectCreate(_StrictModel):
    name: str = Field(max_length=200)


class DocumentCreate(_StrictModel):
    name: str = Field(max_length=200)
    source: str = Field(default="", max_length=MAX_SOURCE_LENGTH)


class DocumentUpdate(_StrictModel):
    name: str | None = Field(default=None, max_length=200)
    source: str | None = Field(default=None, max_length=MAX_SOURCE_LENGTH)


class VersionCreate(_StrictModel):
    label: str = Field(default="manual", max_length=200)


class ProjectModel(_StrictModel):
    id: str
    name: str
    created_at: datetime
    updated_at: datetime


class DocumentMetaModel(_StrictModel):
    id: str
    project_id: str
    name: str
    size: int
    updated_at: datetime


class DocumentModel(_StrictModel):
    id: str
    project_id: str
    name: str
    source: str
    created_at: datetime
    updated_at: datetime


class VersionMetaModel(_StrictModel):
    id: str
    document_id: str
    label: str
    size: int
    created_at: datetime


class VersionModel(VersionMetaModel):
    source: str


class SnapshotResponse(_StrictModel):
    """``created`` es false cuando el documento no cambió desde la última versión."""

    created: bool
    version: VersionMetaModel | None


class ProjectTreeModel(_StrictModel):
    project: ProjectModel
    documents: list[DocumentMetaModel]


class LimitsModel(_StrictModel):
    projects: int
    documents_per_project: int
    versions_per_document: int
    workspace_chars: int
    source_chars: int


class StorageModel(_StrictModel):
    mode: str
    durable: bool
    pending: int


class WorkspaceResponse(_StrictModel):
    projects: list[ProjectTreeModel]
    limits: LimitsModel
    storage: StorageModel
