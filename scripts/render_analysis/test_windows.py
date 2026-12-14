import math
import unittest
import numpy as np

from .moving_windows import corrected_mse, measure

from .window_plan import series, scramble, box, WIDTH, HEIGHT


class Windows(unittest.TestCase):
    def test_curves_bind_to_the_measured_job_even_after_sorting(self):
        from unittest.mock import patch
        from pathlib import Path
        from . import moving_windows as w
        doc = dict(schema="rg-window-analysis/1", mode="trials",
                   ids=["ref", "B", "A"], paths=[w.MODELS[0], "b", "a"],
                   views=[dict(title="Bell knob", frames=[56, 57], samples=4096,
                               results=[{"rgbMAE": i} for i in [3, 5, 6]])])
        group = [dict(job=s, id=s.upper(), order=[55, 56, 57]) for s in ("a", "b")]
        with patch.object(w, "read", return_value=dict(schema="rg-disc-test/1", observations=doc)), \
                patch.object(w, "analyze", return_value=(doc, [])) as run:
            def attach():
                w.attach_trials(Path("."), "x.json", "ref", group)
            attach()
            self.assertEqual([r["windows"][0]["trial"]["rgbMAE"] for r in group], [6, 5])
            self.assertEqual(group[0]["windows"][0]["baseline"]["rgbMAE"], 3)
            group[0]["id"] = "stale"
            with self.assertRaisesRegex(ValueError, "Different job"):
                attach()
            group[0]["id"] = "A"
            group[0]["order"].pop()
            with self.assertRaisesRegex(ValueError, "schedule"):
                attach()
            run.return_value = ({}, [])
            with self.assertRaisesRegex(ValueError, "Stale"):
                attach()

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


class Profile(unittest.TestCase):
    def test_linear_light_and_display_measure_different_regions(self):
        from .glint_profile import profile
        from .moving_windows import sun
        y = np.zeros((96, 96))
        y[44, 36] = 4
        y[45, 36] = 1.5
        y[45, 37] = 1
        y[0, 0] = 100
        display = np.zeros((96, 96, 3))
        display[0, 0, :] = 1
        r = profile(y, np.zeros_like(y), display, np.zeros_like(display))
        self.assertEqual((r["bright"], r["excess"], r["columns"][36]), (2, 3.5, 3.5))
        self.assertAlmostEqual(r["rgb"], 255 / (96*96))
        v = np.stack([y, y])
        expected = sun(v, np.zeros_like(v))
        self.assertEqual(expected["pixels"], r["count"])
        self.assertAlmostEqual(expected["pixel"], r["linear"])
        with self.assertRaises(ValueError):
            profile(y.T[:, :85], y, display, display)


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
