# Review Schedule and Boards feedback

## User-facing changes

The Review Schedule keeps the `/schedule` route and existing saved-view keys. Board Bring-Up Plan is the presentation name for the existing stored review kind. Its schedules, assignments, completion state, API key and audit records retain their identity. The Board RI is responsible for its bring-up document.

On Boards, select a header to sort and drag it to a new position. Sorts use database values with missing values last. Multi-person and program columns sort by the alphabetically first displayed name. Order and sidebar collapse are personal browser preferences. Date fields accept an ISO calendar date typed as `YYYY-MM-DD` or picked from the calendar. The automatic review start is seven calendar days before the meeting, and editing the meeting leaves a manual override in place.

Program listing filters include All, Active, and Inactive. The creator, current Program Managers and administrators can change name or status. The same rule controls manager membership, preventing self-assignment from granting edit rights. Existing authorization for unrelated program fields remains in effect.

Review Schedule starts grouped by program, with active boards and programs. Boards without a current program still appear if they have scheduled reviews. Boards linked exclusively to inactive programs appear when inactive programs are included. Undated reviews stay in the separate unscheduled list and export unless the selected date filter excludes them. Bars grouped under several programs use the same review ID and are counted once in overall totals.

The navigator pans and zooms the visible date range without changing filters. Drag a review bar and confirm to move its meeting by whole calendar days. For manual starts, the start moves by the same number of days. Automatic starts stay automatic. Requests use the existing authenticated review edit endpoint and include expected dates to reject concurrent changes. A rejected move leaves the original dates and position intact.

Monthly high activity defaults to two reviews. Workload can still display weekly intervals, with highlighting evaluated against the overlapping calendar months. The concerns section opens by default and can be reached from the toolbar. Its results reset to the first page when the scope changes.

## Production upgrade

Verify an external PostgreSQL backup and follow the existing production procedure in `deploy/README.md`. Build the new images, stop application services, and run `podman-compose run --rm backend alembic upgrade head` with the migration role before starting the updated backend. Then run the existing schema and application health checks.

Revision `c395ef2c84b1` adds program status and creator ownership. Existing programs become active. The migration recovers a creator from the original program-name creation audit event when it exists. Programs with no matching event keep an unknown creator and remain manageable by assigned managers and administrators. Existing production records remain in place. Authentication, external connectivity, and deployment scripts are unaffected.

## UI/UX evaluation

The synthetic review covered board engineers entering review dates and arranging the board table, program managers maintaining program status, and review planners scanning grouped schedules and dragging dates. Browser regressions exercised sidebar and column persistence, review confirmation, successful updates, and rollback after a rejected update.

The visual suite captured populated and empty states at 1920×1080, 1440×900, and 1280×720 in both themes. I inspected the populated timeline and workload at 1440×900 dark, plus Boards, Program Overview, and the timeline at 1280×720 light. Review labels and bars stayed distinct in those samples. The planning concerns count was visible in the toolbar, and the workload view displayed the open concerns list. These are new captures for owner review.

The comprehensive run passed 12 visual cases, two accessibility scans, and the stress case. The New Board dialog's pre-existing failure to return focus after Escape remains an expected failure. The frontend passed 16 unit tests. The backend passed all 54 tests on disposable PostgreSQL 12.22, including upgrading a populated program table. Production integration services were outside the evaluation.

Artifacts are under `.ui-review/run-rg873nzz` for the comprehensive run and `.ui-review/run-95juuls5` for the nine-case browser regression.
