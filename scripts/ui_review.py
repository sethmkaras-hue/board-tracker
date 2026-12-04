#!/usr/bin/env python3
"""Run BRANDEN checks with fresh synthetic SQLite data and loopback services."""
import argparse
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener

ROOT = Path(__file__).resolve().parents[1]
FRONTEND = ROOT / "frontend"
BACKEND = ROOT / "backend"
PROFILES = ("empty", "small", "typical", "large", "stress")
COMMANDS = {
    "test-ui": [("small", ["--grep-invert", "@review"])],
    "test-visual": [("typical", ["--grep", "@visual.*@populated"]), ("empty", ["--grep", "@visual.*@empty"])],
    "test-accessibility": [("small", ["--grep", "@accessibility"])],
    "test-performance": [("stress", ["--grep", "@performance"])],
}
NETWORK = build_opener(ProxyHandler({}))


def clean_env():
    # Keep runtime essentials and intentional browser overrides. Exclude app and cloud credentials.
    keep = {"PATH", "HOME", "TMPDIR", "SYSTEMROOT", "LANG", "LC_ALL", "CI",
            "PLAYWRIGHT_BROWSERS_PATH", "PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH", "LD_LIBRARY_PATH"}
    return {key: value for key, value in os.environ.items() if key in keep}


def isolated_env(database):
    return clean_env() | {
        "APP_ENV": "development", "DEV_AUTH": "1", "DEV_PASSWORD": secrets.token_urlsafe(18),
        "DEV_NOTIFICATIONS": "0", "DATABASE_URL": "sqlite:///" + str(database),
        "UI_REVIEW_ISOLATED": "1", "PYTHONPATH": os.pathsep.join(map(str, (BACKEND, ROOT / "scripts"))), "TZ": "UTC",
    }


def create_database(database, profile):
    env = isolated_env(database)
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND, env=env, check=True)
    subprocess.run([sys.executable, str(ROOT / "scripts/ui_data.py"), profile], cwd=BACKEND, env=env, check=True)
    return env


def port():
    with socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        return server.getsockname()[1]


def wait_ready(url, processes):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        if any(process.poll() is not None for process in processes):
            raise RuntimeError("A test server exited. See the server logs in the run artifacts.")
        try:
            with NETWORK.open(url, timeout=1) as response:
                if response.status == 200:
                    return
        except (URLError, TimeoutError):
            pass
        time.sleep(0.2)
    raise RuntimeError("The isolated test server did not start within 30 seconds.")


def browser_suite(output, profile, arguments, visual_mode, assets):
    output.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="branden-ui-") as scratch:
        env = create_database(Path(scratch) / "data.sqlite", profile)
        api_port, web_port = port(), port()
        while api_port == web_port:
            web_port = port()
        api = f"http://127.0.0.1:{api_port}"
        web = f"http://127.0.0.1:{web_port}"
        env |= {
            "E2E_BASE_URL": web, "VITE_API_TARGET": api, "E2E_DEV_PASSWORD": env["DEV_PASSWORD"],
            "UI_REVIEW_PROFILE": profile, "UI_REVIEW_VISUAL_MODE": visual_mode,
            "UI_REVIEW_REPORT_DIR": str(output),
            "UI_REVIEW_FIXED_CLOCK": "1" if "--grep" in arguments and "@visual" in arguments[-1] else "0",
        }
        processes = []
        with (output / "backend.log").open("w") as api_log, (output / "frontend.log").open("w") as web_log:
            try:
                processes.append(subprocess.Popen(
                    [sys.executable, "-m", "uvicorn", "ui_app:app", "--host", "127.0.0.1",
                     "--port", str(api_port), "--no-access-log"], cwd=BACKEND, env=env, stdout=api_log, stderr=subprocess.STDOUT))
                processes.append(subprocess.Popen(
                    [str(FRONTEND / "node_modules/.bin/vite"), "preview", "--config", "e2e/vite.config.ts",
                     "--outDir", str(assets), "--host", "127.0.0.1",
                     "--port", str(web_port), "--strictPort"], cwd=FRONTEND, env=env, stdout=web_log, stderr=subprocess.STDOUT))
                wait_ready(web + "/api/health", processes)
                return subprocess.run(
                    [str(FRONTEND / "node_modules/.bin/playwright"), "test", *arguments],
                    cwd=FRONTEND, env=env, check=False,
                ).returncode
            finally:
                for process in reversed(processes):
                    if process.poll() is None:
                        process.terminate()
                for process in reversed(processes):
                    try:
                        process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=[*COMMANDS, "test-all", "seed-test-data", "reset-test-data"])
    parser.add_argument("--profile", choices=PROFILES, default="small", help="Seed or reset profile.")
    parser.add_argument("--mode", choices=("fast", "comprehensive"), default="comprehensive")
    parser.add_argument("--visual", choices=("auto", "capture", "compare"), default="auto")
    args = parser.parse_args()
    workspace = ROOT / ".ui-review"
    workspace.mkdir(exist_ok=True)
    if workspace.is_symlink():
        parser.error(".ui-review must be a local directory, not a symlink.")
    if args.command in ("seed-test-data", "reset-test-data"):
        target = workspace / "synthetic.sqlite"
        if target.exists() and args.command == "seed-test-data":
            parser.error("Synthetic database already exists. Use reset-test-data.")
        with tempfile.TemporaryDirectory(dir=workspace) as scratch:
            fresh = Path(scratch) / "fresh.sqlite"
            create_database(fresh, args.profile)
            os.replace(fresh, target)
        print(f"Created synthetic {args.profile} database at {target}")
        return 0

    output = Path(tempfile.mkdtemp(prefix="run-", dir=workspace))
    print(f"UI review artifacts: {output}", flush=True)
    visual_mode = args.visual
    if visual_mode == "auto":
        visual_mode = "compare" if any((FRONTEND / "visual-baselines").rglob("*.png")) else "capture"
    suites = ([*COMMANDS] if args.mode == "comprehensive" else ["test-ui", "test-accessibility"]
              ) if args.command == "test-all" else [args.command]
    outcomes = []
    commands = [
        ("backend", BACKEND, [sys.executable, "-m", "pytest", "-q"]),
        ("frontend", FRONTEND, ["npm", "test"]),
    ] if args.command == "test-all" else []
    with tempfile.TemporaryDirectory(prefix="branden-ui-build-") as build_directory:
        assets = Path(build_directory) / "dist"
        commands.append(("build", FRONTEND,
                         ["npm", "run", "build", "--", "--config", "e2e/vite.config.ts", "--outDir", str(assets)]))
        for name, directory, command in commands:
            with (output / (name + ".log")).open("w") as log:
                code = subprocess.run(command, cwd=directory, env=clean_env(), stdout=log, stderr=subprocess.STDOUT).returncode
            outcomes.append({"suite": name, "exit_code": code})
        build_failed = outcomes[-1]["exit_code"] != 0
        for suite in suites:
            for profile, arguments in COMMANDS[suite]:
                if build_failed:
                    outcomes.append({"suite": suite, "profile": profile, "exit_code": 0, "skipped": "Frontend build failed."})
                    continue
                try:
                    code = browser_suite(output / f"{suite}-{profile}", profile, arguments, visual_mode, assets)
                    outcomes.append({"suite": suite, "profile": profile, "exit_code": code})
                except (OSError, RuntimeError, subprocess.SubprocessError) as error:
                    outcomes.append({"suite": suite, "profile": profile, "exit_code": 1, "error": str(error)})
    (output / "summary.json").write_text(json.dumps({"visual_mode": visual_mode, "checks": outcomes}, indent=2) + "\n")
    subprocess.run([sys.executable, str(ROOT / "scripts/ui_report.py"), str(output)], check=True)
    return int(any(result["exit_code"] for result in outcomes))


if __name__ == "__main__":
    raise SystemExit(main())
