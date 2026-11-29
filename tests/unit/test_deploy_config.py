"""Guards for the single-project Vercel deployment (Vercel Services).

Rules checked here come from the Vercel docs: in services mode `functions`, `framework` and the
build/install keys are invalid at the top level, services are private until a top-level rewrite
targets them, and each service `root` must exist relative to vercel.json.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
CONFIG = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))

INVALID_AT_TOP_LEVEL = {
    "functions",
    "framework",
    "buildCommand",
    "installCommand",
    "devCommand",
    "ignoreCommand",
    "outputDirectory",
}


def test_services_mode_has_no_build_keys_at_the_top_level() -> None:
    assert "services" in CONFIG
    assert INVALID_AT_TOP_LEVEL.isdisjoint(CONFIG)


def test_service_names_follow_vercel_rules() -> None:
    import re

    for name in CONFIG["services"]:
        assert re.fullmatch(r"[a-z]([a-z_-]*[a-z])?", name)
        assert len(name) <= 64


def test_every_service_root_exists() -> None:
    for service in CONFIG["services"].values():
        assert (ROOT / service["root"]).is_dir()


def test_python_entrypoint_resolves_to_an_asgi_app() -> None:
    module, _, attribute = CONFIG["services"]["api"]["entrypoint"].partition(":")
    assert attribute == "app"
    assert (ROOT / (module.replace(".", "/") + ".py")).is_file()


def test_services_are_public_only_through_rewrites() -> None:
    rewrites = CONFIG["rewrites"]
    targets = [r["destination"]["service"] for r in rewrites]
    assert set(targets) == set(CONFIG["services"])
    # The catch-all goes last or it would swallow /api, /docs and /openapi.json.
    assert rewrites[-1] == {"source": "/(.*)", "destination": {"service": "web"}}


def test_api_prefix_is_stripped_before_fastapi_routes_it() -> None:
    routes = CONFIG["services"]["api"]["routes"]
    assert routes == [
        {
            "src": "/api/(.*)",
            "transforms": [{"type": "request.path", "op": "set", "args": "/$1"}],
        }
    ]


@pytest.mark.parametrize("path", ["/docs", "/openapi.json", "/api/(.*)"])
def test_public_api_paths_reach_the_api_service(path: str) -> None:
    assert any(
        r["source"] == path and r["destination"]["service"] == "api" for r in CONFIG["rewrites"]
    )


def test_vercelignore_does_not_hide_either_service() -> None:
    ignored = {
        line.strip().rstrip("/")
        for line in (ROOT / ".vercelignore").read_text().splitlines()
        if line.strip() and not line.startswith("#")
    }
    assert not ignored & {"web", "src", "api", "pyproject.toml", "uv.lock"}


def test_pinned_python_matches_the_project() -> None:
    assert (ROOT / ".python-version").read_text().strip() == "3.12"
    assert 'requires-python = ">=3.12"' in (ROOT / "pyproject.toml").read_text()


def test_frontend_lockfile_exists_for_reproducible_installs() -> None:
    assert (ROOT / "web" / "package-lock.json").is_file()
