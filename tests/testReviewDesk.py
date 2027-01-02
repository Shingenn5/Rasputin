from contextlib import closing
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import json
import time
from pathlib import Path

from scripts.review_desk import Desk, git
from scripts import review_jobs as jobs


class ReviewDeskTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        git(self.root, "init")
        git(self.root, "config", "user.name", "Test")
        git(self.root, "config", "user.email", "qa@example.invalid")
        git(self.root, "config", "commit.gpgsign", "false")
        self.commit(self.root, "base")
        self.desk = Desk(self.root, self.root / ".cache")
        self.call("start", target="Testing")
        self.call("add", title="Change", goal="Test", owner="dev")
        self.call("prepare")
        self.idea = self.root / ".worktrees/idea-1"
        self.preview = self.root / ".worktrees/preview-1"

    def call(self, action, **params):
        return self.desk.request({"action": action, "pass": "test", "id": 1, **params})

    def commit(self, path, value, name="sample"):
        (path / name).write_text(value, encoding="utf8")
        git(path, "add", name)
        git(path, "commit", "-m", "fixture")

    def apply(self, **params):
        review = self.call("review", **params)
        return self.call("confirm", revision=review["revision"], **params)

    def test_apply_undo_reapply_preserves_other_work(self):
        (self.root / "sample").write_text("staged")
        git(self.root, "add", "sample")
        (self.root / "sample").write_text("unsaved")
        self.commit(self.idea, "edited")
        self.assertIn("+edited", self.call("review")["diff"])
        self.apply()
        self.assertEqual((self.preview / "sample").read_text(), "edited")
        self.call("add", title="Second", goal="Independent", owner="qa")
        self.call("prepare", id=2)
        self.commit(self.root / ".worktrees/idea-2", "extra", "another")
        self.apply(id=2)
        self.apply()
        self.assertEqual((self.preview / "sample").read_text(), "base")
        self.assertEqual((self.preview / "another").read_text(), "extra")
        self.apply()
        self.assertEqual((self.preview / "sample").read_text(), "edited")
        self.assertEqual(git(self.root, "show", ":sample"), "staged")
        self.assertEqual((self.root / "sample").read_text(), "unsaved")

    def test_stale_or_dirty_review(self):
        with self.assertRaisesRegex(ValueError, "No changes"):
            self.call("review")
        self.commit(self.idea, "one")
        revision = self.call("review")["revision"]
        self.commit(self.idea, "two")
        with self.assertRaisesRegex(ValueError, "moved"):
            self.call("confirm", revision=revision)
        (self.preview / "extra").write_text("untouched")
        with self.assertRaisesRegex(ValueError, "Uncommitted"):
            self.call("review")
        self.assertEqual((self.preview / "sample").read_text(), "base")

    def test_conflict_does_not_start_a_merge(self):
        self.commit(self.idea, "one")
        self.commit(self.preview, "two")
        with self.assertRaises(ValueError):
            self.call("review")
        self.assertEqual(git(self.preview, "status", "--porcelain"), "")
        self.assertEqual((self.preview / "sample").read_text(), "two")

    def test_parking_does_not_delete(self):
        self.call("park")
        with self.assertRaisesRegex(ValueError, "Restore"):
            self.call("prepare")
        self.call("park")
        self.assertTrue(self.idea.is_dir())
        self.assertEqual(self.call("read")["ideas"][0]["parked"], 0)

    def test_worker_claim_and_revision_bound_evidence(self):
        self.commit(self.idea, "candidate")
        revision = self.call("review")["revision"]
        with patch("scripts.review_desk.threading.Thread") as thread:
            self.call("test")
            thread.return_value.start.assert_called_once()
            with self.assertRaisesRegex(ValueError, "current run"):
                self.call("launch")
            with self.assertRaisesRegex(ValueError, "current run"):
                self.call("confirm", revision=revision)
        with closing(sqlite3.connect(self.desk.db)) as db, db:
            db.execute("UPDATE runs SET kind='Browser',state='blocked',revision=?", (json.dumps(revision),))
        self.assertTrue(self.call("review")["matching"])
        self.commit(self.idea, "replacement")
        self.assertFalse(self.call("review")["matching"])
        with self.assertRaisesRegex(ValueError, "moved"):
            self.call("confirm", revision=revision)

    def test_unsafe_manifest_rejected_before_staging(self):
        tip = git(self.idea, "rev-parse", "HEAD")
        for entry in ("../outside.md", ".env", ".git/config", "bad.exe", "BLOCKED"):
            with self.assertRaises(jobs.Blocked):
                jobs.checkpoint(self.idea, [entry], 1, tip)
        self.assertEqual(git(self.idea, "status", "--porcelain"), "")

    def test_stale_job_and_invalid_screen(self):
        with self.assertRaisesRegex(ValueError, "screen"):
            self.call("launch", screen="file:///bad")
        self.assertFalse(jobs.active({"state":"done"}))
        with closing(sqlite3.connect(self.desk.db)) as db, db:
            db.execute("INSERT INTO runs(idea,state,stamp) VALUES(1,'testing',?)", (time.time()-300,))
        self.assertEqual(self.call("read")["ideas"][0]["run"]["state"], "blocked")
