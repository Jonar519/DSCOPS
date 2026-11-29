"""Durable store with a volatile fallback, and a way to catch up afterwards.

Normal operation: every call goes to ``primary`` (PostgreSQL).
While ``primary`` is unreachable: writes land in ``cache`` and their operations are queued;
reads are answered from ``cache``. Once ``primary`` answers again the queue is replayed in
order (``sync``), either by calling it or on the next successful call.

shortcut: while degraded, reads only see what this process wrote (the cache is not
pre-filled from Postgres), and the queue lives in memory: a restart while degraded loses it.
Upgrade to an outbox table if that window matters.
"""

from __future__ import annotations

import threading
from collections import deque
from typing import Any

from dscops.storage.base import ProjectStore
from dscops.storage.models import (
    Document,
    Project,
    ProjectTree,
    StorageStatus,
    StorageUnavailable,
    Usage,
    Version,
    VersionMeta,
)

_Operation = tuple[str, tuple[Any, ...]]


class HybridStore:
    def __init__(self, primary: ProjectStore, cache: ProjectStore) -> None:
        self._primary = primary
        self._cache = cache
        self._pending: deque[_Operation] = deque()
        self._degraded = False
        self._lock = threading.RLock()

    # ------------------------------------------------------------------ plumbing
    def _flush(self) -> None:
        with self._lock:
            while self._pending:
                name, args = self._pending[0]
                try:
                    getattr(self._primary, name)(*args)
                except StorageUnavailable:
                    self._degraded = True
                    return
                self._pending.popleft()
            self._degraded = False

    def _read(self, name: str, *args: Any) -> Any:
        with self._lock:
            self._flush()
            if not self._pending:
                try:
                    result = getattr(self._primary, name)(*args)
                except StorageUnavailable:
                    self._degraded = True
                else:
                    self._degraded = False
                    return result
            return getattr(self._cache, name)(*args)

    def _write(self, name: str, *args: Any) -> Any:
        with self._lock:
            result = getattr(self._cache, name)(*args)
            self._flush()
            if self._pending:
                self._pending.append((name, args))
                return result
            try:
                return getattr(self._primary, name)(*args)
            except StorageUnavailable:
                self._degraded = True
                self._pending.append((name, args))
                return result

    # ----------------------------------------------------------------------- port
    def snapshot(self, workspace: str) -> list[ProjectTree]:
        return self._read("snapshot", workspace)  # type: ignore[no-any-return]

    def usage(self, workspace: str) -> Usage:
        return self._read("usage", workspace)  # type: ignore[no-any-return]

    def get_project(self, workspace: str, project_id: str) -> Project | None:
        return self._read("get_project", workspace, project_id)  # type: ignore[no-any-return]

    def save_project(self, workspace: str, project: Project) -> None:
        self._write("save_project", workspace, project)

    def delete_project(self, workspace: str, project_id: str) -> bool:
        return bool(self._write("delete_project", workspace, project_id))

    def get_document(self, workspace: str, document_id: str) -> Document | None:
        return self._read("get_document", workspace, document_id)  # type: ignore[no-any-return]

    def save_document(self, workspace: str, document: Document) -> None:
        self._write("save_document", workspace, document)

    def delete_document(self, workspace: str, document_id: str) -> bool:
        return bool(self._write("delete_document", workspace, document_id))

    def add_version(self, workspace: str, version: Version, keep: int) -> None:
        self._write("add_version", workspace, version, keep)

    def list_versions(self, workspace: str, document_id: str) -> list[VersionMeta]:
        return self._read("list_versions", workspace, document_id)  # type: ignore[no-any-return]

    def get_version(self, workspace: str, document_id: str, version_id: str) -> Version | None:
        return self._read("get_version", workspace, document_id, version_id)  # type: ignore[no-any-return]

    def status(self) -> StorageStatus:
        with self._lock:
            return StorageStatus(
                mode="degraded" if self._degraded or self._pending else "postgres",
                pending=len(self._pending),
            )

    def sync(self) -> StorageStatus:
        with self._lock:
            self._flush()
            return self.status()
