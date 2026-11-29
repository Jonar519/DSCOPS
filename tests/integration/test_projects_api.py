"""HTTP behaviour of the workspace routes (memory store)."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from dscops.app.projects import ProjectService
from dscops.interfaces.api.app import app
from dscops.interfaces.api.projects import get_service
from dscops.storage import MemoryStore

HEADERS = {"X-Workspace-Id": "a" * 32}


@pytest.fixture
def client() -> Iterator[TestClient]:
    service = ProjectService(MemoryStore())
    app.dependency_overrides[get_service] = lambda: service
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_workspace_requires_a_valid_id(client: TestClient) -> None:
    assert client.get("/v1/workspace").status_code == 422
    assert client.get("/v1/workspace", headers={"X-Workspace-Id": "short"}).status_code == 422
    assert (
        client.get("/v1/workspace", headers={"X-Workspace-Id": "x" * 22 + "!"}).status_code == 422
    )


def test_project_document_and_history_flow(client: TestClient) -> None:
    empty = client.get("/v1/workspace", headers=HEADERS).json()
    assert empty["projects"] == []
    assert empty["storage"] == {"mode": "memory", "durable": False, "pending": 0}
    assert empty["limits"]["source_chars"] == 100_000

    project = client.post("/v1/projects", json={"name": "Infra"}, headers=HEADERS).json()
    base = f"/v1/projects/{project['id']}/documents"
    doc = client.post(base, json={"name": "app", "source": "# uno"}, headers=HEADERS).json()
    assert doc["name"] == "app.dscops"

    patched = client.patch(f"{base}/{doc['id']}", json={"source": "# dos"}, headers=HEADERS)
    assert patched.json()["source"] == "# dos"

    snap = client.post(f"{base}/{doc['id']}/versions", json={"label": "compile"}, headers=HEADERS)
    assert snap.json()["created"] is True
    again = client.post(f"{base}/{doc['id']}/versions", json={}, headers=HEADERS)
    assert again.json() == {"created": False, "version": None}

    versions = client.get(f"{base}/{doc['id']}/versions", headers=HEADERS).json()
    detail = client.get(f"{base}/{doc['id']}/versions/{versions[0]['id']}", headers=HEADERS).json()
    assert detail["source"] == "# dos"

    tree = client.get("/v1/workspace", headers=HEADERS).json()["projects"]
    assert tree[0]["documents"][0] == {
        "id": doc["id"],
        "project_id": project["id"],
        "name": "app.dscops",
        "size": 5,
        "updated_at": patched.json()["updated_at"],
    }

    assert client.delete(f"{base}/{doc['id']}", headers=HEADERS).status_code == 204
    assert client.delete(f"/v1/projects/{project['id']}", headers=HEADERS).status_code == 204


def test_errors_map_to_status_codes(client: TestClient) -> None:
    assert client.get("/v1/projects/nope/documents/x", headers=HEADERS).status_code == 404
    assert client.post("/v1/projects", json={"name": "a/b"}, headers=HEADERS).status_code == 422
    assert (
        client.post("/v1/projects", json={"name": "ok", "extra": 1}, headers=HEADERS).status_code
        == 422
    )


def test_other_workspaces_cannot_see_or_touch_a_project(client: TestClient) -> None:
    project = client.post("/v1/projects", json={"name": "Mío"}, headers=HEADERS).json()
    intruder = {"X-Workspace-Id": "b" * 32}
    assert client.get("/v1/workspace", headers=intruder).json()["projects"] == []
    assert client.delete(f"/v1/projects/{project['id']}", headers=intruder).status_code == 404


def test_storage_endpoints(client: TestClient) -> None:
    assert client.get("/v1/storage").json()["mode"] == "memory"
    assert client.post("/v1/storage/sync").json()["pending"] == 0
