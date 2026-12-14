import unittest

from .blender_centres import ROOM, SOURCE, regions
from .centres import disjoint


class Holdout(unittest.TestCase):
    def test_edges_are_exclusive(self):
        for x, y, expected in [(96, 0, True), (0, 96, True), (95, 95, False),
                               (84, 20, False), (75, 107, True), (258, 90, True)]:
            first, second = [100, 100, 96, 96], [100+x, 100+y, 96, 96]
            self.assertEqual(disjoint(first, second), expected)
            self.assertEqual(disjoint(second, first), expected)

    def test_four_cuts_and_one_rail(self):
        for source, n, frames in [(ROOM, 4, 38), (SOURCE, 1, 7)]:
            groups = regions(source)
            self.assertEqual(len(groups), n)
            self.assertEqual(len({f for _, a, b in groups for f in range(a, b+1)}), frames)
        with self.assertRaises(ValueError):
            regions("another movie")
