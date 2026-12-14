import unittest

from .board import estimate, preflight


def readings(n, start=0.5, power=lambda t: 50):
    return [dict(seconds=t+start, watts=power(t+start)) for t in range(n)]


class BoardTest(unittest.TestCase):
    def test_preflight_separates_load_before_and_after_wait(self):
        self.assertIsNone(preflight({}))
        data = dict(adapter=0, limit=20, samples=8, peak=97, seconds=52., priorPercent=[11, 0, 20])
        self.assertEqual(preflight({"preflight": data}), data)
        for override in (dict(priorPercent=[20, 99, 1]), dict(samples=2), dict(peak=3),
                         dict(seconds=-1), dict(priorPercent=[0, 1]), dict(priorPercent=[None]*3)):
            with self.assertRaisesRegex(ValueError, "idle"):
                preflight({"preflight": {**data, **override}})

    def test_constant(self):
        r = estimate(readings(60), 60., 120)
        self.assertAlmostEqual(r["perFrameJ"], 25.)
        self.assertAlmostEqual(r["boardWh"], 50/60)
        self.assertAlmostEqual(r["coverage"], 59/60)
        self.assertEqual(r["medianPeriod"], 1.)
        self.assertEqual(r["longestGap"], 1.)

    def test_linear_and_irregular(self):
        samples = readings(101, 0., lambda t: 10+t/2)
        samples[50]["watts"] = None
        samples[20].update(seconds=20.73, watts=10+20.73/2)
        r = estimate(samples, 100., 10)
        self.assertAlmostEqual(r["perFrameJ"], 350.)
        self.assertAlmostEqual(r["meanWatts"], 35.)
        self.assertAlmostEqual(r["coverage"], 1.)
        self.assertAlmostEqual(r["longestGap"], 2.)

    def test_incomplete(self):
        a = readings(100)
        for group in ([], a[:1], a[:7], a[:-4], a[3:], a[:50]+a[55:]):
            self.assertIsNone(estimate(group, 100., 1)["boardWh"])
        self.assertIsNone(estimate(a[:7], 7., 1)["boardWh"])

    def test_partial_does_not_convert_missing_time_to_power(self):
        points = readings(100)
        measured = estimate(points[:50] + points[55:], 100., 12)
        self.assertIsNone(measured["boardWh"])
        self.assertIsNone(measured["meanWatts"])
        self.assertIsNone(measured["perFrameJ"])
        self.assertEqual(measured["gaps"], 1)
        self.assertEqual(measured["sampledSeconds"], 93.)
        self.assertAlmostEqual(measured["sampledWh"], 50*93/3600)
        self.assertIsNone(estimate([], 100., 1)["sampledWh"])
        self.assertIsNone(estimate(points[:1], 100., 1)["sampledWh"])

    def test_reject(self):
        for s in (readings(10)[::-1], readings(12), readings(5, power=lambda t: float("nan"))):
            with self.assertRaises(ValueError):
                estimate(s, 10., 10)
