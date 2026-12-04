import csv
from datetime import datetime, timezone
from io import BytesIO, StringIO

from fastapi.testclient import TestClient
from openpyxl import load_workbook

from conftest import login
from test_workflows import board_payload, create
from tracker import service
from tracker.db import Session
from tracker.main import app
from tracker.models import Review
from tracker.schema import REVIEWS


def test_scope_and_authorization(client):
    assert client.get("/api/schedule").status_code == 401
    assert client.get("/api/export/schedule").status_code == 401
    admin = login(client, "planner", grant=True)
    program = client.post("/api/programs", json={"name": "Coordination"}).json()
    linked = create(client, admin, "SRC10001", program_ids=[program["id"]])
    unassigned = create(client, admin, "SRC10002")
    inactive = create(client, admin, "SRC10003", active=False)
    deleted = create(client, admin, "SRC10004")
    assert client.post(f"/api/boards/{deleted['id']}/lifecycle", json={"action": "delete"}).status_code == 200

    with TestClient(app) as engineer:
        login(engineer, "engineer")
        response = engineer.get("/api/schedule?limit=1&page=99&deleted=true").json()
        assert [board["id"] for board in response["boards"]] == [linked["id"], unassigned["id"]]
        assert response["boards"][1]["programs"] == []
        assert len(response["boards"][0]["reviews"]) == len(REVIEWS)
        assert [board["id"] for board in engineer.get("/api/schedule?active=false").json()["boards"]] == [inactive["id"]]
    assert [board["id"] for board in client.get("/api/schedule?active=all").json()["boards"]] == [
        linked["id"], unassigned["id"], inactive["id"],
    ]


def test_combined_review_filters_and_exports(client, monkeypatch):
    person = login(client)
    monkeypatch.setattr(service, "now", lambda: datetime(2026, 5, 10, tzinfo=timezone.utc))
    program = client.post("/api/programs", json={"name": "Synthetic payload"}).json()
    payload = board_payload(person, "SRC10005")
    payload.update(board_name="Mixed Receiver", board_types=["RF", "Digital"], complexity="High",
                   maturity=3, program_ids=[program["id"]], board_ri_ids=[person["id"]])
    for review in payload["reviews"].values():
        review["date"] = "2026-05-15"
    payload["reviews"][REVIEWS[0]].update(date="2026-05-20", review_start_date="2026-05-02",
                                         state="Scheduled", assignments=[{"reviewer_id": person["id"]}])
    payload["reviews"][REVIEWS[1]].update(date="2026-05-09", state="Working Action Items")
    board = client.post("/api/boards", json=payload).json()
    with Session.begin() as db:
        db.get(Review, board["reviews"][2]["id"]).date = None

    query = [("program_ids", program["id"]), ("identifier", "1000"), ("board_name", "receiver"),
             ("board_type", "RF"), ("complexity", "High"), ("maturity", "3"), ("mine", "true"),
             ("review_kind", REVIEWS[0]), ("review_state", "Scheduled"), ("schedule_from", "2026-05-03"),
             ("schedule_to", "2026-05-03")]
    filtered = client.get("/api/schedule", params=query).json()["boards"]
    assert [item["kind"] for item in filtered[0]["reviews"]] == [REVIEWS[0]]
    assert client.get("/api/schedule", params={"person": person["id"], "role": "reviewer"}).json()["boards"][0]["reviews"] == filtered[0]["reviews"]
    assert client.get("/api/schedule", params={"person": person["id"], "role": "layout"}).json()["boards"] == []
    assert client.get("/api/schedule?metric=overdue").json()["boards"][0]["reviews"][0]["state"] == "Working Action Items"
    assert client.get("/api/schedule?metric=unscheduled").json()["boards"][0]["reviews"][0]["date"] is None
    assert client.get("/api/schedule?schedule_from=2026-05-21&schedule_to=2026-05-01").status_code == 422

    result = client.get("/api/export/schedule", params=query + [("fmt", "csv")])
    record, = list(csv.DictReader(StringIO(result.content.decode("utf-8-sig"))))
    assert (record["board"], record["board_name"], record["meeting_date"], record["start_mode"]) == (
        "SRC10005", "Mixed Receiver", "2026-05-20", "Manual",
    )
    assert "Engineer" in record["reviewers"]
    assert record["range_to"] == "2026-05-03" and record["exported_at"]
    result = client.get("/api/export/schedule", params=query)
    assert load_workbook(BytesIO(result.content)).active.title == "Engineering Schedule"


def test_empty_and_personal_planning_views(client):
    login(client)
    assert client.get("/api/schedule").json()["boards"] == []
    board = client.post("/api/views", json={"name": "Board view", "query": "active=true"}).json()
    configuration = "workspace=schedule&group=reviewer&zoom=week&mode=workload&role=reviewer&collapse=all&mine=true"
    response = client.post("/api/views", json={"name": "My schedule", "query": configuration})
    assert response.status_code == 201
    saved = response.json()
    assert saved["query"] == configuration
    assert client.get("/api/views?workspace=schedule").json() == [saved]
    assert client.get("/api/views").json() == [board]
    with TestClient(app) as other:
        login(other, "other")
        assert other.get("/api/views?workspace=schedule").json() == []
        assert other.delete(f"/api/views/{saved['id']}").status_code == 404
