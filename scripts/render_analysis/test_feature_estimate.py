from unittest import TestCase

import numpy as np

from .feature_estimate import kernel


class GuideEstimate(TestCase):
    def test_constant_gradient_step(self):
        y, x = np.indices((32, 48), dtype=np.float32)
        chart = np.stack([x / 48, y / 32, x > 21], axis=2)
        np.testing.assert_allclose(kernel(chart, 3), chart, atol=1e-6)

    def test_flat_noise(self):
        signal = np.random.default_rng(42).uniform(.2, .4, (64, 64, 3)).astype(np.float32)
        result = kernel(signal, 3)
        self.assertTrue(np.all((result >= .2) & (result <= .4)))
        self.assertLess(float(result.std()), float(signal.std()) / 2)

    def test_rotation(self):
        signal = np.random.default_rng(105).uniform(-1, 1, (21, 33, 3)).astype(np.float32)
        a = kernel(np.rot90(signal), 3)
        b = np.rot90(kernel(signal, 3))
        np.testing.assert_allclose(a[2:-2, 2:-2], b[2:-2, 2:-2], atol=5e-6)
