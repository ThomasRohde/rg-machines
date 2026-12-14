"""Verify the independent prediction of work at seeks, gaps and cuts."""
import unittest
from .repeatability import exposure_cost


def receipt(i, keys, new):
    return {"index": i, "gpu": {"temporal": {"frames": keys, "generated": new}}}


class TestSelection(unittest.TestCase):
    def setUp(self):
        self.cuts = dict(enumerate([0, 0, 0, 0, 0, 1, 1, 1]))

    def test_seek_and_cut(self):
        rows = [receipt(1, [1, 0, 2], [1, 0, 2]), receipt(3, [3, 2, 4], [3, 4]),
                receipt(4, [4, 3], []), receipt(5, [5, 6], [5, 6]),
                receipt(6, [6, 5, 7], [7]), receipt(7, [7, 6], [])]
        v = exposure_cost(rows, self.cuts)
        self.assertEqual((v["first"], v["generated"], v["extra"]), (3, 8, 2))
        self.assertTrue(v["filtered"])

    def test_independent(self):
        rows = [{"index": 1}, {"index": 5, "gpu": {}}]
        v = exposure_cost(rows, self.cuts)
        self.assertEqual((v["first"], v["extra"]), (1, 0))
        self.assertFalse(v["filtered"])

    def test_reject_incomplete_or_crosscut(self):
        for rows in ([receipt(4, [4, 3, 5], [4, 3, 5])], [receipt(3, [3, 2, 4], [3, 4])],
                     [receipt(3, [3, 2, 4], [3, 2, 4]), {"index": 5}], [{"index": 8}],
                     [{"index": 1}, {"index": 0}]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                exposure_cost(rows, self.cuts)
