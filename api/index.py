"""Vercel entrypoint: only exposes the FastAPI app; all logic lives in src/dscops."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

from dscops.interfaces.api.app import app  # noqa: E402

__all__ = ["app"]
