---
name: ui-ux-review
description: Evaluate BRANDEN frontend changes and user-facing workflows. Use for layouts, navigation, forms, controls, tables, charts, timelines, frontend features, or UI/UX reviews.
---

# BRANDEN UI/UX review

1. Scope the changed surface and inspect existing patterns in the app and in [design conventions](references/design.md).
2. Select affected engineering roles and their workflows from [personas and workflows](references/personas.md). Review the [rubric and known pitfalls](references/rubric.md).
3. Implement the requested change. Use synthetic records in the isolated launcher. Run applicable checks from [testing and screenshots](references/testing.md) and extend regression tests for reproducible defects when practical.
4. Inspect rendered evidence and exercise keyboard and workflow paths. Cover both themes, relevant viewport sizes, and empty, dense, loading, and error states as applicable. Use the report to distinguish capture from actual visual inspection.
5. Correct objective defects introduced by the change, repeat affected checks, and leave unrelated or subjective improvements as owner recommendations. Keep baseline approval separate from capture.
6. Present findings in the [report format](references/report.md), naming files, tests, evidence, skips, environment limits, and deployment readiness. Never feed production data, credentials, or corporate documentation into visual or AI evaluation.
