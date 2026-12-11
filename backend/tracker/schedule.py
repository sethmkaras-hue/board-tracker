"""Read-only planning projections of existing boards and reviews."""
from datetime import date, timedelta
from urllib.parse import urlencode

from fastapi import HTTPException
from sqlalchemy.orm import noload, selectinload
from starlette.datastructures import QueryParams

from .models import Board, Program, Review
from .schema import REVIEWS, STATES
from .service import board_list_date, board_query, calendar_range, review_data

BOARD_FILTERS = {"active", "q", "program_ids", "board_type", "complexity", "maturity",
                 "board_ri_ids", "schematic_ri_id", "layout_ri_id"}
VIEW_PREFIX = "workspace=schedule&"


def schedule_range(query):
    # Use the same date validation semantics as board filtering.
    calendar_range(query, "schedule", Review.date, True)
    return tuple(date.fromisoformat(query[key]) if query.get(key) else None
                 for key in ("schedule_from", "schedule_to"))


def schedule_query(query, actor):
    filtered = [(key, value) for key, value in query.multi_items() if key in BOARD_FILTERS]
    if query.get("active") == "all":
        filtered = [(key, value) for key, value in filtered if key != "active"]
    if "active" not in query:
        filtered.append(("active", "true"))
    statement = board_query(QueryParams(filtered), actor).options(
        noload(Board.parents), selectinload(Board.programs).options(noload(Program.managers), noload(Program.deputies)),
    )
    if query.get("include_inactive_programs") != "true":
        current = Program.deleted_at.is_(None)
        statement = statement.where(
            ~Board.programs.any(current) | Board.programs.any(current & Program.active.is_(True))
        )
        if ids := query.getlist("program_ids"):
            statement = statement.where(Board.programs.any(
                current & Program.active.is_(True) & Program.id.in_([int(value) for value in ids])
            ))
    for key in ("identifier", "board_name"):
        if value := query.get(key):
            statement = statement.where(getattr(Board, key).icontains(value, autoescape=True))
    return statement


def review_filters(query, actor):
    start, end = schedule_range(query)
    kinds = set(query.getlist("review_kind"))
    states = set(query.getlist("review_state"))
    if kinds.difference(REVIEWS) or states.difference(STATES):
        raise HTTPException(422, "Unknown review type or status")
    try:
        reviewers = {int(value) for value in query.getlist("reviewer_id")}
        people = {int(value) for value in query.getlist("person")}
        if any(value <= 0 for value in reviewers | people):
            raise ValueError
    except ValueError:
        raise HTTPException(422, "Invalid personnel filter") from None
    allowed_roles = {"board", "schematic", "layout", "reviewer"}
    roles = set(query.getlist("role")) if "role" in query else allowed_roles
    if roles - allowed_roles - {"none"}:
        raise HTTPException(422, "Unknown personnel responsibility")
    mine = query.get("mine") == "true"
    today = date.fromisoformat(board_list_date(query))
    metric = query.get("metric")
    if metric not in (None, "next30", "next90", "overdue", "unscheduled", "inProgress"):
        raise HTTPException(422, "Unknown schedule metric")

    def matches_metric(review):
        if metric == "unscheduled":
            return review.date is None
        if metric == "inProgress":
            return review.state in ("In-Review", "Working Action Items")
        if metric == "overdue":
            return review.date is not None and review.date < today and review.state != "Complete"
        if metric in ("next30", "next90"):
            days = 30 if metric == "next30" else 90
            return review.date is not None and today <= review.date < today + timedelta(days=days) and review.state != "Complete"
        return True

    def matches(board, review):
        assigned = {item.reviewer_id for item in review.assignments}
        involved = set()
        if people:
            if "board" in roles:
                involved.update(person.id for person in board.board_ris)
            if "schematic" in roles:
                involved.add(board.schematic_ri_id)
            if "layout" in roles:
                involved.add(board.layout_ri_id)
            if "reviewer" in roles:
                involved.update(assigned)
        return (
            matches_metric(review)
            and (not kinds or review.kind in kinds)
            and (not states or review.state in states)
            and (not mine or actor.id in assigned)
            and (not reviewers or not reviewers.isdisjoint(assigned))
            and (not people or not people.isdisjoint(involved))
            and (not start or review.date is not None and review.date >= start)
            and (not end or review.effective_review_start_date is not None and review.effective_review_start_date <= end)
        )

    return matches, bool(kinds or states or reviewers or mine or start or end or metric or people)


def planning_view(query, actor):
    """Store schedule configurations with existing saved-view ownership and storage."""
    schedule_query(query, actor)
    review_filters(query, actor)
    board_list_date(query)
    return VIEW_PREFIX + urlencode([(key, value) for key, value in query.multi_items() if key != "workspace"])


def schedule_data(db, query, actor):
    matches, review_filtered = review_filters(query, actor)
    today = board_list_date(query)
    boards = []
    include_inactive = query.get("include_inactive_programs") == "true"
    for board in db.scalars(schedule_query(query, actor)):
        reviews = [review_data(review) for review in board.reviews if matches(board, review)]
        if not reviews and review_filtered:
            continue
        boards.append({
            "id": board.id, "identifier": board.identifier, "board_name": board.board_name,
            "active": board.active, "board_types": sorted({kind for kind in
                [board.board_type, *(item.board_type for item in board.additional_types)] if kind}),
            "programs": [{"id": program.id, "name": program.name} for program in board.programs
                         if program.deleted_at is None and (program.active or include_inactive)],
            "board_ri_ids": [person.id for person in board.board_ris],
            "schematic_ri_id": board.schematic_ri_id, "layout_ri_id": board.layout_ri_id,
            "reviews": reviews,
        })
    return {"today": today, "boards": boards}
