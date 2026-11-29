"""Volatile store: the default locally and on Vercel (data lives as long as the instance)."""

from __future__ import annotations

import threading
from collections import OrderedDict
from dataclasses import dataclass, field

from dscops.storage.models import (
    Document,
    Project,
    ProjectTree,
    StorageStatus,
    Usage,
    Version,
    VersionMeta,
)

# Bounds the memory a public instance can be made to use; the oldest-used workspace goes first.
MAX_WORKSPACES = 200


@dataclass(slots=True)
class _Workspace:
    projects: dict[str, Project] = field(default_factory=dict)
    documents: dict[str, Document] = field(default_factory=dict)
    versions: dict[str, list[Version]] = field(default_factory=dict)  # newest first


class MemoryStore:
    def __init__(self, max_workspaces: int = MAX_WORKSPACES) -> None:
        self._max = max_workspaces
        self._data: OrderedDict[str, _Workspace] = OrderedDict()
        self._lock = threading.Lock()

    def _touch(self, workspace: str, *, create: bool) -> _Workspace | None:
        # Callers hold the lock.
        data = self._data.get(workspace)
        if data is None:
            if not create:
                return None
            data = self._data[workspace] = _Workspace()
            while len(self._data) > self._max:
                self._data.popitem(last=False)
        self._data.move_to_end(workspace)
        return data

    def snapshot(self, workspace: str) -> list[ProjectTree]:
        with self._lock:
            data = self._touch(workspace, create=False)
            if data is None:
                return []
            projects = sorted(data.projects.values(), key=lambda p: (p.created_at, p.id))
            documents = sorted(data.documents.values(), key=lambda d: (d.created_at, d.id))
            return [
                ProjectTree(
                    project=project,
                    documents=tuple(d.meta() for d in documents if d.project_id == project.id),
                )
                for project in projects
            ]

    def usage(self, workspace: str) -> Usage:
        with self._lock:
            data = self._touch(workspace, create=False)
            if data is None:
                return Usage(0, 0, 0)
            chars = sum(len(d.source) for d in data.documents.values())
            chars += sum(len(v.source) for items in data.versions.values() for v in items)
            return Usage(len(data.projects), len(data.documents), chars)

    def get_project(self, workspace: str, project_id: str) -> Project | None:
        with self._lock:
            data = self._touch(workspace, create=False)
            return data.projects.get(project_id) if data else None

    def save_project(self, workspace: str, project: Project) -> None:
        with self._lock:
            data = self._touch(workspace, create=True)
            assert data is not None
            data.projects[project.id] = project

    def delete_project(self, workspace: str, project_id: str) -> bool:
        with self._lock:
            data = self._touch(workspace, create=False)
            if data is None or project_id not in data.projects:
                return False
            del data.projects[project_id]
            for document in [d for d in data.documents.values() if d.project_id == project_id]:
                del data.documents[document.id]
                data.versions.pop(document.id, None)
            return True

    def get_document(self, workspace: str, document_id: str) -> Document | None:
        with self._lock:
            data = self._touch(workspace, create=False)
            return data.documents.get(document_id) if data else None

    def save_document(self, workspace: str, document: Document) -> None:
        with self._lock:
            data = self._touch(workspace, create=True)
            assert data is not None
            data.documents[document.id] = document

    def delete_document(self, workspace: str, document_id: str) -> bool:
        with self._lock:
            data = self._touch(workspace, create=False)
            if data is None or document_id not in data.documents:
                return False
            del data.documents[document_id]
            data.versions.pop(document_id, None)
            return True

    def add_version(self, workspace: str, version: Version, keep: int) -> None:
        with self._lock:
            data = self._touch(workspace, create=True)
            assert data is not None
            items = data.versions.setdefault(version.document_id, [])
            items.insert(0, version)
            del items[keep:]

    def list_versions(self, workspace: str, document_id: str) -> list[VersionMeta]:
        with self._lock:
            data = self._touch(workspace, create=False)
            items = data.versions.get(document_id, []) if data else []
            return [v.meta() for v in items]

    def get_version(self, workspace: str, document_id: str, version_id: str) -> Version | None:
        with self._lock:
            data = self._touch(workspace, create=False)
            items = data.versions.get(document_id, []) if data else []
            return next((v for v in items if v.id == version_id), None)

    def status(self) -> StorageStatus:
        return StorageStatus(mode="memory")

    def sync(self) -> StorageStatus:
        return self.status()
