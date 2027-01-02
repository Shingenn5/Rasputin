"""Publish Codex work and read operator decisions without accessing chat transcripts."""
import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import secrets
import sqlite3
import time

from scripts import project_board as board


def setup(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS chat_work(
            pass TEXT PRIMARY KEY, thread TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS reviews(
            id INTEGER PRIMARY KEY, pass TEXT, agent TEXT, subject TEXT,
            options TEXT, choice INTEGER, feedback TEXT, decided INTEGER);
        CREATE TABLE IF NOT EXISTS examples(
            review INTEGER, slot INTEGER, image BLOB, PRIMARY KEY(review,slot));
    """)


def thread_key():
    thread = os.environ.get("CODEX_THREAD_ID")
    if not thread:
        raise ValueError("Start and read chat work inside the originating Codex thread.")
    return hashlib.sha256(thread.encode()).hexdigest()


def reviews(db, name):
    return [dict(row, options=json.loads(row["options"])) for row in db.execute(
        "SELECT * FROM reviews WHERE pass=? ORDER BY id DESC", (name,))]


def answer(db, name, data):
    review = db.execute("SELECT * FROM reviews WHERE pass=? AND id=?",
                        (name, data.get("review"))).fetchone()
    if not review or review["decided"] is not None:
        raise ValueError("This review is no longer open. Refresh to see the latest decision.")
    choice = data.get("choice")
    note = data.get("feedback", "")
    if type(choice) is not int or choice not in (0, 1, 2, 3):
        raise ValueError("Choose one of the three options or request changes.")
    if not isinstance(note, str) or len(note) > 500 or (choice == 0 and not note.strip()):
        raise ValueError("Describe the changes you want in 500 characters or less.")
    db.execute("UPDATE reviews SET choice=?,feedback=?,decided=? WHERE id=?",
               (choice, note.strip(), int(time.time()), review["id"]))
    return {}


def publish(db, name, agent, subject, options):
    if len(options) != 3:
        raise ValueError("Provide exactly three examples.")
    if not any(row[0] == agent for row in board.latest(db, name)):
        raise ValueError("Report this agent on the board first.")
    if db.execute("SELECT 1 FROM reviews WHERE pass=? AND agent=? AND decided IS NULL",
                  (name, agent)).fetchone():
        raise ValueError("This agent already has an open review.")
    descriptions = []
    images = []
    for title, detail, filename in options:
        if not title.strip() or not detail.strip() or len(title)>80 or len(detail)>300:
            raise ValueError("Provide short option titles and descriptions.")
        with Path(filename).open("rb") as stream:
            content = stream.read(4_000_001)
        if len(content)>4_000_000 or not content.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Each example must be a PNG up to 4 MB.")
        images.append(content)
        descriptions.append({"title":title, "detail":detail})
    key = db.execute("INSERT INTO reviews(pass,agent,subject,options) VALUES (?,?,?,?)",
                     (name, agent, subject, json.dumps(descriptions))).lastrowid
    db.executemany("INSERT INTO examples VALUES (?,?,?)",
                   [(key, i, img) for i,img in enumerate(images, 1)])
    return key


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    start = commands.add_parser("start")
    start.add_argument("title", type=board.required)
    propose = commands.add_parser("propose")
    propose.add_argument("name")
    propose.add_argument("agent", type=str.casefold)
    propose.add_argument("subject", type=board.required)
    propose.add_argument("--option", nargs=3, action="append", required=True, metavar=("TITLE","DETAIL","PNG"))
    decisions = commands.add_parser("decisions")
    decisions.add_argument("--review", type=int)
    decisions.add_argument("--wait", type=int, default=0)
    args = parser.parse_args()
    folder = board.board_dir()
    folder.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(folder/"board.sqlite3", timeout=10)) as db, db:
        db.row_factory = sqlite3.Row
        board.initialize(db)
        setup(db)
        if args.action == "decisions":
            thread = thread_key()
            until = time.monotonic()+min(args.wait,300)
            while True:
                rows = [r for work in db.execute("SELECT pass FROM chat_work WHERE thread=?", (thread,))
                        for r in reviews(db, work[0]) if args.review is None or r["id"]==args.review]
                if args.review is not None and not rows:
                    raise ValueError("Review not found in this conversation.")
                if time.monotonic() >= until or any(r["decided"] for r in rows):
                    print(json.dumps(rows))
                    return
                time.sleep(1)
        db.execute("BEGIN IMMEDIATE")
        if args.action == "start":
            name = "chat-"+secrets.token_hex(6)
            db.execute("INSERT INTO passes VALUES (?,?)", (name, args.title))
            db.execute("INSERT INTO chat_work VALUES (?,?)", (name, thread_key()))
            print(name)
        else:
            if not db.execute("SELECT 1 FROM chat_work WHERE pass=?", (args.name,)).fetchone():
                raise ValueError("Unknown chat work.")
            print(publish(db, args.name, args.agent, args.subject, args.option))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, sqlite3.Error) as error:
        raise SystemExit(str(error))
