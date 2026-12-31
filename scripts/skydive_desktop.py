"""Show a disposable Rasputin Desktop for an interactive Windows QA pass."""

import argparse
import os
from pathlib import Path
import shutil
import tempfile
import time

from owned_process import owned_popen, stop_owned_process


ROOT = Path(__file__).resolve().parents[1]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--installed", action="store_true", help="Use the installed Windows Desktop")
    args = cli.parse_args()
    electron = ROOT / "node_modules/electron/dist/electron.exe"
    python = ROOT / ".venv/Scripts/python.exe"
    installed = Path(os.environ["ProgramFiles"]) / "Rasputin/Rasputin.exe"
    required_files = (installed,) if args.installed else (electron, python, ROOT / "frontend/index.html")
    for required in required_files:
        if not required.is_file():
            raise SystemExit(f"Missing {required.name} for the selected Desktop.")
    with tempfile.TemporaryDirectory(prefix="rasputin-skydive-") as scratch:
        folder = Path(scratch)
        for name in ("roaming", "local", "data"):
            (folder / name).mkdir()
        env = {
            **{k: v for k, v in os.environ.items() if not k.upper().startswith("RASPUTIN_")},
            "APPDATA": str(folder / "roaming"),
            "LOCALAPPDATA": str(folder / "local"),
            "RASPUTIN_DATA_DIR": str(folder / "data"),
            "RASPUTIN_DESKTOP_PORT": "0",  # Supervisor selects a free loopback port.
            "RASPUTIN_DESKTOP_SMOKE_EXIT_MS": "1200000",
            "RASPUTIN_DESKTOP_CLOSE_BEHAVIOR": "quit",
        }
        env.pop("ELECTRON_RUN_AS_NODE", None)
        if args.installed:
            command = [str(installed)]
        else:
            env["RASPUTIN_PYTHON"] = str(python)
            # Chromium child processes can fail to start from a synced checkout.
            # Run the same Electron binaries locally, still loading the real source.
            runtime = shutil.copytree(electron.parent, folder / "electron")
            command = [str(runtime / electron.name), str(ROOT)]
        print(f"Opening isolated {required_files[0].name} for up to twenty minutes.", flush=True)
        desktop = owned_popen(command, cwd=ROOT, env=env)
        try:
            marker = folder / "data" / "desktop-runtime.json"
            deadline = time.monotonic() + 60
            while desktop.poll() is None and not marker.is_file():
                if time.monotonic() >= deadline:
                    raise SystemExit("Timed out waiting for isolated runtime registration.")
                time.sleep(0.25)
            if not marker.is_file():
                raise SystemExit(f"Electron exited before runtime registration (code {desktop.returncode}).")
            print("Isolated runtime registered. Verify the Rasputin window in Skydive.", flush=True)
            result = desktop.wait(timeout=1230)
            if result:
                raise SystemExit(f"Electron exited with code {result}.")
            return 0
        finally:
            # Also clean up any model still running after the selected build exits.
            stop_owned_process(desktop)


if __name__ == "__main__":
    raise SystemExit(main())
