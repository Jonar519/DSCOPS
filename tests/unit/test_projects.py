"""Use cases: names, limits and history rules, independent of any store or HTTP."""

from __future__ import annotations

import itertools

import pytest

from dscops.app import projects as projects_module
from dscops.app.projects import (
    InvalidInputError,
    LimitReachedError,
    NotFoundError,
    ProjectService,
)
from dscops.storage import MemoryStore

WS = "w" * 32


@pytest.fixture
def service() -> ProjectService:
    counter = itertools.count()
    return ProjectService(MemoryStore(), new_id=lambda: f"id{next(counter)}")


def test_document_names_get_the_extension_and_must_be_unique(service: ProjectService) -> None:
    project = service.create_project(WS, "  Mi proyecto ")
    assert project.name == "Mi proyecto"
    doc = service.create_document(WS, project.id, "api", "")
    assert doc.name == "api.dscops"
    with pytest.raises(InvalidInputError):
        service.create_document(WS, project.id, "API.dscops", "")


@pytest.mark.parametrize("name", ["", "   ", "a/b", "a\\b", "a\nb", "x" * 65])
def test_invalid_names_are_rejected(service: ProjectService, name: str) -> None:
    with pytest.raises(InvalidInputError):
        service.create_project(WS, name)


def test_unknown_ids_are_not_found(service: ProjectService) -> None:
    with pytest.raises(NotFoundError):
        service.create_document(WS, "nope", "a", "")
    project = service.create_project(WS, "p")
    with pytest.raises(NotFoundError):
        service.get_document(WS, project.id, "nope")
    other = service.create_project(WS, "otro")
    doc = service.create_document(WS, project.id, "a", "")
    with pytest.raises(NotFoundError):  # right document id, wrong project
        service.get_document(WS, other.id, doc.id)


def test_project_and_document_limits(
    service: ProjectService, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(projects_module, "MAX_PROJECTS", 2)
    monkeypatch.setattr(projects_module, "MAX_DOCUMENTS_PER_PROJECT", 1)
    first = service.create_project(WS, "a")
    service.create_project(WS, "b")
    with pytest.raises(LimitReachedError):
        service.create_project(WS, "c")
    service.create_document(WS, first.id, "x", "")
    with pytest.raises(LimitReachedError):
        service.create_document(WS, first.id, "y", "")


def test_workspace_size_limit_counts_replaced_text(
    service: ProjectService, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(projects_module, "MAX_WORKSPACE_CHARS", 10)
    project = service.create_project(WS, "p")
    doc = service.create_document(WS, project.id, "a", "123456")
    with pytest.raises(LimitReachedError):
        service.create_document(WS, project.id, "b", "12345")
    # Replacing the same document does not count its old text twice.
    assert service.update_document(WS, project.id, doc.id, source="1234567890").source


def test_rename_and_update_keep_other_fields(service: ProjectService) -> None:
    project = service.create_project(WS, "p")
    doc = service.create_document(WS, project.id, "a", "uno")
    renamed = service.update_document(WS, project.id, doc.id, name="b")
    assert (renamed.name, renamed.source) == ("b.dscops", "uno")
    edited = service.update_document(WS, project.id, doc.id, source="dos")
    assert (edited.name, edited.source) == ("b.dscops", "dos")
    assert service.rename_project(WS, project.id, "q").name == "q"


def test_history_skips_unchanged_content_and_is_capped(
    service: ProjectService, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(projects_module, "MAX_VERSIONS_PER_DOCUMENT", 2)
    project = service.create_project(WS, "p")
    doc = service.create_document(WS, project.id, "a", "v1")

    first = service.snapshot_version(WS, project.id, doc.id, "compile")
    assert first is not None
    assert service.snapshot_version(WS, project.id, doc.id, "compile") is None  # unchanged

    for text in ("v2", "v3"):
        service.update_document(WS, project.id, doc.id, source=text)
        service.snapshot_version(WS, project.id, doc.id, "compile")
    versions = service.list_versions(WS, project.id, doc.id)
    assert len(versions) == 2
    assert service.get_version(WS, project.id, doc.id, versions[0].id).source == "v3"
    with pytest.raises(NotFoundError):
        service.get_version(WS, project.id, doc.id, "nope")


def test_deleting_a_project_deletes_its_documents(service: ProjectService) -> None:
    project = service.create_project(WS, "p")
    doc = service.create_document(WS, project.id, "a", "x")
    service.delete_project(WS, project.id)
    assert service.tree(WS) == []
    with pytest.raises(NotFoundError):
        service.get_document(WS, project.id, doc.id)
    with pytest.raises(NotFoundError):
        service.delete_project(WS, project.id)


def test_project_names_are_unique_ignoring_case(service: ProjectService) -> None:
    first = service.create_project(WS, "Infra")
    with pytest.raises(InvalidInputError):
        service.create_project(WS, "infra")
    other = service.create_project(WS, "Otro")
    with pytest.raises(InvalidInputError):
        service.rename_project(WS, other.id, "INFRA")
    # Renaming a project to its own name (different case) is allowed.
    assert service.rename_project(WS, first.id, "INFRA").name == "INFRA"
