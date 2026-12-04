"""Populate a new, isolated SQLite database for UI evaluation."""
import os
from datetime import date, datetime, timedelta, timezone

from tracker.db import Session, engine
from tracker.models import Audit, Board, BoardAdditionalType, ParentSystem, Person, Program, Review, ReviewAssignment
from tracker.schema import LEVELS, REVIEWS, STATES, TYPES

PROFILES = {"empty": 0, "small": 10, "typical": 100, "large": 500, "stress": 2000}
STAMP = datetime(2027, 6, 1, 12, tzinfo=timezone.utc)
ANCHOR = date(2027, 6, 15)


def seed(profile):
    if (os.environ.get("UI_REVIEW_ISOLATED") != "1" or os.environ.get("APP_ENV") != "development"
            or os.environ.get("DEV_AUTH") != "1" or engine.dialect.name != "sqlite"):
        raise RuntimeError("Use the isolated UI review launcher to seed data.")
    with Session.begin() as db:
        people = [
            Person(username=username, display_name=name, email=f"{username}@example.test", admin=index == 0)
            for index, (username, name) in enumerate([
                ("demo.admin", "Demo Admin"), ("maya.chen", "Maya Chen"), ("alex.morgan", "Alex Morgan"),
                ("jordan.lee", "Jordan Lee"), ("taylor.ellis", "Taylor Ellis"), ("avery.kim", "Avery Kim"),
            ])
        ]
        extra_directory = [
            Person(username=f"synthetic.engineer.{index:04}", display_name=f"Synthetic Engineer {index:04}",
                   email=f"engineer.{index:04}@example.test", admin=False)
            for index in range(1, 2001)
        ] if profile == "stress" else []
        db.add_all(people + extra_directory)
        db.flush()
        count = PROFILES[profile]
        if not count:
            return
        programs = [Program(name=f"Synthetic {name}", managers=[people[2]], deputies=[people[3]])
                    for name in ("Atlas", "Horizon", "Meridian", "Pioneer", "Traverse")]
        db.add_all(programs)
        db.flush()
        for index in range(count):
            identifier = f"SRC{index + 10000:05}"
            staff = extra_directory[index] if extra_directory else people[index % len(people)]
            board = Board(
                identifier=identifier, base=identifier,
                board_name=("Wideband Digital Receiver for Integration and Environmental Qualification"
                            if index == 0 else None if index % 6 == 0 else f"Synthetic Receiver {index + 1:04}"),
                active=index % 7 != 6, board_type=TYPES[index % len(TYPES)],
                schematic_ri_id=staff.id,
                layout_ri_id=people[(index + 1) % len(people)].id if index % 3 else None,
                board_ris=people[1:5] if index % 4 == 0 else people[2:3],
                programs=([programs[index % len(programs)], programs[(index + 1) % len(programs)]]
                          if index % 5 == 0 else [programs[index % len(programs)]]),
                complexity=LEVELS[index % len(LEVELS)], maturity=index % 4 + 1,
                components_status=("Not Started", "In Progress", "Complete")[index % 3],
                aras_board_url="https://documentation.example.test/boards" if index % 2 else None,
                notes=("Synthetic integration notes. " * 40).strip() if index % 8 == 0 else None,
                created_at=STAMP, updated_at=STAMP, created_by=people[0].id, updated_by=people[0].id,
            )
            if index % 5 == 0:
                board.additional_types = [BoardAdditionalType(board_type=TYPES[(index + 1) % len(TYPES)])]
            if index % 8 == 0:
                board.parents = [ParentSystem(name="Synthetic assembly", quantity=2)]
            board.reviews = [
                Review(kind=kind, state=STATES[(index + offset) % len(STATES)],
                       date=None if index % 13 == 12 else ANCHOR + timedelta(days=(index % 24) + offset // 3),
                       assignments=[ReviewAssignment(reviewer_id=people[1].id, allocation_status="Allocated",
                                                     created_at=STAMP, updated_at=STAMP)] if offset == 0 else [])
                for offset, kind in enumerate(REVIEWS)
            ]
            db.add(board)
            if index < 10:
                db.flush()
                db.add(Audit(timestamp=STAMP, actor_id=people[0].id, username=people[0].username,
                             entity="board", entity_id=board.id, board_id=board.id, board_label=identifier,
                             action="create", field="identifier", value=identifier))


if __name__ == "__main__":
    import sys

    seed(sys.argv[1])
