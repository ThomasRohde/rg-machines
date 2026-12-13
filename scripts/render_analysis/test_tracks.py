import unittest

from .tracks import origin


class WindowTest(unittest.TestCase):
    def test_integer_window(self):
        self.assertEqual(origin(.5, 3840, 352), 1744)
        self.assertEqual(origin(.49, 1920, 352), 765)
        for t in (0., .25, .6, .75, .99, 1.):
            left = origin(t, 1920, 352)
            self.assertIsInstance(left, int)
            self.assertTrue(0 <= left <= t*1920 <= left+352 <= 1920)

    def test_bad_crop(self):
        for u, w in [(-.01, 352), (1.01, 352), (float("nan"), 352), (0., -1), (.5, 1921)]:
            with self.assertRaises(ValueError):
                origin(u, 1920, w)
