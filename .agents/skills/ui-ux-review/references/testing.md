# Tests and screenshots

Use commands in `docs/ui-testing.md`. Run the smallest applicable workflow locally, then the comprehensive suite for release-level review. Review the JSON and Markdown report, unexpected browser/network errors, traces, failed assertions, and axe evidence.

Capture the affected normal, empty, dense, loading, and error states plus relevant dropdowns and dialogs. The visual suite uses 1920×1080, 1440×900, and 1280×720 in both dark and light themes. Use stable synthetic names and dates, UTC and a fixed browser clock, a fixed browser version for approved baselines, and reduced motion. Add smaller viewports when the changed surface needs them.

Record the page, state, viewport, theme, and screenshot filename. Inspect images at normal scale and check relevant regions at a larger scale if needed. Compare with an owner-approved baseline from the same browser and OS. Capture files are proposals. Never copy them into the approved baseline directory automatically. If tools or baselines are unavailable, record the limitation and what was actually checked.
