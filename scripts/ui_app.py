"""Test-only ASGI entry point for reproducible visual dates."""
import os
from datetime import datetime, timezone

from tracker import main, service
from tracker.db import engine

if os.environ.get("UI_REVIEW_ISOLATED") != "1" or engine.dialect.name != "sqlite":
    raise RuntimeError("The UI review application requires the isolated SQLite launcher.")

if os.environ.get("UI_REVIEW_FIXED_CLOCK") == "1":
    def visual_now():
        return datetime(2027, 6, 1, 12, tzinfo=timezone.utc)

    main.now = service.now = visual_now

app = main.app
