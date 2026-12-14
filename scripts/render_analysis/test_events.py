"""Clock controls exercise the cut, the return and the two playback rates."""
from unittest import TestCase
from collections import Counter
from .events import verify_plan, ORDER


def plan():
    starts = [2018 / 240] * 4 + [23.814166666666665 - 1 / 24000, 23.814166666666665,
                                23.8167, 2.3166666666666664]
    tests = []
    for i, t in enumerate(starts):
        speed = .25 if i in (1, 3) else 1
        name = "Return landing 0.25x" if speed == .25 else "Breakfast Bell" if i == 7 else "Across the Room"
        cut = starts[5] if i in (5, 6) else t - 1
        tests.append(dict(slug=ORDER[i], time=t, cut=cut, speed=speed, name=name,
                          shutter=90 if 2 <= i <= 5 else 0, source=name))
    checks = [dict(source=key, frames=3*n, poses=n*10, visible=1,
                   worstPixels=.00061, worstMetres=1e-8, worstAngle=3e-7)
              for key, n in Counter(t["source"] for t in tests).items()]
    return dict(tests=tests, checks=checks)


class TestEvents(TestCase):
    def test_schedule(self):
        self.assertEqual(len(verify_plan(plan())), 8)

    def test_time_and_speed(self):
        for i, key, value in ((0, "time", 202/24), (3, "speed", 1), (5, "cut", 20.56),
                              (6, "time", 23.81), (4, "shutter", 0), (7, "name", "Across the Room")):
            doc = plan()
            doc["tests"][i][key] = value
            with self.subTest(i=i, key=key), self.assertRaises(ValueError):
                verify_plan(doc)

    def test_camera_failures(self):
        for key, value in (("visible", 0), ("frames", 1), ("worstPixels", 1.01),
                           ("worstMetres", .001), ("worstAngle", .00003)):
            doc = plan()
            doc["checks"][0][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                verify_plan(doc)
