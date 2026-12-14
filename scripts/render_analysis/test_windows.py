import math
import unittest
import numpy as np

from .moving_windows import corrected_mse, measure

from .window_plan import series, scramble, box, WIDTH, HEIGHT


class Windows(unittest.TestCase):
    def test_positions(self):
        groups = list(series())
        self.assertEqual(len(groups), 6)
        for group in groups:
            key = group["key"]
            x, y = group["offset"]
            expected = [WIDTH//2+x-48, HEIGHT//2+y-48, 96, 96]
            self.assertEqual(box(group, {key: [0, 0, 0, .5, .5]}), expected)
            with self.assertRaises((ValueError, OverflowError)):
                box(group, {key: [0, 0, 0, math.nan, .5]})
            with self.assertRaises(ValueError):
                box(group, {key: [0, 0, 0, 1.1, 0]})

    def test_separate_series(self):
        frames = [n for s in series() for n in range(s["first"], s["last"]+1)]
        runs = [(n, scramble(52, i)) for s in series()
                for n in range(s["first"], s["last"]+1) for i in s["seeds"]]
        self.assertEqual(len(frames), len(set(frames)))
        self.assertEqual(len(frames), 51)
        self.assertEqual(len(runs), 113)
        self.assertEqual(len(set(runs)), len(runs))
        old = {scramble(52, i) for i in (0, 37, 38, 39)}
        self.assertFalse(old.intersection(s for _, s in runs))


class Estimates(unittest.TestCase):
    def test_signed_correction(self):
        # The corrected quantity is also the average product of the
        # residuals from two distinct runs. It can legitimately be negative.
        runs = np.array([[0, 3, 5], [2, 4, -1]], dtype=np.float64)
        candidate = np.array([3, 2])
        for a, b in ((candidate, runs), (np.diff(candidate), np.diff(runs, axis=0))):
            diff = a[:, None]-b
            expected = np.mean([diff[:, i]*diff[:, j] for i in range(3) for j in range(i)])
            values = corrected_mse(a, b)
            self.assertAlmostEqual(values["corrected"], expected)
            self.assertLess(values["corrected"], 0)
        with self.assertRaises(ValueError):
            corrected_mse(candidate, runs[:, :1])
        with self.assertRaises(ValueError):
            corrected_mse(candidate, runs[:1])

    def test_correlation_and_change(self):
        class Neutral:
            def applyRGB(self, rgb):
                self.shape = rgb.shape

        base = np.full((3, 96, 96, 3), 0.25, dtype=np.float32)
        runs = np.stack((base-0.125, base+0.125), axis=1)
        cpu = Neutral()
        report, _, _ = measure("Sun on glass", base+.125, runs, cpu)
        self.assertEqual(cpu.shape, (3*96*96, 3))
        self.assertEqual(report["changeMAE"], 0)
        self.assertAlmostEqual(report["rgbMAE"], 255*.125)
        self.assertAlmostEqual(report["yMSE"]["corrected"], 0)
        self.assertAlmostEqual(report["changeYMSE"]["varianceOfMean"], 0)
        self.assertEqual(report["aperture"]["pixels"], 3205)
        moving = base.copy()
        moving[1] += .125
        report, _, _ = measure("Sun on glass", moving, runs, cpu)
        self.assertAlmostEqual(report["aperture"]["motion"], .125)
        self.assertAlmostEqual(report["changeMAE"], 255*.125)
