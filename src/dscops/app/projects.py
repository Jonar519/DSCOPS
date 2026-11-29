"""Use cases for projects (folders), documents and their history.

Validation and limits live here; stores only persist. Every call is scoped to a
``workspace``: an unguessable client id, not an account (there is no authentication).
"""

from __future__ import annotations

import re
import uuid
from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, datetime

from dscops.app.compiler import MAX_SOURCE_LENGTH
from dscops.storage.base import ProjectStore
from dscops.storage.models import (
    Document,
    Project,
    ProjectTree,
    StorageStatus,
    Version,
    VersionMeta,
)

MAX_PROJECTS = 20
MAX_DOCUMENTS_PER_PROJECT = 30
MAX_WORKSPACE_CHARS = 2_000_000
MAX_VERSIONS_PER_DOCUMENT = 20
MAX_NAME_LENGTH = 64
DOCUMENT_EXTENSION = ".dscops"

_CONTROL_OR_SEPARATOR = re.compile(r"[\x00-\x1f\x7f/\\]")


class ProjectError(Exception):
    """Base class; the interface maps each subclass to a status code."""


class NotFoundError(ProjectError):
    pass


class LimitReachedError(ProjectError):
    pass


class InvalidInputError(ProjectError):
    pass


def _clean_name(raw: str) -> str:
    name = raw.strip()
    if not name or len(name) > MAX_NAME_LENGTH or _CONTROL_OR_SEPARATOR.search(name):
        raise InvalidInputError(
            f"el nombre debe tener entre 1 y {MAX_NAME_LENGTH} caracteres, sin '/', '\\' ni saltos de línea"
        )
    return name


def _document_name(raw: str) -> str:
    name = _clean_name(raw)
    return name if name.lower().endswith(DOCUMENT_EXTENSION) else name + DOCUMENT_EXTENSION


class ProjectService:
    def __init__(
        self,
        store: ProjectStore,
        *,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
        new_id: Callable[[], str] = lambda: uuid.uuid4().hex,
    ) -> None:
        self._store = store
        self._now = now
        self._new_id = new_id

    # ---------------------------------------------------------------- helpers
    def _project(self, workspace: str, project_id: str) -> Project:
        project = self._store.get_project(workspace, project_id)
        if project is None:
            raise NotFoundError("el proyecto no existe")
        return project

    def _document(self, workspace: str, project_id: str, document_id: str) -> Document:
        document = self._store.get_document(workspace, document_id)
        if document is None or document.project_id != project_id:
            raise NotFoundError("el documento no existe")
        return document

    def _check_source(self, workspace: str, source: str, replacing: int = 0) -> None:
        if len(source) > MAX_SOURCE_LENGTH:
            raise InvalidInputError(f"el documento supera {MAX_SOURCE_LENGTH} caracteres")
        if self._store.usage(workspace).chars + len(source) - replacing > MAX_WORKSPACE_CHARS:
            raise LimitReachedError(
                f"el workspace supera {MAX_WORKSPACE_CHARS} caracteres; borra documentos o versiones"
            )

    # --------------------------------------------------------------- projects
    def tree(self, workspace: str) -> list[ProjectTree]:
        return self._store.snapshot(workspace)

    def _ensure_free_project_name(self, workspace: str, name: str, ignore_id: str = "") -> None:
        taken = {
            t.project.name.lower()
            for t in self._store.snapshot(workspace)
            if t.project.id != ignore_id
        }
        if name.lower() in taken:
            raise InvalidInputError(f"ya existe un proyecto llamado '{name}'")

    def create_project(self, workspace: str, name: str) -> Project:
        name = _clean_name(name)
        self._ensure_free_project_name(workspace, name)
        if self._store.usage(workspace).projects >= MAX_PROJECTS:
            raise LimitReachedError(f"máximo {MAX_PROJECTS} proyectos por workspace")
        now = self._now()
        project = Project(self._new_id(), name, now, now)
        self._store.save_project(workspace, project)
        return project

    def rename_project(self, workspace: str, project_id: str, name: str) -> Project:
        current = self._project(workspace, project_id)
        new_name = _clean_name(name)
        self._ensure_free_project_name(workspace, new_name, ignore_id=project_id)
        project = replace(current, name=new_name, updated_at=self._now())
        self._store.save_project(workspace, project)
        return project

    def delete_project(self, workspace: str, project_id: str) -> None:
        if not self._store.delete_project(workspace, project_id):
            raise NotFoundError("el proyecto no existe")

    # -------------------------------------------------------------- documents
    def create_document(self, workspace: str, project_id: str, name: str, source: str) -> Document:
        self._project(workspace, project_id)
        name = _document_name(name)
        siblings = next(
            (t.documents for t in self._store.snapshot(workspace) if t.project.id == project_id), ()
        )
        if len(siblings) >= MAX_DOCUMENTS_PER_PROJECT:
            raise LimitReachedError(f"máximo {MAX_DOCUMENTS_PER_PROJECT} documentos por proyecto")
        if any(d.name.lower() == name.lower() for d in siblings):
            raise InvalidInputError(f"ya existe un documento llamado '{name}' en este proyecto")
        self._check_source(workspace, source)
        now = self._now()
        document = Document(self._new_id(), project_id, name, source, now, now)
        self._store.save_document(workspace, document)
        return document

    def get_document(self, workspace: str, project_id: str, document_id: str) -> Document:
        return self._document(workspace, project_id, document_id)

    def update_document(
        self,
        workspace: str,
        project_id: str,
        document_id: str,
        *,
        name: str | None = None,
        source: str | None = None,
    ) -> Document:
        current = self._document(workspace, project_id, document_id)
        changes: dict[str, str | datetime] = {"updated_at": self._now()}
        if name is not None:
            new_name = _document_name(name)
            siblings = next(
                (
                    t.documents
                    for t in self._store.snapshot(workspace)
                    if t.project.id == project_id
                ),
                (),
            )
            if any(d.id != document_id and d.name.lower() == new_name.lower() for d in siblings):
                raise InvalidInputError(f"ya existe un documento llamado '{new_name}'")
            changes["name"] = new_name
        if source is not None:
            self._check_source(workspace, source, replacing=len(current.source))
            changes["source"] = source
        updated = replace(current, **changes)  # type: ignore[arg-type]
        self._store.save_document(workspace, updated)
        return updated

    def delete_document(self, workspace: str, project_id: str, document_id: str) -> None:
        self._document(workspace, project_id, document_id)
        self._store.delete_document(workspace, document_id)

    # ---------------------------------------------------------------- history
    def snapshot_version(
        self, workspace: str, project_id: str, document_id: str, label: str
    ) -> VersionMeta | None:
        """Record the current source as a version. Returns ``None`` if nothing changed."""

        document = self._document(workspace, project_id, document_id)
        existing = self._store.list_versions(workspace, document_id)
        if existing:
            latest = self._store.get_version(workspace, document_id, existing[0].id)
            if latest is not None and latest.source == document.source:
                return None
        self._check_source(workspace, document.source)
        version = Version(
            self._new_id(),
            document_id,
            label.strip()[:MAX_NAME_LENGTH] or "manual",
            document.source,
            self._now(),
        )
        self._store.add_version(workspace, version, MAX_VERSIONS_PER_DOCUMENT)
        return version.meta()

    def list_versions(self, workspace: str, project_id: str, document_id: str) -> list[VersionMeta]:
        self._document(workspace, project_id, document_id)
        return self._store.list_versions(workspace, document_id)

    def get_version(
        self, workspace: str, project_id: str, document_id: str, version_id: str
    ) -> Version:
        self._document(workspace, project_id, document_id)
        version = self._store.get_version(workspace, document_id, version_id)
        if version is None:
            raise NotFoundError("la versión no existe")
        return version

    # ---------------------------------------------------------------- storage
    def status(self) -> StorageStatus:
        return self._store.status()

    def sync(self) -> StorageStatus:
        return self._store.sync()
