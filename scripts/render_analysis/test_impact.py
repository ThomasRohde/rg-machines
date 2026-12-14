"""Unfiltered sensor controls for the second look at the glass."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from .blender_impact import CASES, identity
from .impact import statistics
from .jobs import np
from .moving_windows import SIDE


class ImpactTest(unittest.TestCase):
    def test_aperture_fixed_at_centre(self):
        frames = np.ones((3, SIDE, SIDE, 3))
        frames[0, 48, 48] = 21
        frames[1, 48, 80] = 21
        frames[2, 79, 48] = 11
        stats = statistics(frames)
        np.testing.assert_allclose(stats["peak"], [21, 1, 11], atol=1e-10)
        np.testing.assert_allclose(stats["excess"], [20, 0, 10], atol=1e-10)
        self.assertAlmostEqual(stats["meanY"][0], stats["meanY"][1])

    def test_paired_omissions(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in ("job.f32", "job.json"):
                (root/name).write_bytes(b"fixture")
            info = identity(root)
            a, b = info["series"]
            self.assertEqual((a["first"], a["last"], b["first"], b["last"]), (22, 28, 39, 45))
            for case in CASES:
                candidate = identity(root, case)
                self.assertEqual(candidate["omit"], case)
                self.assertEqual(candidate["series"], [dict(a, first=24, last=24, seeds=a["seeds"][:2])])
            with self.assertRaises(ValueError):
                identity(root, "bad")
