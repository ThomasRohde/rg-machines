"""Verify the independent prediction of work at seeks, gaps and cuts."""
import unittest
from .repeatability import exposure_cost, schedule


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

    def test_shared_schedule_distinct_coverage(self):
        def run(coverage):
            rows = [receipt(3, [3, 2, 4], [3, 2, 4]), receipt(4, [4, 3], []),
                    receipt(5, [5, 6], [5, 6])]
            for entry in rows:
                entry["gpu"]["temporal"]["coverage"] = coverage
            return rows

        v = schedule([run(.6), run(.7)], self.cuts)
        self.assertEqual(v["generated"], 5)
        self.assertEqual(v["rows"][1], dict(index=4, needed=[4, 3], generated=[], coverage=[.6, .7]))
        self.assertEqual(v["rows"][2]["generated"], [5, 6])
        with self.assertRaisesRegex(ValueError, "coverage"):
            schedule([run(1.1), run(.7)], self.cuts)
        with self.assertRaisesRegex(ValueError, "windows"):
            schedule([run(.5), run(.8)[:-1]], self.cuts)
        with self.assertRaisesRegex(ValueError, "windows"):
            schedule([run(.5), [dict(index=3)]], self.cuts)

    def test_independent(self):
        rows = [{"index": 1}, {"index": 5, "gpu": {}}]
        v = exposure_cost(rows, self.cuts)
        self.assertEqual((v["first"], v["extra"]), (1, 0))
        self.assertFalse(v["filtered"])
        self.assertIsNone(schedule([rows, rows], self.cuts))

    def test_reject_incomplete_or_crosscut(self):
        for rows in ([receipt(4, [4, 3, 5], [4, 3, 5])], [receipt(3, [3, 2, 4], [3, 4])],
                     [receipt(3, [3, 2, 4], [3, 2, 4]), {"index": 5}], [{"index": 8}],
                     [{"index": 1}, {"index": 0}]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                exposure_cost(rows, self.cuts)
