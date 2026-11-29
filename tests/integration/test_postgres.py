"""PostgreSQL specifics: migrations and failure behaviour. The contract lives in test_storage."""

from __future__ import annotations

import os

import psycopg
import pytest

from dscops.storage import StorageUnavailable
from dscops.storage.postgres import PostgresStore, migrate

POSTGRES_URL = os.environ.get("DSCOPS_TEST_DATABASE_URL")


def test_unreachable_database_is_unavailable_and_never_leaks_credentials() -> None:
    store = PostgresStore("postgresql://user:hunter2@127.0.0.1:1/db", connect_timeout=0.3)
    with pytest.raises(StorageUnavailable) as error:
        store.snapshot("w" * 32)
    assert "hunter2" not in str(error.value)
    assert store.status().mode == "degraded"
    store.close()


@pytest.mark.skipif(not POSTGRES_URL, reason="define DSCOPS_TEST_DATABASE_URL")
def test_migrations_are_idempotent() -> None:
    assert POSTGRES_URL is not None
    with psycopg.connect(POSTGRES_URL) as conn:
        migrate(conn)
        assert migrate(conn) == []  # second run applies nothing
        versions = [r[0] for r in conn.execute("SELECT version FROM schema_migrations ORDER BY 1")]
    assert versions[0] == "001_init"
