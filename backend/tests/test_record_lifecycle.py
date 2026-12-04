import csv
from io import BytesIO, StringIO

from fastapi.testclient import TestClient
from openpyxl import load_workbook

from conftest import login
from tracker.main import app
from test_workflows import create, edit


def test_optional_layout_ri_sort_and_exports(client):
    person = login(client, "engineer")
    with TestClient(app) as other:
        zack = login(other, "zack")
        abby = login(other, "abby")
    unassigned = create(client, person, "SRC00101")
    first = create(client, person, "SRC00102", layout_ri_id=zack["id"])
    second = create(client, person, "SRC00103", layout_ri_id=abby["id"])
    assert unassigned["layout_ri_id"] is None

    for sort, expected in (("layout_ri_id", [second, first, unassigned]),
                           ("-layout_ri_id", [first, second, unassigned])):
        rows = client.get("/api/boards", params={"sort": sort}).json()["items"]
        assert [row["id"] for row in rows] == [row["id"] for row in expected]

    cleared = edit(client, f"/api/boards/{second['id']}", {"layout_ri_id": None}, {"layout_ri_id": abby["id"]})
    assert cleared.status_code == 200
    assert cleared.json()["layout_ri_id"] is None
    export = client.get("/api/export/boards?fmt=csv")
    csv_rows = {row["identifier"]: row for row in csv.DictReader(StringIO(export.content.decode("utf-8-sig")))}
    assert csv_rows[first["identifier"]]["layout_ri_id"] == "Zack (zack)"
    assert csv_rows[second["identifier"]]["layout_ri_id"] == ""
    workbook = load_workbook(BytesIO(client.get("/api/export/boards?fmt=xlsx").content))
    headers, *rows = workbook["Boards"].values
    assert [row[headers.index("layout_ri_id")] for row in rows] == [None, "Zack (zack)", None]


def test_soft_deletion_preserves_links_and_audit(client):
    actor = login(client, "admin", grant=True)
    primary = client.post("/api/programs", json={"name": "Primary"}).json()
    alternate = client.post("/api/programs", json={"name": "Alternate"}).json()
    board = create(client, actor, program_ids=[primary["id"]])
    board_path = f"/api/boards/{board['id']}"
    program_path = f"/api/programs/{primary['id']}"
    program_activity = f"/api/activity?program_id={primary['id']}"

    with TestClient(app) as engineer:
        login(engineer)
        for path in (board_path, program_path):
            assert engineer.post(path + "/lifecycle", json={"action": "delete"}).status_code == 403
        assert engineer.get("/api/admin/deleted/programs").status_code == 403

        assert client.post(program_path + "/lifecycle", json={"action": "delete"}).status_code == 200
        assert engineer.get(program_path).status_code == 404
        assert engineer.get(program_activity).status_code == 404
        assert engineer.get("/api/programs").json() == [alternate]
        assert client.get(program_path).json()["association_count"] == 1
        assert client.get(board_path).json()["program_ids"] == []
        assert client.get(f"/api/boards?program_ids={primary['id']}").json()["total"] == 0
        assert client.get("/api/dashboard").json()["programs"] == {}
        assert client.get(program_activity).json()["items"][0]["action"] == "delete"
        assert edit(client, board_path, {"program_ids": [primary["id"]]}, {"program_ids": []}).status_code == 422
        assert edit(client, board_path, {"program_ids": [alternate["id"]]}, {"program_ids": []}).status_code == 200
        trash = client.get("/api/admin/deleted/programs").json()
        assert trash["total"] == 1
        assert trash["items"][0]["deleted_by"] == "admin"
        assert trash["items"][0]["deleted_at"] == client.get(program_path).json()["deleted_at"]

        assert client.post(program_path + "/lifecycle", json={"action": "restore"}).status_code == 200
        assert client.get(board_path).json()["program_ids"] == [primary["id"], alternate["id"]]
        assert client.get("/api/admin/deleted/programs").json()["total"] == 0

        assert client.post(board_path + "/lifecycle", json={"action": "delete"}).status_code == 200
        assert engineer.get(board_path).status_code == 404
        assert client.get("/api/boards").json()["total"] == 0
        assert client.get(program_path).json()["boards"] == []
        assert client.get("/api/dashboard").json()["active"] == 0
        assert board["identifier"] not in client.get("/api/export/boards?fmt=csv").text
        assert all(event["board_id"] is None for event in client.get("/api/activity").json()["items"])
        assert client.get(f"/api/activity?board_id={board['id']}").json()["items"][0]["action"] == "delete"
        board_trash = client.get("/api/admin/deleted/boards").json()["items"][0]
        assert board_trash["deleted_by"] == "admin"
        assert board_trash["deleted_at"] == client.get(board_path).json()["deleted_at"]

        assert client.post(board_path + "/lifecycle", json={"action": "restore"}).status_code == 200
        restored = engineer.get(board_path).json()
        assert {review["id"]: review for review in restored["reviews"]} == {
            review["id"]: review for review in board["reviews"]
        }
        assert restored["program_ids"] == [primary["id"], alternate["id"]]


def test_program_migration_keeps_existing_associations(client, migrated_database):
    from alembic import command
    from sqlalchemy import text

    from tracker.db import engine

    actor = login(client)
    program = client.post("/api/programs", json={"name": "Existing program"}).json()
    board = create(client, actor, program_ids=[program["id"]], layout_ri_id=actor["id"])
    command.downgrade(migrated_database, "8e7b42d716fa")
    with engine.connect() as db:
        assert db.execute(text("SELECT owner_id, member_id FROM board_programs")).one() == (board["id"], program["id"])
    command.upgrade(migrated_database, "head")
    assert client.get("/api/programs").json() == [program]
    restored = client.get(f"/api/boards/{board['id']}").json()
    assert restored["program_ids"] == [program["id"]]
    assert restored["layout_ri_id"] == actor["id"]
