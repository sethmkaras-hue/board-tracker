# Working in BRANDEN

For any user-facing change or UI/UX review, use the repository skill at
`.agents/skills/ui-ux-review/SKILL.md`.

- Inspect existing interaction patterns, components, responsive styles, and tests before implementation.
- Implement the requested functionality, then use an isolated instance and representative synthetic data when the environment permits.
- Run applicable backend, frontend, and Playwright regression checks. Add targeted regression coverage for reproducible defects when practical.
- Capture affected pages and states. Inspect the rendered screenshots or exercise them in a browser when the tools are available. A successful build or unit test provides functional evidence only.
- Evaluate the actual affected workflows using the skill's personas and rubric. Correct verified defects introduced by the change and repeat the affected checks.
- Report recommendations separately from verified defects and seek owner approval for subjective redesigns or unrelated work.
- Report tests executed, passed, failed, and skipped, plus screenshot evidence, limitations, and deployment readiness. Claim visual inspection only when screenshots or rendered browser interaction were available.
- Keep production data, credentials, LDAP, SMTP, and deployment infrastructure outside UI evaluation. Keep screenshot baseline approval under owner control.
