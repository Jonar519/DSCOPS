"""PostgreSQL store (psycopg 3). Schema comes only from ``migrations/*.sql``."""

from __future__ import annotations

import threading
from collections.abc import Callable
from datetime import datetime
from importlib import resources
from typing import TypeVar

import psycopg
from psycopg_pool import ConnectionPool, PoolTimeout

from dscops.storage.models import (
    Document,
    DocumentMeta,
    Project,
    ProjectTree,
    StorageStatus,
    StorageUnavailable,
    Usage,
    Version,
    VersionMeta,
)

T = TypeVar("T")

_MIGRATION_LOCK_KEY = 727_274  # any constant: serializes concurrent first starts
DEFAULT_CONNECT_TIMEOUT_S = 3.0


def migrate(conn: psycopg.Connection) -> list[str]:
    """Apply pending ``NNN_name.sql`` files in order, atomically. Returns what was applied."""

    conn.execute("SELECT pg_advisory_xact_lock(%s)", (_MIGRATION_LOCK_KEY,))
    conn.execute(
        "CREATE TABLE IF NOT EXISTS schema_migrations ("
        "version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
    )
    applied = {row[0] for row in conn.execute("SELECT version FROM schema_migrations")}
    folder = resources.files("dscops.storage") / "migrations"
    pending = sorted(
        (item for item in folder.iterdir() if item.name.endswith(".sql")),
        key=lambda item: item.name,
    )
    done: list[str] = []
    for item in pending:
        version = item.name.removesuffix(".sql")
        if version in applied:
            continue
        conn.execute(item.read_text(encoding="utf-8"))
        conn.execute("INSERT INTO schema_migrations (version) VALUES (%s)", (version,))
        done.append(version)
    return done


class PostgresStore:
    def __init__(self, conninfo: str, connect_timeout: float = DEFAULT_CONNECT_TIMEOUT_S) -> None:
        self._pool = ConnectionPool(
            conninfo, min_size=1, max_size=5, open=False, timeout=connect_timeout
        )
        self._ready = False
        self._lock = threading.Lock()

    def _connection_pool(self) -> ConnectionPool:
        with self._lock:
            if not self._ready:
                # No `open(wait=True)`: when it times out psycopg_pool blocks ~5 s closing the pool.
                # Borrowing a connection fails after `connect_timeout` and leaves the pool usable.
                if self._pool.closed:
                    self._pool.open()
                with self._pool.connection() as conn:
                    migrate(conn)
                self._ready = True
        return self._pool

    def _run(self, work: Callable[[psycopg.Connection], T]) -> T:
        try:
            with self._connection_pool().connection() as conn:
                return work(conn)
        except (psycopg.OperationalError, PoolTimeout) as error:
            # Never put the error text in the message: it can carry the connection string.
            raise StorageUnavailable("no se pudo conectar con PostgreSQL") from error

    def close(self, timeout: float = 1.0) -> None:
        self._pool.close(timeout=timeout)

    def snapshot(self, workspace: str) -> list[ProjectTree]:
        def work(conn: psycopg.Connection) -> list[ProjectTree]:
            projects = conn.execute(
                "SELECT id, name, created_at, updated_at FROM projects "
                "WHERE workspace_id = %s ORDER BY created_at, id",
                (workspace,),
            ).fetchall()
            rows = conn.execute(
                "SELECT id, project_id, name, length(source), updated_at FROM documents "
                "WHERE workspace_id = %s ORDER BY created_at, id",
                (workspace,),
            ).fetchall()
            by_project: dict[str, list[DocumentMeta]] = {}
            for doc_id, project_id, name, size, updated_at in rows:
                by_project.setdefault(project_id, []).append(
                    DocumentMeta(doc_id, project_id, name, size, updated_at)
                )
            return [
                ProjectTree(Project(pid, name, created, updated), tuple(by_project.get(pid, [])))
                for pid, name, created, updated in projects
            ]

        return self._run(work)

    def usage(self, workspace: str) -> Usage:
        def work(conn: psycopg.Connection) -> Usage:
            row = conn.execute(
                "SELECT (SELECT count(*) FROM projects WHERE workspace_id = %(w)s),"
                " (SELECT count(*) FROM documents WHERE workspace_id = %(w)s),"
                " (SELECT coalesce(sum(length(source)), 0) FROM documents WHERE workspace_id = %(w)s)"
                " + (SELECT coalesce(sum(length(source)), 0) FROM document_versions"
                "    WHERE workspace_id = %(w)s)",
                {"w": workspace},
            ).fetchone()
            assert row is not None
            return Usage(int(row[0]), int(row[1]), int(row[2]))

        return self._run(work)

    def get_project(self, workspace: str, project_id: str) -> Project | None:
        def work(conn: psycopg.Connection) -> Project | None:
            row = conn.execute(
                "SELECT id, name, created_at, updated_at FROM projects "
                "WHERE workspace_id = %s AND id = %s",
                (workspace, project_id),
            ).fetchone()
            return Project(*row) if row else None

        return self._run(work)

    def save_project(self, workspace: str, project: Project) -> None:
        self._run(
            lambda conn: conn.execute(
                "INSERT INTO projects (workspace_id, id, name, created_at, updated_at) "
                "VALUES (%s, %s, %s, %s, %s) ON CONFLICT (workspace_id, id) "
                "DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at",
                (workspace, project.id, project.name, project.created_at, project.updated_at),
            )
        )

    def delete_project(self, workspace: str, project_id: str) -> bool:
        return self._run(
            lambda conn: (
                conn.execute(
                    "DELETE FROM projects WHERE workspace_id = %s AND id = %s",
                    (workspace, project_id),
                ).rowcount
                > 0
            )
        )

    def get_document(self, workspace: str, document_id: str) -> Document | None:
        def work(conn: psycopg.Connection) -> Document | None:
            row = conn.execute(
                "SELECT id, project_id, name, source, created_at, updated_at FROM documents "
                "WHERE workspace_id = %s AND id = %s",
                (workspace, document_id),
            ).fetchone()
            return Document(*row) if row else None

        return self._run(work)

    def save_document(self, workspace: str, document: Document) -> None:
        self._run(
            lambda conn: conn.execute(
                "INSERT INTO documents "
                "(workspace_id, id, project_id, name, source, created_at, updated_at) "
                "VALUES (%s, %s, %s, %s, %s, %s, %s) ON CONFLICT (workspace_id, id) "
                "DO UPDATE SET name = excluded.name, source = excluded.source, "
                "updated_at = excluded.updated_at",
                (
                    workspace,
                    document.id,
                    document.project_id,
                    document.name,
                    document.source,
                    document.created_at,
                    document.updated_at,
                ),
            )
        )

    def delete_document(self, workspace: str, document_id: str) -> bool:
        return self._run(
            lambda conn: (
                conn.execute(
                    "DELETE FROM documents WHERE workspace_id = %s AND id = %s",
                    (workspace, document_id),
                ).rowcount
                > 0
            )
        )

    def add_version(self, workspace: str, version: Version, keep: int) -> None:
        def work(conn: psycopg.Connection) -> None:
            conn.execute(
                "INSERT INTO document_versions "
                "(workspace_id, id, document_id, label, source, created_at) "
                "VALUES (%s, %s, %s, %s, %s, %s) ON CONFLICT (workspace_id, id) DO NOTHING",
                (
                    workspace,
                    version.id,
                    version.document_id,
                    version.label,
                    version.source,
                    version.created_at,
                ),
            )
            conn.execute(
                "DELETE FROM document_versions WHERE workspace_id = %(w)s AND document_id = %(d)s "
                "AND id NOT IN (SELECT id FROM document_versions "
                "WHERE workspace_id = %(w)s AND document_id = %(d)s "
                "ORDER BY created_at DESC, id DESC LIMIT %(keep)s)",
                {"w": workspace, "d": version.document_id, "keep": keep},
            )

        self._run(work)

    def list_versions(self, workspace: str, document_id: str) -> list[VersionMeta]:
        def work(conn: psycopg.Connection) -> list[VersionMeta]:
            rows: list[tuple[str, str, str, int, datetime]] = conn.execute(
                "SELECT id, document_id, label, length(source), created_at FROM document_versions "
                "WHERE workspace_id = %s AND document_id = %s ORDER BY created_at DESC, id DESC",
                (workspace, document_id),
            ).fetchall()
            return [VersionMeta(*row) for row in rows]

        return self._run(work)

    def get_version(self, workspace: str, document_id: str, version_id: str) -> Version | None:
        def work(conn: psycopg.Connection) -> Version | None:
            row = conn.execute(
                "SELECT id, document_id, label, source, created_at FROM document_versions "
                "WHERE workspace_id = %s AND document_id = %s AND id = %s",
                (workspace, document_id, version_id),
            ).fetchone()
            return Version(*row) if row else None

        return self._run(work)

    def status(self) -> StorageStatus:
        try:
            self._run(lambda conn: conn.execute("SELECT 1"))
        except StorageUnavailable:
            return StorageStatus(mode="degraded")
        return StorageStatus(mode="postgres")

    def sync(self) -> StorageStatus:
        return self.status()
