import contextlib
from concurrent.futures import ThreadPoolExecutor
import io
from pathlib import Path
import sqlite3
import tempfile
import unittest

from scripts import project_board as board


class ProjectBoardTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.cli = board.parser()
        output = contextlib.redirect_stdout(io.StringIO())
        output.__enter__()
        self.addCleanup(output.__exit__, None, None, None)
        self.execute("start", "source <test>")

    def execute(self, command, *args):
        return board.run(self.folder, self.cli.parse_args([command, "pass", *args]))

    def page(self):
        return (self.folder / "index.html").read_text(encoding="utf-8")

    def test_concurrent_reporting_and_conflicting_claim(self):
        def claim(name):
            try:
                self.execute("update", name, "MODELS", "working", "Checking <script> & details")
                return name
            except ValueError:
                return None

        with ThreadPoolExecutor(2) as workers:
            winners = list(filter(None, workers.map(claim, ["alpha", "beta"])))
        self.assertEqual(len(winners), 1)
        self.assertIn("Checking &lt;script&gt; &amp; details", self.page())
        self.assertIn("source &lt;test&gt;", self.page())
        self.execute("update", winners[0], "models", "done", "Covered")
        self.execute("update", "next", "models", "working", "Retest")
        self.assertIn("Retest", self.page())

    def test_fresh_pass_cannot_inherit_or_reuse_scores(self):
        self.execute("observe", "lm", "picker", "2", "Visible menu")
        with self.assertRaises(sqlite3.IntegrityError):
            self.execute("start", "duplicate")
        board.run(self.folder, self.cli.parse_args(["start", "second", "new build"]))
        self.assertNotIn("Visible menu", self.page().split("</section>")[0])
        self.assertEqual(self.execute("check"), 1)

    def test_requires_each_peer_each_workflow_and_completed_work(self):
        self.execute("update", "qa", "windows", "testing", "Checking")
        for app in board.APPS:
            for task in board.TASKS:
                self.execute("observe", app, task, "2", "Fixture observation")
        self.assertEqual(self.execute("check"), 1)
        self.execute("update", "qa", "windows", "done", "Tested")
        self.assertEqual(self.execute("check"), 1)
        self.execute("update", "browser-suite", "browser-fixtures", "done", "Fixture suite passed")
        self.assertEqual(self.execute("check"), 0)
        self.execute("observe", "lm", "load", "blocked", "Missing weights")
        self.assertEqual(self.execute("check"), 1)
        self.execute("observe", "lm", "load", "1", "Recovered")
        self.execute("observe", "rasputin", "load", "1", "Extra step")
        self.assertEqual(self.execute("check"), 1)
        self.execute("observe", "unsloth", "load", "1", "Extra step")
        self.assertEqual(self.execute("check"), 0)
        for app in board.APPS:
            self.execute("observe", app, "load", "0", "All failed")
        self.assertEqual(self.execute("check"), 1)
