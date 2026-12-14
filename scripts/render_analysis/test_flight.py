import unittest
import numpy as np
from .flight import seed, statistics, summarize, LIMITS, METHODS, FRAMES


class FlightTests(unittest.TestCase):
    def test_ref_variance_estimated_across_independent_streams(self):
        refs = np.stack([np.full((2, 3), k/2) for k in (0, 1, 2)])
        result = statistics(refs[0], refs)
        self.assertAlmostEqual(result["absolute"], .5)
        self.assertAlmostEqual(result["bias"], -.5)
        self.assertAlmostEqual(result["squared"], .25)
        self.assertAlmostEqual(result["refMeanVariance"], 1/12)
        self.assertEqual(len(set(map(seed, [0, 1, 2, *range(11,17)]))), 9)

    def test_summary_exact_count(self):
        t = [dict(name=name, limit=cap, peak=n, absolute=7, seconds=.001,
                  cameraSamples=50, squared=10, refMeanVariance=2)
             for n in range(3) for name in METHODS for cap in LIMITS]
        views = [dict(trials=t) for _ in range(2*len(FRAMES))]
        rows = list(summarize(dict(views=views), LIMITS[1]))
        self.assertEqual(len(rows), 4)
        self.assertEqual(rows[1]["ms"], 1)
        self.assertEqual(rows[1]["peak"], 2)
        self.assertEqual(rows[2]["corrected"], 8)
        with self.assertRaises(ValueError):
            list(summarize(dict(views=views[:-1]), LIMITS[1]))
