import unittest

from .calibration import ORDER, batch_names, cycles, nearest, order


class CalibrationTests(unittest.TestCase):
    def setUp(self):
        self.points = [dict(cap=c, flip=1 / (c+1)) for c in ORDER]

    def test_registered_grid_and_selection(self):
        self.assertEqual(list(order("hd")), list(reversed(order("4k"))))
        self.assertEqual(sorted(ORDER), [2, 4, 6, 8, 10, 12, 16, 20, 24, 28, 32, 40, 48, 64, 96])
        for p in self.points:
            self.assertEqual(nearest(self.points, p["flip"]), p["cap"])
        self.assertEqual(nearest(self.points, 0), 96)
        self.assertEqual(nearest(self.points, 1), 2)
        tied = [dict(cap=c, flip=.25 if c == 40 else .5 if c == 8 else .99) for c in ORDER]
        self.assertEqual(nearest(tied, .375), 8)
        # No interpolation and no assumption of monotonicity.
        self.assertEqual(nearest(tied, .36), 40)
        self.assertEqual(batch_names("4k", [16, 16]), [("matched-film-4k-16", "matched-room-4k-16")])

    def test_rejects_bad_scores_or_partial_controls(self):
        for changed in [self.points[:-1], self.points + self.points[:1],
                        self.points[:-1] + [dict(cap=ORDER[-1], flip=float("nan"))]]:
            with self.assertRaises(ValueError):
                nearest(changed, .02)
        with self.assertRaises(ValueError):
            nearest(self.points, -1)

    def test_hold_everything_else_fixed(self):
        baseline = dict(backend="blender", blender=dict(device="OPTIX"), input="bell", renderer="a",
                        settings=dict(samples=96, threshold=.018, shutter=90, width=3840))
        settings = {**baseline["settings"], "samples": 16}
        changed = {**baseline, "settings": settings}
        cycles(baseline, changed, 16)
        for wrong in [dict(renderer="b"), dict(input="other"), dict(blender=dict(device="CPU")),
                      *[dict(settings={**settings, k: v}) for k, v in
                        [("threshold", .055), ("shutter", 0), ("width", 1920), ("samples", 24)]]]:
            with self.assertRaises(ValueError):
                cycles(baseline, {**changed, **wrong}, 16)
