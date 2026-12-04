import csv
from datetime import date, timedelta
from io import BytesIO, StringIO

from alembic import command
from openpyxl import load_workbook
from sqlalchemy import text

from conftest import login
from test_workflows import board_payload, create, edit
from tracker import service
from tracker.db import Session, engine, now
from tracker.models import Audit
from tracker.schema import REVIEWS


def test_board_metadata_search_filters_audit_and_exports(client):
    actor = login(client, "admin")
    payload = board_payload(actor)
    payload.update(board_name="  Digital Receiver  ", board_types=["RF", "Digital", "RF"],
                   unit_test_procedure_url="https://procedures.corp.example/board",
                   aras_export_url="https://legacy.corp.example/classification")
    result = client.post("/api/boards", json=payload)
    assert result.status_code == 201, result.text
    board = result.json()
    path = f"/api/boards/{board['id']}"
    assert board["board_name"] == "Digital Receiver"
    assert board["board_types"] == ["Digital", "RF"]
    assert board["export_classification_complete"] is False
    assert client.get("/api/boards", params={"q": "RECeiver", "board_type": "RF"}).json()["total"] == 1
    assert client.get("/api/boards", params={"q": board["identifier"]}).json()["total"] == 1
    assert client.get("/api/dashboard").json()["types"] == {"Digital": 1, "RF": 1}
    assert client.get("/api/dashboard").json()["chart_board_count"] == 1

    assert edit(client, path, {"unit_test_procedure_url": "javascript:alert(1)"}, {}, overwrite=True).status_code == 422
    assert edit(client, path, {"unit_test_procedure_url": "https://user:pass@host"}, {}, overwrite=True).status_code == 422
    assert edit(client, path, {"board_name": "x" * 129}, {}, overwrite=True).status_code == 422

    updated = edit(client, path, {"export_classification_complete": True, "board_types": ["RF", "Power"]},
                   {"export_classification_complete": False, "board_types": board["board_types"]}).json()
    assert updated["board_types"] == ["Power", "RF"]
    unchanged_legacy = edit(client, path, {"board_type": updated["board_type"]},
                           {"board_type": updated["board_type"]}).json()
    assert unchanged_legacy["board_types"] == ["Power", "RF"]
    assert updated["aras_export_url"] == board["aras_export_url"]
    assert updated["reviews"] == sorted(board["reviews"], key=lambda item: item["kind"])
    assert client.get("/api/boards?export_classification_complete=true").json()["total"] == 1
    assert client.get("/api/boards?export_classification_complete=false").json()["total"] == 0

    result = client.get("/api/export/boards?fmt=csv")
    exported = next(csv.DictReader(StringIO(result.content.decode("utf-8-sig"))))
    assert exported["board_name"] == board["board_name"]
    assert exported["board_types"] == '["Power", "RF"]'
    assert exported["export_classification_complete"] == "True"
    assert exported["unit_test_procedure_url"] == board["unit_test_procedure_url"]
    assert exported[f"{REVIEWS[0]} status"] == "Not Started"
    workbook = load_workbook(BytesIO(client.get("/api/export/boards?fmt=xlsx").content))
    headers, row = list(workbook["Boards"].values)
    test_link = workbook["Boards"].cell(2, headers.index("unit_test_procedure_url") + 1)
    assert test_link.hyperlink.target == board["unit_test_procedure_url"]
    assert row[headers.index("export_classification_complete")] is True

    cleared = edit(client, path, {"board_name": "  ", "unit_test_procedure_url": None},
                   {"board_name": board["board_name"], "unit_test_procedure_url": board["unit_test_procedure_url"]}).json()
    assert cleared["board_name"] is None and cleared["unit_test_procedure_url"] is None
    audit = client.get(f"/api/activity?board_id={board['id']}").json()["items"]
    assert any(event["field"] == "board_name" and event["action"] == "update" and event["value"] is None for event in audit)
    assert any(event["field"] == "export_classification_complete" and event["value"] is True for event in audit)


def test_active_dashboard_scope_and_attention_independence(client, monkeypatch):
    person = login(client, "admin", grant=True)
    program = client.post("/api/programs", json={"name": "Scope"}).json()
    params = {"program_ids": [program["id"]]}
    old = create(client, person, "SRC00601", board_type="RF", **params)
    recent = create(client, person, "SRC00602", board_type="Digital", **params)
    create(client, person, "SRC00603", active=False, board_type="Power", **params)
    deleted = create(client, person, "SRC00604", board_type="Other", **params)
    assert client.post(f"/api/boards/{deleted['id']}/lifecycle", json={"action": "delete"}).status_code == 200

    reference = now() + timedelta(days=31)
    monkeypatch.setattr(service, "now", lambda: reference)
    with Session.begin() as db:
        db.add(Audit(actor_id=person["id"], username=person["username"], entity="board",
                     entity_id=recent["id"], board_id=recent["id"], board_label=recent["identifier"],
                     action="update", field="notes", timestamp=reference-timedelta(days=1)))

    active = client.get("/api/dashboard").json()
    all_boards = client.get("/api/dashboard?include_inactive=true").json()
    assert active["types"] == {"RF": 1, "Digital": 1}
    assert all_boards["types"] == {"RF": 1, "Digital": 1, "Power": 1}
    assert active["reviews"] == {"Not Started": 8}
    assert all_boards["reviews"] == {"Not Started": 12}
    assert active["verification"] == {"Not Started": 2}
    assert all_boards["verification"] == {"Not Started": 3}
    assert {key: active[key] for key in ("active", "inactive", "assigned", "stale")} == (
        {key: all_boards[key] for key in ("active", "inactive", "assigned", "stale")}
    ) == {"active": 2, "inactive": 1, "assigned": 3, "stale": 1}
    attention = client.get("/api/boards?active=true&stale=true").json()
    assert [row["id"] for row in attention["items"]] == [old["id"]]
    assert client.get("/api/boards?active=false&stale=true").json()["total"] == 0
    path = f"/api/programs/{program['id']}"
    assert client.get(path).json()["metrics"]["types"] == active["types"]
    assert client.get(path + "/metrics?include_inactive=true").json()["types"] == all_boards["types"]


def test_next_review_and_review_sort(client):
    actor = login(client)
    tomorrow = (date.today() + timedelta(days=1)).isoformat()
    later = (date.today() + timedelta(days=2)).isoformat()
    a = board_payload(actor, "SRC00601")
    a["reviews"] = {kind: {"date": tomorrow, "state": "Complete"} for kind in REVIEWS}
    a["reviews"][REVIEWS[1]] = {"date": later, "state": "Scheduled"}
    b = board_payload(actor, "SRC00602")
    b["reviews"] = {kind: {"date": tomorrow, "state": "In-Review"} for kind in REVIEWS}
    for payload in (a, b):
        assert client.post("/api/boards", json=payload).status_code == 201
    rows = client.get("/api/boards?sort=next_review_date").json()["items"]
    assert [(row["identifier"], row["next_review"], row["next_review_date"]) for row in rows] == [
        ("SRC00602", REVIEWS[0], tomorrow), ("SRC00601", REVIEWS[1], later),
    ]
    rows = client.get("/api/boards?sort=review_0_state").json()["items"]
    assert [row["identifier"] for row in rows] == ["SRC00602", "SRC00601"]


def test_metadata_migration_preserves_legacy_classification_and_url(client, migrated_database):
    actor = login(client)
    command.downgrade(migrated_database, "4b67d9a2e5f1")
    with engine.begin() as db:
        db.execute(text("""
            INSERT INTO boards (id, identifier, base, active, schematic_ri_id, board_type, aras_export_url,
                                created_at, updated_at, created_by, updated_by)
            VALUES (101, 'SRC00001', 'SRC00001', true, :person, 'RF', 'https://legacy.corp.example/classification',
                    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, :person, :person)
        """), {"person": actor["id"]})
    command.upgrade(migrated_database, "head")
    board = client.get("/api/boards/101").json()
    assert board["board_types"] == ["RF"]
    assert board["board_type"] == "RF"
    assert board["aras_export_url"] == "https://legacy.corp.example/classification"
    assert board["board_name"] is None and board["unit_test_procedure_url"] is None
    assert board["export_classification_complete"] is False
