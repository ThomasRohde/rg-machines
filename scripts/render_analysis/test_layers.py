from copy import deepcopy
import unittest

from .plot_layers import FINISHES, MODELS, match, stops


class LayerTests(unittest.TestCase):
    def setUp(self):
        rows = [dict(name=name, tilt=i % 8, reference=[1., .5, .25],
                     native=[1., .5, .25], error=0.,
                     light=[(i // 8) * 5, 75.] if i < 100 else None, incoming=[0., 0., 1.])
                for name in FINISHES for i in range(108)]
        self.data = {model: dict(rows=deepcopy(rows), cycles="cycles") for model in MODELS}

    def test_isolate_conditions_and_models(self):
        row = self.data["closed"]["rows"][0]
        row.update(native=[.5]*3)
        row["error"] = stops(row["reference"], row["native"])
        stats = match(self.data)
        self.assertAlmostEqual(stats["sun"]["Mean"]["closed"], row["error"] / 700)
        self.assertEqual(stats["sun"]["Mean"]["balanced"], 0.)
        self.assertEqual(stats["world"]["Mean"]["closed"], 0.)

    def test_reject_broken_pairing_and_stale_score(self):
        row = self.data["view"]["rows"][0]
        row["native"][0] = 0.
        with self.assertRaisesRegex(ValueError, "angular error"):
            match(self.data)
        row["tilt"] = -30.
        with self.assertRaisesRegex(ValueError, "Patch changed"):
            match(self.data)
