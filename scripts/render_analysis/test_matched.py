import unittest

from .matched import holdout, pool, sensitivity


class SensitivityTest(unittest.TestCase):
    def setUp(self):
        def row(values, contrast=.97):
            return dict(perFrame=values, flip=sum(values)/4, psnr=40, ssim=contrast, msSsim=.99,
                        deltaE76=.5, edgeF1=.98, relativeYMAE=.1)
        self.selection = dict(frames=[14, 41, 50, 56], modes=[
            dict(row([.25, .125, .125, .125], .995), mode="cinematic", selected=12)
        ], candidates=[
            dict(row([.1875]*4, .985), cap=24),
            dict(row([.125]*4), cap=12),
        ])

    def test_tied_caps_and_view_specific_effects(self):
        row, = sensitivity(self.selection)
        self.assertEqual(row["options"]["flip"]["cap"], 12)
        self.assertTrue(row["options"]["flip"]["spanned"])
        self.assertFalse(row["options"]["ssim"]["spanned"])
        self.assertEqual(row["options"]["ssim"]["cap"], 24)
        self.assertEqual([v["cap"] for v in row["omitted"]], [12, 24, 24, 24])
        self.assertAlmostEqual(row["heldOutMAE"], (.125 + 3*.0625)/4)
        self.assertEqual(self.selection["modes"][0]["selected"], 12)

    def test_fail_on_a_changed_or_incomplete_fit(self):
        mode = self.selection["modes"][0]
        for edit in (dict(perFrame=[.25]), dict(psnr=float("nan")), dict(selected=24)):
            with self.assertRaises(ValueError):
                sensitivity(dict(self.selection, modes=[{**mode, **edit}]))


class MotionTest(unittest.TestCase):
    def test_skip_both_neighbours_of_a_fitted_view(self):
        frames = list(range(10, 21))
        keep, start = holdout(frames)
        self.assertEqual([frames[i] for i in keep], [10, 11, 12, 13, 15, 16, 17, 18, 19, 20])
        self.assertEqual([frames[i] for i in start], [10, 11, 12, 15, 16, 17, 18, 19])
        self.assertEqual(holdout([1, 2, 4, 5]), ([0, 1, 2, 3], [0, 2]))
        for frames in ([], [14, 15], [12, 12, 13], [50, 49, 48], [13, 14, 15]):
            with self.assertRaises(ValueError):
                holdout(frames)

    def test_weight_by_support_and_separate_step_count(self):
        views = [dict(rows=[dict(name="A", error=[0, 0], change=[0])]),
                 dict(rows=[dict(name="A", error=[5, 5, 5], change=[6, 6])])]
        self.assertEqual(pool(views, ["A"]), [dict(name="A", error=3, change=4)])
        with self.assertRaises(ValueError):
            pool(views, ["B"])
