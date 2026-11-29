"""Store contract: the same behaviour for memory, hybrid and (when configured) PostgreSQL."""

from __future__ import annotations

import os
import uuid
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta

import pytest

from dscops.storage import HybridStore, MemoryStore, ProjectStore, StorageUnavailable
from dscops.storage.models import Document, Project, Version

POSTGRES_URL = os.environ.get("DSCOPS_TEST_DATABASE_URL")
T0 = datetime(2026, 1, 1, tzinfo=UTC)


@pytest.fixture(params=["memory", "hybrid", "postgres"])
def store(request: pytest.FixtureRequest) -> Iterator[ProjectStore]:
    if request.param == "memory":
        yield MemoryStore()
    elif request.param == "hybrid":
        yield HybridStore(primary=MemoryStore(), cache=MemoryStore())
    else:
        if not POSTGRES_URL:
            pytest.skip("define DSCOPS_TEST_DATABASE_URL para probar PostgreSQL")
        from dscops.storage.postgres import PostgresStore

        postgres = PostgresStore(POSTGRES_URL)
        yield postgres
        postgres.close()


@pytest.fixture
def ws() -> str:
    return uuid.uuid4().hex  # each test gets its own workspace: no cleanup needed


def _project(pid: str = "p1", name: str = "Proyecto", offset: int = 0) -> Project:
    moment = T0 + timedelta(seconds=offset)
    return Project(pid, name, moment, moment)


def _document(did: str = "d1", pid: str = "p1", source: str = "x", offset: int = 0) -> Document:
    moment = T0 + timedelta(seconds=offset)
    return Document(did, pid, f"{did}.dscops", source, moment, moment)


def test_snapshot_groups_documents_by_project_in_creation_order(
    store: ProjectStore, ws: str
) -> None:
    store.save_project(ws, _project("p2", "Segundo", offset=2))
    store.save_project(ws, _project("p1", "Primero", offset=1))
    store.save_document(ws, _document("d2", "p1", "abcd", offset=2))
    store.save_document(ws, _document("d1", "p1", "ab", offset=1))

    tree = store.snapshot(ws)
    assert [t.project.id for t in tree] == ["p1", "p2"]
    assert [(d.id, d.size) for d in tree[0].documents] == [("d1", 2), ("d2", 4)]
    assert tree[1].documents == ()


def test_workspaces_are_isolated(store: ProjectStore, ws: str) -> None:
    store.save_project(ws, _project())
    other = uuid.uuid4().hex
    assert store.snapshot(other) == []
    assert store.get_project(other, "p1") is None
    assert store.delete_project(other, "p1") is False


def test_save_is_an_upsert(store: ProjectStore, ws: str) -> None:
    store.save_project(ws, _project(name="A"))
    store.save_project(ws, _project(name="B"))
    store.save_document(ws, _document(source="uno"))
    store.save_document(ws, _document(source="dos"))
    assert store.get_project(ws, "p1").name == "B"  # type: ignore[union-attr]
    assert store.get_document(ws, "d1").source == "dos"  # type: ignore[union-attr]
    assert len(store.snapshot(ws)) == 1


def test_deleting_a_project_removes_documents_and_versions(store: ProjectStore, ws: str) -> None:
    store.save_project(ws, _project())
    store.save_document(ws, _document())
    store.add_version(ws, Version("v1", "d1", "manual", "x", T0), keep=5)

    assert store.delete_project(ws, "p1") is True
    assert store.get_document(ws, "d1") is None
    assert store.list_versions(ws, "d1") == []
    assert store.usage(ws).chars == 0
    assert store.delete_project(ws, "p1") is False


def test_versions_are_newest_first_and_trimmed(store: ProjectStore, ws: str) -> None:
    store.save_project(ws, _project())
    store.save_document(ws, _document())
    for index in range(4):
        version = Version(
            f"v{index}", "d1", f"n{index}", f"src{index}", T0 + timedelta(seconds=index)
        )
        store.add_version(ws, version, keep=3)

    assert [v.id for v in store.list_versions(ws, "d1")] == ["v3", "v2", "v1"]
    assert store.get_version(ws, "d1", "v0") is None
    fetched = store.get_version(ws, "d1", "v2")
    assert fetched is not None
    assert fetched.source == "src2"


def test_usage_counts_documents_and_versions(store: ProjectStore, ws: str) -> None:
    store.save_project(ws, _project())
    store.save_document(ws, _document(source="12345"))
    store.add_version(ws, Version("v1", "d1", "m", "123", T0), keep=5)
    usage = store.usage(ws)
    assert (usage.projects, usage.documents, usage.chars) == (1, 1, 8)


def test_memory_store_evicts_the_least_recently_used_workspace() -> None:
    store = MemoryStore(max_workspaces=2)
    for name in ("a", "b"):
        store.save_project(name, _project())
    store.snapshot("a")  # touching "a" makes "b" the oldest
    store.save_project("c", _project())
    assert store.get_project("b", "p1") is None
    assert store.get_project("a", "p1") is not None


class _FlakyStore(MemoryStore):
    """A durable store that can be switched off."""

    def __init__(self) -> None:
        super().__init__()
        self.down = False

    def _guard(self) -> None:
        if self.down:
            raise StorageUnavailable("down")

    def snapshot(self, workspace: str):  # type: ignore[no-untyped-def]
        self._guard()
        return super().snapshot(workspace)

    def save_project(self, workspace: str, project: Project) -> None:
        self._guard()
        super().save_project(workspace, project)

    def save_document(self, workspace: str, document: Document) -> None:
        self._guard()
        super().save_document(workspace, document)

    def delete_document(self, workspace: str, document_id: str) -> bool:
        self._guard()
        return super().delete_document(workspace, document_id)


def test_hybrid_queues_writes_while_down_and_replays_them_in_order(ws: str) -> None:
    primary = _FlakyStore()
    hybrid = HybridStore(primary=primary, cache=MemoryStore())
    hybrid.save_project(ws, _project())
    assert hybrid.status().mode == "postgres"

    primary.down = True
    hybrid.save_document(ws, _document(source="offline"))
    hybrid.save_document(ws, _document("d2", source="otro", offset=1))
    hybrid.delete_document(ws, "d2")
    assert (hybrid.status().mode, hybrid.status().pending) == ("degraded", 3)
    assert hybrid.get_document(ws, "d1").source == "offline"  # type: ignore[union-attr]

    assert hybrid.sync().pending == 3  # still down: nothing is lost
    primary.down = False
    status = hybrid.sync()
    assert (status.mode, status.pending) == ("postgres", 0)
    assert primary.get_document(ws, "d1").source == "offline"  # type: ignore[union-attr]
    assert primary.get_document(ws, "d2") is None  # the delete replayed after the create


def test_hybrid_recovers_on_its_own_with_the_next_call(ws: str) -> None:
    primary = _FlakyStore()
    hybrid = HybridStore(primary=primary, cache=MemoryStore())
    primary.down = True
    hybrid.save_project(ws, _project())
    primary.down = False
    hybrid.snapshot(ws)
    assert hybrid.status().pending == 0
    assert primary.get_project(ws, "p1") is not None
