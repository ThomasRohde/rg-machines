import unittest

from .history_delta import np, BOUND, DEPTH, DIFFERENT, regions, samples, summary


class HistoryDelta(unittest.TestCase):
    def test_occluded_both_sides_is_stricter(self):
        a = np.full((100, 100), 11 | BOUND | DEPTH, np.uint32)
        b = a.copy()
        b[:50] = 11 | BOUND
        b[50:] = 11 | BOUND | DIFFERENT
        a[:, :50] = 7 | DEPTH
        r = dict(regions(a, b))
        self.assertEqual(int(r["hiddenBoth"].sum()), 4800)
        self.assertEqual(int(r["glass"].sum()), 4800)
        self.assertEqual(int(r["metal"].sum()), 4800)
        self.assertNotIn("hiddenBoth", dict(regions(a)))

    def test_weights_and_changes(self):
        a = np.ones((2, 2, 3), np.float32)
        b = a.copy()
        b[1, 0, 0] = 0
        mask = np.array([[True, True], [False, True]])
        rr = [dict(regions={"area": samples(a, a, b, m)}) for m in (mask, ~mask)]
        result = summary(rr)["area"]
        self.assertEqual(result["changed"], 1)
        self.assertEqual(result["overOne"], 1)
        self.assertEqual(result["peak"], 1.)
        self.assertAlmostEqual(result["filteredError"], 1/12)
        self.assertEqual(result["baseError"], 0.)
