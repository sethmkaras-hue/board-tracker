from alembic import command
from fastapi.testclient import TestClient

from conftest import login
from test_workflows import create, edit
from tracker.main import app


def test_program_permissions_status_audit_and_creator_backfill(client, migrated_database):
    creator = login(client, "creator")
    with TestClient(app) as manager, TestClient(app) as stranger:
        manager_id = login(manager, "manager")["id"]
        stranger_id = login(stranger, "stranger")["id"]
        row = client.post("/api/programs", json={"name": "Original", "manager_ids": [manager_id]}).json()
        path = f"/api/programs/{row['id']}"
        assert row["active"] and row["created_by"] == creator["id"]
        command.downgrade(migrated_database, "b738fe62d413")
        command.upgrade(migrated_database, "head")
        assert client.get(path).json()["created_by"] == creator["id"]
        assert edit(stranger, path, {"name": "Unauthorized"}, {"name": "Original"}).status_code == 403
        assert edit(stranger, path, {"active": False}, {"active": True}).status_code == 403
        assert edit(stranger, path, {"manager_ids": [stranger_id]}, {"manager_ids": [manager_id]}).status_code == 403
        assert edit(manager, path, {"active": False, "name": "Managed"},
                    {"active": True, "name": "Original"}).status_code == 200
        assert client.get("/api/programs?active=true").json() == []
        assert client.get("/api/programs?active=false").json()[0]["name"] == "Managed"
        assert edit(client, path, {"name": "Creator update"}, {"name": "Managed"}).status_code == 200
        events = client.get(f"/api/activity?program_id={row['id']}").json()["items"]
        assert any(item["field"] == "active" and item["value"] is False for item in events)


def test_board_sort_relationships_and_levels(client):
    actor = login(client, "zulu")
    with TestClient(app) as other:
        alpha = login(other, "alpha")
    program = client.post("/api/programs", json={"name": "Alpha program"}).json()
    z = create(client, actor, "SRC10001", board_ri_ids=[actor["id"]], complexity="Medium")
    a = create(client, alpha, "SRC10002", board_ri_ids=[alpha["id"]], complexity="Low", program_ids=[program["id"]])
    for key in ("schematic_ri_id", "board_ri_ids", "programs", "complexity"):
        boards = client.get("/api/boards", params={"sort":key}).json()["items"]
        assert [row["id"] for row in boards] == [a["id"], z["id"]]
    assert client.get("/api/boards?sort=next_review").status_code == 200


def test_schedule_active_program_scope_without_duplicate_boards(client):
    actor = login(client)
    active = client.post("/api/programs", json={"name": "Active program"}).json()
    inactive = client.post("/api/programs", json={"name": "Inactive program", "active": False}).json()
    a = create(client, actor, "SRC10001", program_ids=[inactive["id"], active["id"]])
    b = create(client, actor, "SRC10002", program_ids=[inactive["id"]])
    c = create(client, actor, "SRC10003")
    data = client.get("/api/schedule").json()["boards"]
    assert [row["id"] for row in data] == [a["id"], c["id"]]
    assert [program["id"] for program in data[0]["programs"]] == [active["id"]]
    assert client.get("/api/schedule", params={"program_ids":inactive["id"]}).json()["boards"] == []
    assert [row["id"] for row in client.get("/api/schedule?include_inactive_programs=true").json()["boards"]] == [
        a["id"], b["id"], c["id"],
    ]


def test_reschedule_manual_start_and_reject_stale_or_invalid_changes(client):
    from tracker.schema import REVIEWS

    actor = login(client)
    board = create(client, actor)
    path = f"/api/boards/{board['id']}/reviews/{REVIEWS[0]}"
    previous = {"date": "2025-05-15", "review_start_date": None}
    moved = {"date": "2025-05-18", "review_start_date": "2025-05-11"}
    assert edit(client, path, moved, previous, method="PUT").status_code == 200
    assert edit(client, path, {"date":"2025-05-19"}, previous, method="PUT").status_code == 409
    assert edit(client, path, {"date":"2025-05-10"}, moved, method="PUT").status_code == 422
    events = client.get(f"/api/activity?board_id={board['id']}").json()["items"]
    assert any(event["field"] == f"{REVIEWS[0]}.date" and event["value"] == moved["date"] for event in events)
    assert any(event["field"] == f"{REVIEWS[0]}.review_start_date" and event["value"] == moved["review_start_date"] for event in events)
