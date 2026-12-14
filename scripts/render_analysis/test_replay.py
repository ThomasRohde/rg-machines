"""A new run should stand on its own without the author's archived trials."""
import unittest
from contextlib import redirect_stdout, redirect_stderr
from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from .replay import STUDY, read, fresh, batches, run


class ReplayTests(unittest.TestCase):
    def test_wait_before_each_worker_only_for_explicit_runs(self):
        with TemporaryDirectory() as root, redirect_stdout(StringIO()), redirect_stderr(StringIO()):
            (Path(root)/"inputs").mkdir()
            args = ["--root", root, "--pilot"]
            with patch("scripts.render_analysis.replay.sp.run") as launch:
                run(args)
                self.assertNotIn("--idle", launch.call_args.args[0])
                with self.assertRaises(SystemExit):
                    run([*args, "--idle"])
                launch.side_effect = InterruptedError
                with self.assertRaises(InterruptedError):
                    run([*args, "--run", "--idle"])
                self.assertEqual(launch.call_args.args[0][-2:], ("--run", "--idle"))

    def test_pilot(self):
        src = read(STUDY)
        p = fresh(src, True, False)
        self.assertEqual(len(src["films"]), 4)
        self.assertEqual(batches(p), ["motion"])
        self.assertEqual(p["repeats"], [])
        self.assertFalse(p["trials"]["points"])
        self.assertEqual(len(p["films"][0]["shots"]), 5)
        self.assertNotIn("reference", p["films"][0])

    def test_full(self):
        src = read(STUDY)
        for film in src["films"]:
            film.update(audit="stale", motionErrors="stale")
        p = fresh(src, False, False)
        self.assertEqual(len(p["films"]), 4)
        self.assertEqual(len(p["repeats"]), 4)
        self.assertEqual({r["path"]: r["complete"] for r in p["repeats"]},
                         {f"repeat-{kind}{size}": "bell"+size
                          for kind in ("", "motion-") for size in ("4k", "hd")})
        groups = batches(p)
        self.assertEqual(len(groups), len(set(groups)))
        for v in ("baseline-hd", "native-hd", "baseline-4k", "native-4k", "room-hd", "room-4k",
                  "repeat-hd", "repeat-4k", "repeat-motion-hd", "repeat-motion-4k",
                  "room-ref512-hd", "room-ref512-4k", "ref256-hd",
                  "ref256-4k", "ref512-hd", "ref512-4k", "curve-4", "curve-96", "common"):
            self.assertIn(v, groups)
        for k in ("adjustments", "controls", "history", "ablations", "cache", "inventory"):
            self.assertNotIn(k, p)
        for film in p["films"]:
            self.assertNotIn("lpips", film["reference"])
            self.assertNotIn("surfaces", film)
            self.assertNotIn("motionErrors", film)
            self.assertNotIn("audit", film)
            self.assertEqual(film["lag"], {})
        self.assertTrue(all(f["reference"]["lpips"] for f in fresh(src, False, True)["films"]))
