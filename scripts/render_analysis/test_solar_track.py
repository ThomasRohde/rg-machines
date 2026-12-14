import unittest

import numpy as np

from .solar_track import FRAMES, CROP, measurements, lens


class SolarTrack(unittest.TestCase):
    def setUp(self):
        self.target = np.zeros((len(FRAMES), CROP, CROP))

    def test_constant_offset_changes_level_but_not_differences(self):
        a = measurements(self.target + .125, self.target)
        self.assertEqual((a["levelError"], a["motionError"]), (.125, 0))

    def test_mask_stays_on_projected_centre(self):
        moving = self.target.copy()
        moving[:, ~lens()] = 100
        moving[5, lens()] = 2
        a = measurements(moving, self.target)
        self.assertEqual(a["aboveOne"][5], 793)
        self.assertEqual(sum(a["aboveOne"]), 793)
        self.assertAlmostEqual(a["motionError"], .4)
        self.assertAlmostEqual(a["levelError"], 2/11)
        self.assertEqual(a["linearMAE"], a["levelError"])

    def test_invalid_images_stop_the_comparison(self):
        with self.assertRaises(ValueError):
            measurements(self.target[:-1], self.target)
        self.target[1, 0, 0] = np.nan
        with self.assertRaises(ValueError):
            measurements(self.target, self.target)
