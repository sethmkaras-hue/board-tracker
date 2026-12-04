# Engineering Schedule UI/UX evaluation

## Implementation

The sidebar route, timeline, workload heatmap, filters, dialogs and style rules are in `frontend/src/schedule` and the existing app shell. The backend schedule projection reuses the existing board query, review starts, review states, and saved-view storage. Grouping and workload aggregation are derived in the browser. A planning view has no authority to modify a review. There is no database migration.

## Functional testing

- The PostgreSQL 18.7 backend run passed 50 tests. The isolated SQLite regression run passed 49, with its PostgreSQL-only concurrency case skipped.
- The production frontend build and 15 frontend unit tests passed. Grouping, unscheduled and overdue counts, interval aggregation, de-duplication, and conflict indicators have targeted coverage.
- The workflow regression exercises grouping, expand and collapse, horizontal scrolling and sticky board labels, fit, keyboard focus on review details, period selection, workload drill-down, saved planning views, CSV export, and navigation to the existing review details. Backend tests verify authorization, empty and inactive scopes, combined filtering, and CSV and Excel exports.
- The performance workflow loads all 1,715 active boards from a 2,000-board profile and searches a 2,006-person directory. It checks that off-screen timeline and workload rows remain unrendered.

## Visual testing

Chromium captured 18 synthetic timeline, workload and empty-state screenshots at 1920×1080, 1440×900 and 1280×720 in both themes. The rendered timeline and workload were inspected at representative desktop sizes. The browser additionally checked that rendered markers do not overlap, that the board label stays sticky during horizontal scroll, and that Fit all removes horizontal overflow at the tested desktop viewport. The existing baseline directory has no owner-approved images, so screenshots were captured without pixel comparison.

The browser suite passed 22 checks and reproduced the pre-existing New Board modal focus issue as an expected failure. Sixteen axe scans reported no violations. The deterministic report is under `.ui-review/run-3suqn1cp/report.md`. Screenshot names start with `engineering-schedule-`, `engineering-workload-`, or `empty-schedule-`. The screenshot files are preserved as synthetic run artifacts.

## Usability findings

| Page | Persona | Severity | Evidence and improvement | Disposition |
| --- | --- | --- | --- | --- |
| Engineering Schedule timeline | Staff planner or program manager | Medium | In the initial Month capture at 1280×720, adjacent date labels crowded the axis. A width-dependent tick stride gives labels enough room without changing review bars. | Corrected and re-inspected. |
| Engineering Schedule timeline | Engineering manager | Medium | A large historical span needed horizontal scrolling after choosing Fit all. The timeline now sizes its scale to the available width in Fit mode. | Corrected and covered by a browser assertion. |
| Review details | Review participant using a keyboard | Medium | The review trigger and editor link require predictable focus. Escape now returns focus to the trigger, and the review link focuses the intended section on the board page. | Verified in the schedule browser workflow. |

## Deployment readiness

Ready for owner review. Use the normal frontend and backend rebuild and restart described in `docs/engineering-schedule.md`. The workspace uses existing read authorization and data structures. No production deployment was performed. Workload values and conflict indicators are date-level planning signals, and the browser's print dialog provides PDF output for the current displayed period.
