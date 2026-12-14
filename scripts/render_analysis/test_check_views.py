"""Audit the frames and metrics kept out of the Cycles calibration."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from .check_views import CHECK, combine, selection
from .jobs import write
from .patch_scores import MODEL, CALIBRATION, verified


class CheckViewsTest(unittest.TestCase):
    def test_quarter_shot_offsets(self):
        values = [0]*39 + [1]*7 + [2]*8 + [3]*66
        self.assertEqual(selection(values), [39, 7, 8, 66])
        self.assertEqual(CHECK, [9, 29, 40, 44, 48, 52, 70, 103])
        values[39] = 0
        with self.assertRaisesRegex(ValueError, "cut list"):
            selection(values)

    def test_weight_by_duration(self):
        summary = combine([.4, .6, 0, 0, 0, 0, 1, 1], [39, 7, 8, 66])
        self.assertEqual(summary["uniform"], .375)
        self.assertEqual(summary["byDuration"], (39*.5+66)/120)
        with self.assertRaises(ValueError):
            combine([1, 2, 3], [1, 2, 3, 4])

    def test_per_patch_integrity(self):
        class Fixture:
            shape, id, indices = (1080, 1920, 3), "test", {24}

            def compatible(self, other):
                assert self.shape == other.shape

        job = Fixture()
        row = dict(index=24, patchMean=.0625, patches=[0]*15+[1])
        doc = dict(schema="rg-patch-lpips/1", scores=[row], mean=.0625, weights=[MODEL, CALIBRATION],
                   reference=job.id, test=job.id, patchSize=[480, 270], device="cpu",
                   model="SqueezeNet 1.1 LPIPS v0.1")
        with TemporaryDirectory() as tmp:
            path = Path(tmp)/"scores.json"
            write(path, doc)
            self.assertEqual(verified(path, job, job, [24]), doc)
            for change in (dict(weights=[]), dict(patchSize=[480, 300]), dict(test="other"),
                           dict(mean=.25), dict(scores=[dict(row, patches=[.0625])]),
                           dict(scores=[dict(row, index=25)]), dict(scores=[dict(row, patchMean=.25)])):
                write(path, {**doc, **change})
                with self.subTest(change=change), self.assertRaises(ValueError):
                    verified(path, job, job, [24])
