"""Local maintainer board. Run with python -m scripts.review_desk."""
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import sqlite3
import subprocess
import time
import webbrowser
import threading
import base64

from scripts import project_board as board
from scripts import review_jobs as jobs
from scripts import chat_board


def git(path, *args):
    proc = subprocess.run(["git", *args], cwd=path, capture_output=True, encoding="utf8",
                          errors="replace", timeout=60, stdin=subprocess.DEVNULL,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if proc.returncode:
        raise ValueError((proc.stderr or proc.stdout or "Git operation failed")[:800])
    return proc.stdout.strip()


def field(data, key):
    value = data.get(key)
    if not isinstance(value, str) or not value.strip() or len(value) > 500:
        raise ValueError(f"Enter {key} (1–500 characters).")
    return value.strip()


def clean(path, branch):
    if path.is_symlink() or Path(git(path, "rev-parse", "--show-toplevel")).resolve() != path.resolve():
        raise ValueError("Unexpected worktree location.")
    if git(path, "branch", "--show-current") != branch:
        raise ValueError("Worktree branch changed. Restore the original branch first.")
    if git(path, "status", "--porcelain", "--untracked-files=normal"):
        raise ValueError("Uncommitted work in " + path.name + ". Review and commit it first.")
    return git(path, "rev-parse", "HEAD")


class Desk:
    def __init__(self, root, folder):
        self.root = root
        folder.mkdir(parents=True, exist_ok=True)
        self.db = folder / "board.sqlite3"
        with closing(sqlite3.connect(self.db)) as db:
            board.initialize(db)
            jobs.setup(db)
            chat_board.setup(db)
            db.execute("""CREATE TABLE IF NOT EXISTS ideas (
                id INTEGER PRIMARY KEY, pass TEXT, title TEXT, goal TEXT, owner TEXT,
                base TEXT, applied TEXT, parked INTEGER DEFAULT 0)""")

    def request(self, data):
        with closing(sqlite3.connect(self.db, timeout=10)) as db, db:
            db.row_factory = sqlite3.Row
            if data.get("action") == "read":
                db.execute("BEGIN")
                return self.read(db, data.get("pass"), data.get("follow", False))
            db.execute("BEGIN IMMEDIATE")
            result = self.change(db, data)
            if "job" in result:
                db.commit()
                threading.Thread(target=jobs.worker, args=(self, *result["job"]), daemon=False).start()
                return {}
            return result

    def read(self, db, name, follow=False):
        passes = [dict(r) for r in db.execute("""
            SELECT p.name,p.target,c.pass IS NOT NULL AS chat,
            (SELECT count(*) FROM reviews WHERE pass=p.name AND decided IS NULL) AS pending
            FROM passes p LEFT JOIN chat_work c ON c.pass=p.name ORDER BY p.rowid DESC
        """)]
        if not passes:
            return {"passes": []}
        if follow:
            name = next((p["name"] for p in passes if p["chat"]), name)
        if not any(p["name"] == name for p in passes):
            name = passes[0]["name"]
        cells, _, gaps = board.score(db, name)
        return dict(passes=passes, name=name, reviews=chat_board.reviews(db,name),
                    agents=[dict(r) for r in board.latest(db, name)],
                    events=[dict(r) for r in db.execute(
                        "SELECT * FROM events WHERE pass=? ORDER BY rowid DESC LIMIT 50", (name,))],
                    ideas=[dict(r, run=jobs.latest(db, r["id"])) for r in db.execute(
                        "SELECT * FROM ideas WHERE pass=? ORDER BY id DESC", (name,))],
                    tasks=[[label, *[cells.get((app, key)) for app in board.APPS]]
                           for key, label in board.TASKS.items()], gaps=gaps)

    def change(self, db, data):
        action = data.get("action")
        name = field(data, "pass")
        if action == "start":
            db.execute("INSERT INTO passes VALUES (?,?)", (name, field(data, "target")))
            return {}
        row = db.execute("SELECT rowid FROM passes WHERE name=?", (name,)).fetchone()
        if not row:
            raise ValueError("Unknown pass.")
        if action == "decide":
            return chat_board.answer(db, name, data)
        if action == "examples":
            images = db.execute("""SELECT image FROM examples JOIN reviews ON reviews.id=examples.review
                                   WHERE reviews.pass=? AND reviews.id=? ORDER BY slot""",
                                (name, data.get("review"))).fetchall()
            if len(images) != 3:
                raise ValueError("Examples unavailable.")
            return {"images":[base64.b64encode(r[0]).decode() for r in images]}
        if action == "add":
            db.execute("INSERT INTO ideas(pass,title,goal,owner) VALUES (?,?,?,?)",
                       (name, field(data, "title"), field(data, "goal"), field(data, "owner")))
            return {}
        idea = db.execute("SELECT * FROM ideas WHERE pass=? AND id=?", (name, data.get("id"))).fetchone()
        if not idea:
            raise ValueError("Unknown idea.")
        key = idea["id"]
        run = jobs.latest(db, key)
        if action == "images":
            if not run or not run["kind"] or run["id"] != data.get("run"):
                raise ValueError("Refresh to see current evidence.")
            prefix = "vm-" if run["kind"].startswith("Skydive") else ""
            directory = self.db.parent / "captures" / str(run["id"])
            return {side: base64.b64encode((directory / (prefix + side + ".png")).read_bytes()).decode()
                    for side in ("before", "after")}
        if jobs.active(run) and action not in ("folder", "preview", "review"):
            raise ValueError("Wait for the current run to finish.")
        if action == "edit":
            db.execute("UPDATE ideas SET title=?, goal=?, owner=? WHERE id=?",
                       (field(data, "title"), field(data, "goal"), field(data, "owner"), key))
            return {}
        preview = f"preview-{row[0]}"
        trial = f"idea-{key}"
        directory = self.root / ".worktrees"
        target, source = directory / preview, directory / trial
        if action == "park" and not idea["applied"]:
            db.execute("UPDATE ideas SET parked=1-parked WHERE id=?", (key,))
            return {}
        if idea["parked"]:
            raise ValueError("Restore this idea first.")
        if action in ("prepare", "launch") and not idea["base"]:
            if not target.exists():
                git(self.root, "worktree", "add", "-b", "codex/" + preview, str(target), "HEAD")
            base = clean(target, "codex/" + preview)
            git(self.root, "worktree", "add", "-b", "codex/" + trial, str(source), base)
            db.execute("UPDATE ideas SET base=? WHERE id=?", (base, key))
            if action == "prepare":
                return {}
        if action in ("launch", "test") and (idea["base"] or action == "launch"):
            screen = data.get("screen", "chat")
            run_id = jobs.queue(db, idea, action, screen)
            return {"job": (dict(idea), action, screen, run_id)}
        if not idea["base"]:
            raise ValueError("Create the workspace first.")
        if action in ("folder", "preview"):
            os.startfile(target if action == "preview" else source)
            return {}
        if action not in ("review", "confirm"):
            raise ValueError("Unknown action.")
        tip = clean(target, "codex/" + preview)
        applied = idea["applied"]
        if applied:
            git(target, "merge-base", "--is-ancestor", applied, tip)
            base, head = applied, git(target, "rev-parse", applied + "^")
            verb = "Undo"
        else:
            base, head = idea["base"], clean(source, "codex/" + trial)
            git(source, "merge-base", "--is-ancestor", base, head)
            verb = "Apply"
        # Compute the exact combined tree without touching either index, even on conflicts.
        tree = git(target, "merge-tree", "--write-tree", "--merge-base=" + base, tip, head)
        revision = [verb, tip, head, tree]
        if tree == git(target, "rev-parse", "HEAD^{tree}"):
            raise ValueError("No changes to review. The idea needs a distinct committed change.")
        if action == "review":
            diff = git(target, "diff", "--no-ext-diff", "--no-textconv", "--stat", "--patch", tip, tree)
            if len(diff) > 500000:
                raise ValueError("Diff exceeds 500,000 characters. Split this idea before review.")
            matching = bool(run and run["revision"] == json.dumps(revision) and run["kind"])
            return dict(revision=revision, diff=diff, verb=verb, matching=matching)
        if revision != data.get("revision") or clean(target, "codex/" + preview) != tip:
            raise ValueError("The changes moved. Review the new diff before confirming.")
        commit = git(target, "commit-tree", tree, "-p", tip, "-m", f"{verb} {trial} ({head[:12]})")
        git(target, "merge", "--ff-only", "--no-overwrite-ignore", commit)
        db.execute("UPDATE ideas SET applied=? WHERE id=?", (None if applied else commit, key))
        return {"commit": commit}


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass

    def respond(self, body, mime):
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Security-Policy", "default-src 'none'; connect-src 'self'; "
                         "script-src 'self'; style-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        files = {"/": (".html", "text/html"), "/desk.js": (".js", "text/javascript"),
                 "/desk.css": (".css", "text/css")}
        if self.path not in files or self.headers.get("Host") != self.server.host:
            return self.send_error(404)
        suffix, mime = files[self.path]
        self.respond(Path(__file__).with_suffix(suffix).read_bytes(), mime)

    def do_POST(self):
        if (self.path != "/desk" or self.headers.get("Host") != self.server.host
                or self.headers.get("Origin") != "http://" + self.server.host
                or not secrets.compare_digest(self.headers.get("X-Desk", "").encode(), self.server.key.encode())):
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 16384:
                return self.send_error(413)
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("Invalid request")
            self.server.last = time.monotonic()
            result = {} if data.get("action") == "ping" else self.server.desk.request(data)
        except (ValueError, sqlite3.Error, OSError, subprocess.SubprocessError) as error:
            result = {"error": str(error)}
        self.respond(json.dumps(result).encode(), "application/json")


def serve():
    folder = board.board_dir()
    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        server.desk = Desk(folder.parents[1], folder)
        server.key = secrets.token_urlsafe(32)
        server.host = "127.0.0.1:" + str(server.server_port)
        server.last = time.monotonic()
        server.timeout = 2
        webbrowser.open("http://" + server.host + "/#" + server.key)
        while time.monotonic() - server.last < 300:
            server.handle_request()


if __name__ == "__main__":
    serve()
