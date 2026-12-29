"""Show a disposable Rasputin source Desktop for an interactive Windows QA pass."""

import os
from pathlib import Path
import subprocess
import tempfile
import time


ROOT = Path(__file__).resolve().parents[1]


def main():
    electron = ROOT / "node_modules/electron/dist/electron.exe"
    python = ROOT / ".venv/Scripts/python.exe"
    for required in (electron, python, ROOT / "frontend/index.html"):
        if not required.is_file():
            raise SystemExit(f"Missing {required.name}. Install development dependencies and build first.")
    with tempfile.TemporaryDirectory(prefix="rasputin-skydive-") as scratch:
        folder = Path(scratch)
        for name in ("roaming", "local", "data"):
            (folder / name).mkdir()
        env = {
            **os.environ,
            "APPDATA": str(folder / "roaming"),
            "LOCALAPPDATA": str(folder / "local"),
            "RASPUTIN_DATA_DIR": str(folder / "data"),
            "RASPUTIN_PYTHON": str(python),
            "RASPUTIN_DESKTOP_PORT": "0",  # Supervisor selects a free loopback port.
            "RASPUTIN_DESKTOP_SMOKE_EXIT_MS": "600000",
        }
        env.pop("ELECTRON_RUN_AS_NODE", None)
        print("Opening isolated source Desktop for up to ten minutes.", flush=True)
        with subprocess.Popen([str(electron), "."], cwd=ROOT, env=env) as desktop:
            marker = folder / "data" / "desktop-runtime.json"
            while desktop.poll() is None and not marker.is_file():
                time.sleep(0.25)
            if not marker.is_file():
                raise SystemExit(f"Electron exited before runtime registration (code {desktop.returncode}).")
            print("Isolated runtime registered. Verify the Rasputin window in Skydive.", flush=True)
            result = desktop.wait()
            if result:
                raise SystemExit(f"Electron exited with code {result}.")
            return 0


if __name__ == "__main__":
    raise SystemExit(main())
