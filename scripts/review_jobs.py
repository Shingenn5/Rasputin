"""Background review jobs. Only structured progress reaches the board."""
from contextlib import closing
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import zipfile

from scripts.owned_process import owned_popen, stop_owned_process
from scripts.review_vm import Blocked, VMware
from scripts.verify_source_regressions import isolated_environment


def setup(db):
    db.execute("""CREATE TABLE IF NOT EXISTS runs (
        id INTEGER PRIMARY KEY, idea INTEGER, state TEXT, note TEXT, revision TEXT,
        kind TEXT, stamp INTEGER, screen TEXT, evidence TEXT)""")


def latest(db, key):
    row = db.execute("SELECT * FROM runs WHERE idea=? ORDER BY id DESC LIMIT 1", (key,)).fetchone()
    if row:
        result = dict(row)
        if result["state"] in ("working", "testing") and result["stamp"] < time.time() - 180:
            result.update(state="blocked", note="Worker heartbeat lost. Check the workspace before retrying.")
        return result


def active(run):
    return run and run["state"] in ("working", "testing")


def queue(db, idea, action, screen):
    if screen not in ("chat", "models", "settings/general"):
        raise ValueError("Select a supported preview screen.")
    if idea["applied"] or idea["parked"] or active(latest(db, idea["id"])):
        raise ValueError("This idea cannot start another run.")
    return db.execute("""INSERT INTO runs(idea,state,note,stamp,screen) VALUES(?,?,?,?,?)""",
                      (idea["id"], "working", "Queued", int(time.time()), screen)).lastrowid


def execute(args, cwd, timeout, env=None, prompt=None):
    proc = owned_popen(args, cwd=cwd, env=env, stdin=subprocess.PIPE if prompt else subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        proc.communicate(input=prompt.encode() if prompt else None, timeout=timeout)
        if proc.returncode:
            raise Blocked("Command failed. Check the current stage and local prerequisites.")
    finally:
        stop_owned_process(proc)


def implement(root, source, idea):
    cli = shutil.which("codex.exe")
    if not cli:
        found = subprocess.run(["powershell.exe", "-NoProfile", "-Command",
                                "(Get-AppxPackage OpenAI.Codex).InstallLocation"],
                               capture_output=True, text=True, timeout=15,
                               creationflags=subprocess.CREATE_NO_WINDOW)
        cli = Path(found.stdout.strip()) / "app/resources/codex.exe"
        if not cli.is_absolute() or not cli.is_file():
            raise Blocked("Codex CLI unavailable. Check the desktop installation.")
    prompt = f"""Implement this Rasputin idea in this isolated checkout only.
Title: {idea['title']}
Acceptance criteria: {idea['goal']}
Run relevant focused tests. Return the exact relative paths you changed, one per line, with
no headings or formatting. Return only BLOCKED if unfinished. Leave the changes unstaged.
The board handles Git commits, publishing, VM tests, and user approval. Do not push, publish, launch a GUI,
access credentials, operate other worktrees or change permissions. Stop if blocked."""
    env = {k:v for k,v in os.environ.items() if not k.startswith("CODEX_")
           or k in ("CODEX_HOME", "CODEX_SANDBOX_NETWORK_DISABLED")}
    with tempfile.TemporaryDirectory() as tmp:
        manifest = Path(tmp) / "files.txt"
        execute([str(cli), "exec", "--ephemeral", "--sandbox", "workspace-write",
                 "-o", str(manifest), "-"], source, 1800, env=env, prompt=prompt)
        return manifest.read_text(encoding="utf-8").strip().splitlines()


def checkpoint(source, paths, key, expected):
    from scripts.review_desk import git
    if (not paths or len(paths) > 100 or git(source, "rev-parse", "HEAD") != expected
            or git(source, "branch", "--show-current") != f"codex/idea-{key}"):
        raise Blocked("Agent returned no safe file list or the branch changed.")
    for entry in paths:
        path = source / entry
        if (Path(entry).is_absolute() or not path.resolve().is_relative_to(source.resolve()) or path.is_symlink()
                or path.is_dir() or any(part.startswith(".") for part in Path(entry).parts)
                or path.suffix.lower() not in {".js",".jsx",".ts",".tsx",".css",".html",".py",
                                               ".mjs",".cjs",".md",".rs",".json",".toml",".ps1"}):
            raise Blocked("Check the agent’s file list in the idea folder. No automatic commit.")
    git(source, "--literal-pathspecs", "add", "--", *paths)
    git(source, "--literal-pathspecs", "diff", "--cached", "--check", "--", *paths)
    git(source, "--literal-pathspecs", "commit", "--only", "-m", f"Implement board idea {key}", "--", *paths)


def archive(root, revision, path, *paths):
    execute(["git", "archive", "--format=zip", "-o", str(path), revision, *paths], root, 120)


def browser_pair(root, revision, screen, folder):
    """Compare committed frontends against one disposable, trusted local backend."""
    with tempfile.TemporaryDirectory(prefix="desk-data-") as tmp:
        env = isolated_environment(Path(tmp) / "data", secrets.token_urlsafe(32))
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            env["PORT"] = str(listener.getsockname()[1])
        env.setdefault("PLAYWRIGHT_BROWSERS_PATH", str(Path.home() / "AppData/Local/ms-playwright"))
        server = owned_popen([sys.executable, "server.py"], cwd=root, env=env,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for label, tree in zip(("before", "after"), (revision[1], revision[3])):
                with tempfile.TemporaryDirectory(dir=folder) as scratch:
                    src = Path(scratch)
                    archive(root, tree, src / "ui.zip", "frontend-src")
                    with zipfile.ZipFile(src / "ui.zip") as bundle:
                        bundle.extractall(src)
                    if server.poll() is not None:
                        raise Blocked("The disposable browser backend stopped.")
                    execute(["node", "scripts/review_preview.mjs", str(src), screen,
                             str(folder / (label + ".png"))], root, 180, env=env)
        finally:
            stop_owned_process(server)


def worker(desk, idea, action, screen, run_id):
    from scripts.review_desk import clean
    key, name = idea["id"], idea["pass"]
    source = desk.root / ".worktrees" / f"idea-{key}"
    folder = desk.db.parent / "captures" / str(run_id)
    finished = threading.Event()
    stage = "Starting worker"

    def publish(note, state="working", **fields):
        nonlocal stage
        stage = note
        with closing(sqlite3.connect(desk.db, timeout=15)) as db, db:
            now = int(time.time())
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT max(id) FROM runs WHERE idea=?", (key,)).fetchone()[0] != run_id:
                raise Blocked("Superseded job.")
            db.execute("UPDATE runs SET state=?, note=?, stamp=? WHERE id=?", (state, note, now, run_id))
            for column, value in fields.items():
                db.execute(f"UPDATE runs SET {column}=? WHERE id=?", (value, run_id))
            db.execute("INSERT INTO events VALUES(?,?,?,?,?,?)",
                       (name, f"codex-{key}", f"idea-{key}", state, note, now))

    def heartbeat():
        while not finished.wait(30):
            with closing(sqlite3.connect(desk.db, timeout=15)) as db, db:
                db.execute("UPDATE runs SET stamp=? WHERE id=?", (int(time.time()), run_id))

    threading.Thread(target=heartbeat, daemon=True).start()
    try:
        folder.mkdir(parents=True)
        if action == "launch":
            publish("Codex is implementing and testing the idea")
            before = clean(source, f"codex/idea-{key}")
            paths = implement(desk.root, source, idea)
            publish("Checking the agent’s changed files")
            checkpoint(source, paths, key, before)
            if clean(source, f"codex/idea-{key}") == before:
                raise Blocked("No new clean commit. Inspect the idea folder before retrying.")
        publish("Resolving the combined preview", "testing")
        revision = desk.request({"action":"review", "pass":name, "id":key})["revision"]
        publish("Rendering browser previews", "testing", revision=json.dumps(revision))
        fallback = None
        try:
            browser_pair(desk.root, revision, screen, folder)
            fallback = "Browser · frontend only"
        except (Blocked, OSError, subprocess.SubprocessError):
            pass
        publish(("Checking VMware Tools and guest session" if fallback else
                 "Browser preview unavailable. Checking VMware Tools"), "testing", kind=fallback)
        vm = VMware()
        vm.ready()
        publish("Running Skydive in Rasputin-QA", "testing")
        evidence = vm.compare(desk.root, revision, screen, folder)
        publish("Skydive comparison ready", "done", kind="Skydive · Rasputin-QA", evidence=evidence)
    except Blocked as exc:
        publish(f"{stage} — {exc}", "blocked")
    except Exception as exc:
        publish(f"{stage} — {type(exc).__name__}. Check the workspace and retry.", "blocked")
    finally:
        finished.set()
