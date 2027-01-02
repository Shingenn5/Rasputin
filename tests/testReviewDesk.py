import tempfile
import unittest
from pathlib import Path

from scripts.review_desk import Desk, git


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
