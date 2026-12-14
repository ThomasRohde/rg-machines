import unittest

from .history_delta import np, BOUND, DEPTH, DIFFERENT, regions, samples, summary, optical_regions, expected_mask


class HistoryDelta(unittest.TestCase):
    def test_find_the_first_most_affected_edge(self):
        from .edge_review import crop, select_frame
        mask = np.zeros((10, 8), bool)
        mask[-2:, -3:] = True
        self.assertEqual(crop(mask, 3, 2), (5, 8))
        mask[:2, :3] = True
        self.assertEqual(crop(mask, 3, 2), (0, 0))
        with self.assertRaises(ValueError):
            crop(mask, 9, 2)
        rows = [dict(index=i, regions={"a": {"overOne": n}}) for i, n in [(5, 8), (3, 8), (2, 1)]]
        self.assertEqual(select_frame(rows, "a", set()), 3)
        self.assertEqual(select_frame(rows, "a", {3}), 5)
        with self.assertRaises(ValueError):
            select_frame(rows, "b", set())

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

    def test_aperture_outside_the_pinhole(self):
        labels = np.array([[[1, 1, 0], [2, 1, 1], [2, 7, 0], [3, 7, 1],
                            [3, 1, 4], [4, 11, 0], [4, 1, 2], [4, 17, 0]]], np.uint8)
        out = dict(optical_regions(labels))
        self.assertEqual(np.where(out["blurGlass"])[1].tolist(), [6])
        self.assertEqual(np.where(out["blurMetal"])[1].tolist(), [4])
        self.assertEqual(np.where(out["blurOther"])[1].tolist(), [1])

    def test_pair_has_identical_transport_and_requested_protection(self):
        same = "footprint-depth-hard-solar512"
        for suffix, name in (("", "pinhole"), ("-guard", "glass"), ("-shield", "optical")):
            self.assertEqual(expected_mask(same+"-queue", same+suffix+"-temporal"), name)
        self.assertIsNone(expected_mask("independent", "default"))
        for candidate in ("footprint-depth-hard-solar128-temporal", same+"-other-temporal",
                          "footprint-facing-hard-solar512-guard-temporal", same+"-queue"):
            with self.assertRaises(ValueError):
                expected_mask(same+"-queue", candidate)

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
