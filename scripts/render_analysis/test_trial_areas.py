import unittest

import numpy as np

from .trial_areas import matching, check_materials, pooled
from .coverage import describe


class TrialEvidence(unittest.TestCase):
    def test_pools_pixels(self):
        a = np.zeros((5, 3))
        b = np.zeros_like(a)
        a[1] = (2, 6, 6)
        b[1] = (1, 15, 75)
        b[3] = (1, 9, 27)
        rows = [describe(a), describe(b)]
        p = pooled(rows, 2)
        self.assertAlmostEqual(p[1]["mae"], 7/3)
        self.assertAlmostEqual(p[1]["rmse"], 3)
        self.assertEqual(p[3]["mae"], 3)
        self.assertIsNone(p[0]["mae"])
        rows[0][1]["mae"] = 20
        with self.assertRaisesRegex(ValueError, "Invalid footprint"):
            pooled(rows, 2)

    def test_areas(self):
        one = dict(finishes={"Glass": dict(pixels=42)}, aperture=[dict(name="Glass", pixels=2)])
        matching([one, one])
        with self.assertRaisesRegex(ValueError, "Regions"):
            matching([one, dict(one, aperture=[])])
        with self.assertRaisesRegex(ValueError, "Regions"):
            matching([one, dict(one, finishes={})])

    def test_detail_only_exists_in_one_frame(self):
        rows = [dict(name="Ivory", lumaMAE=e, lumaBias=-e, pixels=n, frame=i,
                     highPassCorrelation=c, ratioP50=1.)
                for e, n, i, c in [(.05, 15, 10, .8), (.01, 5, 11, None)]]
        report = dict(frames=[10, 11], pixels=20, share=.5, lumaMAE=.04, lumaBias=-.04,
                      ratioP50=1., highPassCorrelation=.8)
        d = dict(rows=rows, frames=[10, 11], erosionPixelsAt540p=2, summary={"Ivory": report})
        self.assertEqual(check_materials(d, 20)["Ivory"]["pixels"], 20)
        report["lumaMAE"] = .03
        with self.assertRaisesRegex(ValueError, "Stale Ivory"):
            check_materials(d, 20)
