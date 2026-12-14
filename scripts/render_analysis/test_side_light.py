import unittest

import numpy as np

from .side_light import exact, floor, integrate, panel_pdf


class RectangularLight(unittest.TestCase):
    def test_exact(self):
        x,z = floor()
        code, blocked = integrate(x,z)
        used = (x > -4.1)
        np.testing.assert_allclose(code[used], exact(x,z)[used], rtol=2e-7)
        self.assertTrue((blocked[used] > 0).all())
        self.assertTrue((blocked[used] < code[used]).all())

    def test_proposal(self):
        u,w = np.polynomial.legendre.leggauss(40)
        for d, z in [(1.74, .32), (.5,-2.), (6., 1.33)]:
            p = panel_pdf(.12+u*1.375-z, (2.37+u*1.65)[:,None], d, z)
            self.assertAlmostEqual(float(w@p@w*1.375*1.65),1.,places=7)

    def test_solid_angle_and_inversion(self):
        from .panel_fit import response, infer
        for x,z in [(-2.66,.32),(-4.1,.1),(1.29,1.33),(-2.15,.59)]:
            f, total = response(x,z)
            self.assertAlmostEqual(total, exact(x,z), places=6)
            self.assertGreater(f(1.),f(.25))
            self.assertIsNone(infer(f,1.01))
            for chance in (.001,.053,.29,.86):
                self.assertAlmostEqual(infer(f,f(chance)),chance,places=8)
        f, _ = response(np.array([-2.66,-3]),.32)
        with self.assertRaises(ValueError):
            f(-.1)
        self.assertAlmostEqual(infer(f,f(.156)),.156,places=8)

    def test_power_weights(self):
        x = np.array([-3.5,-2.66,1.29])
        z = np.array([-.30,.32,1.33])
        light, selected = integrate(x,z)
        _, higher = integrate(x,z,probability=1.)
        self.assertTrue((selected<higher).all())
        self.assertTrue((higher<light).all())
        self.assertLess(selected[1]/light[1], selected[2]/light[2])

    def test_table_is_a_separate_scale(self):
        from .side_light import TABLE
        from .panel_fit import response
        x,z = floor(TABLE)
        use = (np.abs(x) < TABLE.extent) & (np.abs(z) < TABLE.z_max)
        exact_blue = exact(x, z, TABLE)
        estimated, _ = integrate(x, z, lamp=TABLE)
        np.testing.assert_allclose(estimated[use], exact_blue[use], rtol=2e-7)
        for _, u, v in TABLE.patches:
            _, total = response(u, v, lamp=TABLE)
            self.assertAlmostEqual(total, exact(u, v, TABLE), places=6)
