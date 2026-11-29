"""Storage port. Every method is scoped to a workspace (an unguessable client id)."""

from __future__ import annotations

from typing import Protocol

from dscops.storage.models import (
    Document,
    Project,
    ProjectTree,
    StorageStatus,
    Usage,
    Version,
    VersionMeta,
)


class ProjectStore(Protocol):
    """Dumb persistence: validation and limits live in ``dscops.app.projects``."""

    def snapshot(self, workspace: str) -> list[ProjectTree]: ...

    def usage(self, workspace: str) -> Usage: ...

    def get_project(self, workspace: str, project_id: str) -> Project | None: ...

    def save_project(self, workspace: str, project: Project) -> None: ...

    def delete_project(self, workspace: str, project_id: str) -> bool: ...

    def get_document(self, workspace: str, document_id: str) -> Document | None: ...

    def save_document(self, workspace: str, document: Document) -> None: ...

    def delete_document(self, workspace: str, document_id: str) -> bool: ...

    def add_version(self, workspace: str, version: Version, keep: int) -> None:
        """Store ``version`` and drop the oldest ones beyond ``keep`` for that document."""
        ...

    def list_versions(self, workspace: str, document_id: str) -> list[VersionMeta]:
        """Newest first."""
        ...

    def get_version(self, workspace: str, document_id: str, version_id: str) -> Version | None: ...

    def status(self) -> StorageStatus: ...

    def sync(self) -> StorageStatus:
        """Push anything that could not reach the durable store. No-op for volatile stores."""
        ...
