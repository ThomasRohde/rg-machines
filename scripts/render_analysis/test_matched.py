import unittest

from .matched import holdout, pool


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
