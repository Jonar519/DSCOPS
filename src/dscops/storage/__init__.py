"""Persistence for projects and documents.

Two modes, chosen by the environment: volatile memory (default) or PostgreSQL with a
memory fallback when ``DSCOPS_DATABASE_URL`` / ``DATABASE_URL`` is set.
"""

from __future__ import annotations

import os
from functools import lru_cache

from dscops.storage.base import ProjectStore
from dscops.storage.hybrid import HybridStore
from dscops.storage.memory import MemoryStore
from dscops.storage.models import StorageStatus, StorageUnavailable


def build_store(database_url: str | None) -> ProjectStore:
    if not database_url:
        return MemoryStore()
    from dscops.storage.postgres import (
        PostgresStore,  # imported lazily: memory mode needs no driver
    )

    return HybridStore(primary=PostgresStore(database_url), cache=MemoryStore())


@lru_cache(maxsize=1)
def get_store() -> ProjectStore:
    return build_store(os.environ.get("DSCOPS_DATABASE_URL") or os.environ.get("DATABASE_URL"))


__all__ = [
    "HybridStore",
    "MemoryStore",
    "ProjectStore",
    "StorageStatus",
    "StorageUnavailable",
    "build_store",
    "get_store",
]
