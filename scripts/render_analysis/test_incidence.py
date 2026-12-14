import unittest

import numpy as np
from .incidence import lens, reconstruct


class ViewAngles(unittest.TestCase):
    def setUp(self):
        self.shot = dict(t=0., end=1., fov=90.,
                         frames=[dict(eye=[a,0,1], target=[a,0,0]) for a in (0.,1.)])
        self.ids = np.ones((25,25,3), np.uint8)

    def test_tilted_plane(self):
        y,x = np.indices((25,25))
        # Depth satisfies 1 = Z + 0.75 * X and X = view_u * Z.
        z = 1./(1+.75*2*(x-12)/25)
        mat, incidence, p = reconstruct(z, self.ids, self.shot, .5)
        self.assertAlmostEqual(incidence[12,12], .8)
        np.testing.assert_allclose(p[12,12], [.5,0.,0.])
        self.assertEqual(mat.sum(), 23*23)

    def test_object_edges(self):
        self.ids[4:10,14:19,0] = 2
        key, theta, _ = reconstruct(np.ones((25,25)), self.ids, self.shot, .5)
        self.assertFalse(key[5,13])
        self.assertFalse(key[5,14])
        self.assertTrue(key[5,15])
        self.assertEqual(theta[12,12], 1.)

    def test_single_key_at_pole(self):
        self.shot["frames"] = [dict(eye=[0,5,0], target=[0,0,0])]
        _, axes = lens(self.shot, .4)
        np.testing.assert_allclose(axes @ axes.T, np.eye(3), atol=1e-8)
