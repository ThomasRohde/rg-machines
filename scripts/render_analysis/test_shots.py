import unittest

from .shots import collect


class Shots(unittest.TestCase):
    def setUp(self):
        self.frames = [2, 3, 5, 6, 7]
        self.cuts = [[2, 3, "Rail"], [5, 5, "Rail end"], [6, 6, "Bell"]]
        self.times = [[dict(index=f, seconds=scale*f, gpu=dict(samplesPerPixel=f))
                       for f in reversed(self.frames)] for scale in [4, 2, 1]]
        self.scores = [[dict(index=f, cut=int(f > 5), flip=f*.01, ssim=.999)
                        for f in self.frames] for _ in range(2)]
        for group in self.scores:
            for n in (1, 4):
                group[n].update(temporalMAE=.1, warpedMAE=.06 if n == 1 else None)

    def evaluate(self):
        return collect(self.frames, self.cuts, self.times, self.scores)

    def test_completion_intervals_are_joined_by_index(self):
        for row in self.times[2]:
            row["gpu"]["temporal"] = dict(coverage=.3, generated=[1, 2] if row["index"] == 2 else [3])
        rail, single, bell = self.evaluate()
        self.assertEqual(rail["cyclesSeconds"], 10)
        self.assertEqual(rail["native"][1]["meanSeconds"], 2.5)
        self.assertEqual(rail["native"][1]["generated"], 3)
        self.assertAlmostEqual(rail["native"][1]["coverage"], .3)
        self.assertEqual(rail["native"][0]["speedup"], 2)
        self.assertAlmostEqual(rail["native"][0]["flip"], .025)
        self.assertEqual(rail["native"][1]["warpedPairs"], 1)
        self.assertEqual(single["native"][0]["worst"], 5)
        self.assertIsNone(single["native"][1]["temporalMAE"])
        self.assertIsNone(bell["native"][0]["warpedMAE"])
        self.assertEqual(bell["native"][0]["spp"], 6.5)

    def test_reject_stale_temporal_pair(self):
        self.scores[1][2]["temporalMAE"] = .9
        with self.assertRaisesRegex(ValueError, "temporal"):
            self.evaluate()

    def test_reject_missing_boundary_or_duplicate(self):
        saved = self.cuts.pop(1)
        with self.assertRaisesRegex(ValueError, "schedule"):
            self.evaluate()
        self.cuts.insert(1, saved)
        self.times[0][-1]["index"] = 3
        with self.assertRaisesRegex(ValueError, "timings"):
            self.evaluate()

    def test_reject_featured_frame_outside_slice(self):
        self.cuts[0][1] = 5
        with self.assertRaisesRegex(ValueError, "Featured"):
            self.evaluate()
