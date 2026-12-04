# BRANDEN UI testing

Install the project dependencies in a Python 3.12+ virtual environment and with Node 22+. Run these commands from the repository root.

```sh
python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
(cd frontend && npx playwright install chromium)
python scripts/ui_review.py test-all --mode fast
```

Fast mode runs the backend, frontend, build, and functional and accessibility browser checks. The comprehensive mode adds visual and stress checks. For a user-facing change, capture and inspect affected states even when fast mode is the functional test run.

| Command after `python scripts/ui_review.py` | Purpose |
| --- | --- |
| `test-ui` | Run the functional Playwright workflow suite |
| `test-visual` | Capture initial visual candidates or compare against approved baselines |
| `test-accessibility` | Run axe and keyboard and layout checks |
| `test-performance` | Test dashboard, listing and sorting on 2,000 boards with a 5-second per-operation budget |
| `test-all` | Run the comprehensive deterministic suite |
| `test-all --mode fast` | Run the fast development suite |
| `seed-test-data --profile typical` | Create a standalone synthetic database in `.ui-review/synthetic.sqlite` |
| `reset-test-data --profile large` | Replace that standalone database with a fresh profile |

Profiles are **empty** (0 boards), **small** (10), **typical** (100), **large** (500), and **stress** (2,000). All include synthetic identities and all populated profiles include varied assignments, statuses, and dates. The seed/reset commands only manage the standalone file and are unnecessary for the runner. Each browser suite starts a fresh SQLite database, FastAPI, and a Vite preview of the built frontend on loopback with a generated development password. No container runtime, LDAP, SMTP, or production environment file is required. The launcher does not inherit database or application credentials and does not start notification jobs. The Playwright fixture blocks external browser requests in isolated mode. If the cloud instance already supplies Chromium, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable. Visual runs fix the browser and review-query clock to the synthetic dataset date. Use the CI browser for baseline approval.

## Evidence and baseline approval

Each run places a Markdown report, machine-readable summary, Playwright JSON, and server logs in an ignored `.ui-review/run-*` directory. Playwright retains failure screenshots, traces, and browser diagnostics. Capture mode adds screenshots as review artifacts. Axe findings attach rule, target, impact, and evidence. Exact pre-existing rule and target combinations in `frontend/e2e/review/axe-known.json` remain visible in reports. New findings fail the check.

Use `test-visual --visual capture` to collect candidates. The owner inspects screenshots and approves the intended PNGs for `frontend/visual-baselines` in a reviewed change. Use `test-visual --visual compare` to require approved files and fail on missing or different screenshots. The default captures only while there are no approved baselines, then switches to comparison. An initial capture does not establish visual regression coverage until the baselines are approved.

## CI and review

The **BRANDEN UI review / deterministic-ui** job runs on pull requests and uploads run artifacts even after a test failure. Configure the `deterministic-ui` job as a required check in the repository's branch protection or ruleset to enforce the merge gate. This workflow is separate from deployment. Review persona findings and improvements using the repository skill and attach them separately from machine results.
