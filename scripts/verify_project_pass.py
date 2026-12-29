"""Run the unattended part of a project pass and publish its status locally."""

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
import urllib.request

from scripts import project_board as board
from scripts.owned_process import owned_popen, stop_owned_process
from scripts.verify_source_regressions import isolated_environment, run_check


def journeys(scratch, env):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        env["PORT"] = str(listener.getsockname()[1])
    url = "http://127.0.0.1:" + env["PORT"]
    with (scratch / "host.log").open("w", encoding="utf-8") as log:
        server = owned_popen([sys.executable, "server.py"], cwd=board.ROOT, env=env,
                             stdin=subprocess.DEVNULL, stdout=log, stderr=log)
        try:
            deadline = time.monotonic() + 45
            while server.poll() is None and time.monotonic() < deadline:
                try:
                    login = urllib.request.Request(
                        url + "/api/auth/login", headers={"Content-Type": "application/json"},
                        data=json.dumps({"username": "admin", "password": env["RASPUTIN_ADMIN_PASSWORD"]}).encode(),
                    )
                    with urllib.request.urlopen(login, timeout=2) as response:
                        if json.load(response).get("ok") and server.poll() is None:
                            break
                except OSError:
                    time.sleep(0.25)
            else:
                raise RuntimeError("The disposable Native Host did not become ready.")
            report = scratch / "results.json"
            child = dict(env, RASPUTIN_TEST_BASE_URL=url, RASPUTIN_TEST_PASSWORD=env["RASPUTIN_ADMIN_PASSWORD"],
                         PLAYWRIGHT_JSON_OUTPUT_FILE=str(report))
            result = run_check("journeys", [
                "node", "node_modules/@playwright/test/cli.js", "test",
                "tests/ui/modelsJourney.spec.mjs", "tests/ui/onboardingPersistence.spec.mjs",
                "--project=chromium", "--reporter=json", "--workers=1", "--output", str(scratch / "ui"),
            ], child, timeout=180)
            if not result["passed"] or not report.exists():
                raise RuntimeError("Playwright failed. Check the model and onboarding journeys.")
            stats = json.loads(report.read_text(encoding="utf-8"))["stats"]
            if stats["expected"] < 4 or stats["skipped"] or stats["unexpected"] or stats["flaky"]:
                raise RuntimeError("Missing, skipped or unstable browser checks.")
            return stats["expected"]
        finally:
            stop_owned_process(server)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("name", help="existing project board pass")
    name = cli.parse_args().name

    def publish(state, message):
        board.run(board.board_dir(), argparse.Namespace(
            command="update", name=name, agent="browser-suite", area="browser-fixtures",
            state=state, note=message,
        ))

    publish("testing", "Testing Model Hub and onboarding on an isolated Native Host.")
    try:
        with tempfile.TemporaryDirectory(prefix="rasputin-journeys-") as folder:
            scratch = Path(folder)
            env = isolated_environment(scratch / "data", secrets.token_urlsafe(32))
            cache = Path.home() / "AppData/Local/ms-playwright"
            if os.name == "nt" and cache.is_dir():
                env.setdefault("PLAYWRIGHT_BROWSERS_PATH", str(cache))
            count = journeys(scratch, env)
    except Exception:
        publish("blocked", "The browser suite did not pass. Inspect the runner error and retry.")
        raise
    publish("done", f"{count} authenticated browser checks passed with fixtures. Skydive is separate.")


if __name__ == "__main__":
    main()
