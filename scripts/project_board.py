"""Local coordination and manually observed Skydive QA for Rasputin maintainers."""

import argparse
import html
from pathlib import Path
import sqlite3
import subprocess
import time


ROOT = Path(__file__).resolve().parents[1]
APPS = {"rasputin": "Rasputin", "lm": "LM Studio", "unsloth": "Unsloth Studio"}
TASKS = {
    "chat": "Start a new chat",
    "picker": "Inspect model choices",
    "discover": "Find a model by name",
    "settings": "Open settings and return",
    "load": "Load a local model",
    "reply": "Get a correct local reply",
    "stop": "Stop generation and retry",
    "unload": "Unload and verify release",
}
STATES = ("working", "testing", "blocked", "done")


def board_dir():
    common = subprocess.check_output(
        ["git", "rev-parse", "--path-format=absolute", "--git-common-dir"],
        cwd=ROOT, text=True,
    ).strip()
    return Path(common).parent / ".cache" / "project-board"


def initialize(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS passes (name TEXT PRIMARY KEY, target TEXT);
        CREATE TABLE IF NOT EXISTS events (
            pass TEXT, agent TEXT, area TEXT, state TEXT, note TEXT, at INTEGER);
        CREATE TABLE IF NOT EXISTS observations (
            pass TEXT, app TEXT, task TEXT, points TEXT, evidence TEXT, at INTEGER);
    """)


def latest(db, name):
    return db.execute("""
        SELECT agent, area, state, note, at FROM events
        WHERE rowid IN (SELECT max(rowid) FROM events WHERE pass=? GROUP BY agent)
        ORDER BY rowid DESC
    """, (name,)).fetchall()


def report(db, args):
    name = args.name
    if args.command == "start":
        db.execute("INSERT INTO passes VALUES (?,?)", (name, args.target))
    if not db.execute("SELECT 1 FROM passes WHERE name=?", (name,)).fetchone():
        raise ValueError(f"Unknown pass {name}. Use start first.")
    if args.command == "update":
        for agent, area, state, *_ in latest(db, name):
            if (agent != args.agent and area == args.area and state != "done"
                    and args.state != "done"):
                raise ValueError(f"{area} is held by {agent} ({state})")
        db.execute("INSERT INTO events VALUES (?,?,?,?,?,?)",
                   (name, args.agent, args.area, args.state, args.note, int(time.time())))
    if args.command == "observe":
        db.execute("INSERT INTO observations VALUES (?,?,?,?,?,?)",
                   (name, args.app, args.task, args.points, args.evidence, int(time.time())))


def score(db, name):
    cells = {(app, task): (points, evidence) for app, task, points, evidence in db.execute(
        "SELECT app, task, points, evidence FROM observations WHERE pass=? ORDER BY rowid",
        (name,),
    )}
    gaps = []
    totals = dict.fromkeys(APPS, 0)
    for task in TASKS:
        values = {}
        for app in APPS:
            points = cells.get((app, task), ("?", ""))[0]
            if points in ("?", "blocked"):
                gaps.append(f"{app}/{task} {points}")
            else:
                values[app] = int(points)
                totals[app] += int(points)
        if "rasputin" in values and (not values["rasputin"] or values["rasputin"] < max(values.values())):
            gaps.append(f"fix {task}")
    agents = latest(db, name)
    if not any(agent != "browser-suite" for agent, *_ in agents):
        gaps.append("no agent reports")
    if not any(agent == "browser-suite" for agent, *_ in agents):
        gaps.append("missing browser suite")
    gaps.extend(f"{a} {state}" for a, _, state, *_ in agents if state != "done")
    return cells, totals, gaps


def render(db):
    escape = html.escape
    parts = [Path(__file__).with_name("project_board.html").read_text(encoding="utf-8")]
    for name, target in db.execute("SELECT name, target FROM passes ORDER BY rowid DESC"):
        cells, totals, gaps = score(db, name)
        verdict = "Open" if gaps else "Parity reached"
        parts.append(f'<section><h2>{escape(name)} <span>{verdict}</span></h2><p>{escape(target)}</p>')
        parts.append('<div class="agents">')
        for agent, area, state, note, at in latest(db, name):
            stamp = time.strftime("%H:%M:%S", time.localtime(at))
            parts.append(f'<article><strong>{escape(agent)}</strong> <span class="{state}">{state}</span>'
                         f'<p>{escape(note)}</p><small>{escape(area)} · '
                         f'<time data-at="{at}">{stamp}</time></small></article>')
        parts.append('</div><h3>Skydive observations</h3><table><thead><tr><th>Workflow</th>')
        for app, label in APPS.items():
            count = sum(cells.get((app, t), ("?",))[0].isdigit() for t in TASKS)
            result = f"{totals[app]}/{2 * len(TASKS)}" if count == len(TASKS) else f"{count}/{len(TASKS)} tested"
            parts.append(f"<th>{label}<br><small>{result}</small></th>")
        parts.append("</tr></thead><tbody>")
        for task, label in TASKS.items():
            parts.append(f'<tr><th scope="row">{label}</th>')
            for app in APPS:
                value = cells.get((app, task), ("—", ""))[0]
                parts.append(f"<td>{value}</td>")
            parts.append("</tr>")
        parts.append("</tbody></table><details><summary>Evidence and recent updates</summary>")
        for (app, task), (value, evidence) in cells.items():
            parts.append(f"<p><b>{APPS[app]} · {TASKS[task]} ({value})</b> {escape(evidence)}</p>")
        for agent, state, note, at in db.execute(
            "SELECT agent,state,note,at FROM events WHERE pass=? ORDER BY rowid DESC LIMIT 30", (name,)
        ):
            parts.append(f'<p>{time.strftime("%H:%M:%S", time.localtime(at))} · '
                         f'{escape(agent)} · {state} · {escape(note)}</p>')
        parts.append("</details></section>")
    return "".join(parts) + "</main></body></html>"


def run(folder, args):
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "index.html"
    db = sqlite3.connect(folder / "board.sqlite3", timeout=10)
    try:
        initialize(db)
        with db:
            db.execute("BEGIN IMMEDIATE")
            report(db, args)
        # Serialize snapshots too, so a slow publisher cannot overwrite a newer view.
        with db:
            db.execute("BEGIN IMMEDIATE")
            pending = path.with_suffix(".tmp")
            pending.write_text(render(db), encoding="utf-8")
            pending.replace(path)
            _, totals, gaps = score(db, args.name)
            for agent, area, state, note, _ in latest(db, args.name):
                print(f"{agent} [{area}] {state} - {note}")
            print(path)
            if args.command == "check":
                print("OPEN - " + ", ".join(gaps) if gaps else f"PARITY - {totals}")
                return int(bool(gaps))
            return 0
    finally:
        db.close()


def required(value):
    if not value.strip():
        raise argparse.ArgumentTypeError("a non-empty value is required")
    return value.strip()


def parser():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(required=True, dest="command")
    for command in ("start", "update", "observe", "check"):
        sub = commands.add_parser(command)
        sub.add_argument("name", type=required, help="unique pass name")
        if command == "start":
            sub.add_argument("target", type=required, help="build, test conditions and app versions")
        if command == "update":
            sub.add_argument("agent", type=lambda value: required(value).casefold())
            sub.add_argument("area", type=lambda value: required(value).casefold())
            sub.add_argument("state", choices=STATES)
            sub.add_argument("note", type=required)
        if command == "observe":
            sub.add_argument("app", choices=APPS)
            sub.add_argument("task", choices=TASKS)
            sub.add_argument("points", choices=("0", "1", "2", "blocked"))
            sub.add_argument("evidence", type=required)
    return cli


if __name__ == "__main__":
    cli = parser()
    try:
        raise SystemExit(run(board_dir(), cli.parse_args()))
    except (ValueError, sqlite3.Error, OSError) as error:
        cli.error(str(error))
