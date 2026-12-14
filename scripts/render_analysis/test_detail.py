import unittest

from .detail import compare, check_controls
from .jobs import np


class DetailTests(unittest.TestCase):
    def setUp(self):
        y, x = np.indices((96, 96))
        image = np.repeat((x % 2).astype(np.float32)[..., None], 3, 2)
        self.image = .25 + .5*image
        self.noise = np.repeat(((y % 2)-.5).astype(np.float32)[..., None], 3, 2)

    def test_constant_offset_changes_bias_and_keeps_detail(self):
        row = compare(self.image, self.image, self.image+.125)
        self.assertAlmostEqual(row["bias"], .125*255, places=4)
        self.assertAlmostEqual(row["mae"], .125*255, places=4)
        self.assertAlmostEqual(row["slope"], 1., places=5)

    def test_detail_loss_and_empty_signal(self):
        flat = np.full_like(self.image, .5)
        self.assertIsNone(compare(flat, flat, self.image)["slope"])
        self.assertAlmostEqual(compare(self.image, self.image, flat)["slope"], 0., places=5)
        half = self.image*.5+.25
        self.assertAlmostEqual(compare(self.image, self.image, half)["slope"], .5, places=5)

    def test_independent_pattern_changes_energy_but_not_slope(self):
        row = compare(self.image, self.image, self.image+.125*self.noise)
        self.assertGreater(row["mae"], 10.)
        self.assertAlmostEqual(row["slope"], 1., places=5)

    def test_do_not_reward_shared_noise(self):
        a = self.image + self.noise*.2
        test = self.image + self.noise*.3
        self.assertGreater(compare(a, self.image, test)["slope"], 1.)
        self.assertAlmostEqual(compare(a, self.image, test, matched=True)["slope"], 1., places=5)

    def test_interventions(self):
        first = dict(name="original", samples=512, scramble=41, glossy=1., bump=[.22]*3, anisotropy=.38)
        trial = [first, dict(first, name="repeat", scramble=41 ^ 0x57347913),
                 dict(first, name="unblurred", glossy=0.), dict(first, name="no-bump", bump=[0.]*3),
                 dict(first, name="isotropic", anisotropy=0.)]
        args = [trial, [t["name"] for t in trial], dict(seed=41, samples=512)]
        check_controls(*args)
        trial[-1]["scramble"] = 42
        with self.assertRaisesRegex(ValueError, "isotropic"):
            check_controls(*args)

    def test_corruption(self):
        with self.assertRaises(ValueError):
            compare(self.image, self.image, self.image[1:])
        self.image[0, 0, 0] = np.inf
        with self.assertRaises(ValueError):
            compare(self.image, self.image, self.image)
