import unittest

from .assemble import decisions


class DecisionLinks(unittest.TestCase):
    def setUp(self):
        def point(job):
            return dict(job=job, engine=2, binary="a", hostCode="b", shader="c", order=[11, 12], id=job+"-id")
        self.study = dict(name="Motion", historical=False, points=[point("a"), point("b"), point("c")])
        self.pair = dict(group="Motion", first="c", last="a")

    def test_links_follow_exact_jobs_even_when_reversed(self):
        selected = decisions([self.study], [self.pair])
        self.assertEqual(selected[0]["ids"], ["c-id", "a-id"])
        self.assertEqual(decisions([], []), [])

    def test_does_not_substitute_other_implementations(self):
        for key in ("engine", "binary", "hostCode", "shader", "order"):
            matched = self.study["points"][0].copy()
            self.study["points"][0][key] = "changed"
            with self.assertRaises(ValueError):
                decisions([self.study], [self.pair])
            self.study["points"][0] = matched

    def test_missing_duplicate_archived_and_self_pairs_do_not_work(self):
        for studies in ([], [self.study, self.study], [dict(self.study, historical=True)],
                        [dict(self.study, points=self.study["points"]*2)]):
            with self.assertRaises(ValueError):
                decisions(studies, [self.pair])
        for end in ("unknown", "c"):
            with self.assertRaises(ValueError):
                decisions([self.study], [dict(self.pair, last=end)])
