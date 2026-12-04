#!/usr/bin/env python3
"""Summarize deterministic UI checks from one isolated run."""
from base64 import b64decode
import json
import re
from pathlib import Path
import sys


def specifications(suites):
    for suite in suites:
        yield from suite.get("specs", [])
        yield from specifications(suite.get("suites", []))


def main(root):
    recorded = json.loads((root / "summary.json").read_text())
    lines = ["# BRANDEN deterministic UI evaluation", "", "## Functional and visual checks", "",
             f"Visual mode: `{recorded['visual_mode']}`.", "",
             "| Suite | Profile | Result | Browser outcomes |",
             "| --- | --- | --- | --- |"]
    details = []
    for check in recorded["checks"]:
        suite = check["suite"]
        profile = check.get("profile", "—")
        status = "Skipped" if check.get("skipped") else "Failed" if check["exit_code"] else "Passed"
        report = root / f"{suite}-{profile}" / "playwright.json"
        counts = check.get("skipped", "See suite log")
        if report.exists():
            data = json.loads(report.read_text())
            stats = data["stats"]
            counts = ", ".join(f"{stats[key]} {label}" for key, label in (
                ("expected", "passed"), ("unexpected", "failed"), ("skipped", "skipped"), ("flaky", "flaky"),
            ))
            expected_failures = 0
            for spec in specifications(data["suites"]):
                for test in spec["tests"]:
                    if test["status"] == "expected" and test.get("expectedStatus") == "failed":
                        expected_failures += 1
                        details.append(f"- **Known failure** · {spec['title']}")
                    if test["status"] in ("unexpected", "flaky"):
                        first_error = next((error.get("message", "") for result in test["results"]
                                            for error in result.get("errors", [])), "")
                        details.append(f"- **{spec['file']} · {spec['title']}**\n\n  `{first_error.splitlines()[0] if first_error else test['status']}`")
                    for result in test["results"]:
                        for attachment in result.get("attachments", []):
                            path = attachment.get("path")
                            if not path and attachment.get("body"):
                                evidence = root / "evidence"
                                evidence.mkdir(exist_ok=True)
                                name = re.sub(r"[^a-zA-Z0-9_.-]", "-", attachment["name"])
                                extension = ".json" if attachment["contentType"] == "application/json" else ".txt"
                                path = evidence / f"{len(details):03d}-{name}{extension}"
                                path.write_bytes(b64decode(attachment["body"]))
                            if path:
                                relative = Path(path).relative_to(root) if Path(path).is_relative_to(root) else Path(path)
                                details.append(f"- {attachment['name']} · `{relative}`")
            if expected_failures:
                counts = counts.replace(f"{stats['expected']} passed", f"{stats['expected'] - expected_failures} passed")
                counts += f", {expected_failures} known failures"
        elif "error" in check:
            details.append(f"- {suite} ({profile}) · {check['error']}")
        lines.append(f"| {suite} | {profile} | {status} | {counts} |")
    lines.extend(["", "## Evidence and failures", "", *(details or ["Suite logs are in this run directory."]),
                  "", "## Owner review", "",
                  "Record visual inspection and persona findings separately using the repository skill's report format."])
    (root / "report.md").write_text("\n".join(lines) + "\n")
    print(f"Deterministic report: {root / 'report.md'}")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
