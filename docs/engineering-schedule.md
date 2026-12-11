# Review Schedule

Open **Review Schedule** from the main sidebar. The initial view groups scheduled reviews by active program and includes active boards without an association. Use the inactive board and program controls to broaden the scope. Use the Filters menu to combine board and review filters. **My Reviews** selects records where the signed-in user is an assigned reviewer. **Reset Filters** clears the board, review and person selections while retaining presentation preferences.

Zoom and period controls change the part of the timeline in view. **Custom date range** also applies an inclusive date filter. The filter selects reviews whose preparation or meeting overlaps the specified interval. Reviews with no dates appear in **Unscheduled Reviews** when no date filter applies. **Fit all filtered reviews** includes historical dates as well as upcoming dates. Inactive boards are available through the board scope selector. Boards that appear in several groups still count once in the summary.

Review bars show preparation and the round markers show meeting dates. Dashed bars represent manual starts. A review with a past meeting date and an incomplete state is overdue. When action items are being worked, the marker uses a separate indicator. Use the review details link to reach the existing editor, or drag a bar horizontally and confirm a date move. The navigator adjusts the visible period without changing filters.

Personnel Workload counts each review once per person per interval after applying the selected roles. Preparation counts intervals that overlap the review's preparation window through the meeting day. Meeting counts include meetings in the interval. Select a cell to inspect its records. Long ranges have interval pages to keep the grid responsive. High activity thresholds and same-day or overlapping reviews within the displayed period are planning signals. Review dates carry no meeting times, labor hours, or confirmed conflicts.

Named planning views use existing personal saved-view storage. Planning views have their own list and preserve filters, date and zoom controls, mode, selected roles, and group expansion. Existing saved-view name uniqueness applies across both workspaces. Excel and CSV export all matching records, including off-screen rows, with the applied date filter and export time. Use **Print / Save as PDF** for the current timeline period or workload interval page.

## Production upgrade

Use the existing rootless Podman Compose upgrade procedure in `deploy/README.md`. Build and restart the frontend and backend together, then verify sign-in, the Review Schedule sidebar entry, and a filtered export. Run the program status migration when upgrading. No new role grant or change to production authentication, SMTP, TLS, Nginx, or networking is required. The existing migration check remains part of the usual deployment sequence.

See [Review Schedule and Boards feedback](review-schedule-feedback.md) for date entry, permissions, and migration behavior.
