"""Plain value objects shared by every store. No I/O and no third-party imports."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Literal


class StorageUnavailable(Exception):
    """The durable store cannot be reached right now."""


@dataclass(frozen=True, slots=True)
class Project:
    id: str
    name: str
    created_at: datetime
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class Document:
    id: str
    project_id: str
    name: str
    source: str
    created_at: datetime
    updated_at: datetime

    def meta(self) -> DocumentMeta:
        return DocumentMeta(self.id, self.project_id, self.name, len(self.source), self.updated_at)


@dataclass(frozen=True, slots=True)
class DocumentMeta:
    """A document without its source: enough to draw the file tree."""

    id: str
    project_id: str
    name: str
    size: int
    updated_at: datetime


@dataclass(frozen=True, slots=True)
class Version:
    id: str
    document_id: str
    label: str
    source: str
    created_at: datetime

    def meta(self) -> VersionMeta:
        return VersionMeta(self.id, self.document_id, self.label, len(self.source), self.created_at)


@dataclass(frozen=True, slots=True)
class VersionMeta:
    id: str
    document_id: str
    label: str
    size: int
    created_at: datetime


@dataclass(frozen=True, slots=True)
class ProjectTree:
    project: Project
    documents: tuple[DocumentMeta, ...]


@dataclass(frozen=True, slots=True)
class Usage:
    """What a workspace already stores; used to enforce limits."""

    projects: int
    documents: int
    chars: int


@dataclass(frozen=True, slots=True)
class StorageStatus:
    """``memory``: volatile. ``postgres``: durable. ``degraded``: Postgres is down."""

    mode: Literal["memory", "postgres", "degraded"]
    pending: int = 0
