from copy import deepcopy
from unittest import TestCase
from unittest.mock import patch

import numpy as np

from .jobs import Job
from .scheduling import compatible, differences, pair_hashes, step_pair


class TestScheduling(TestCase):
    @patch("scripts.render_analysis.scheduling.paired")
    @patch("scripts.render_analysis.scheduling.stats")
    def test_scheduling_proof_rejects_mixed_pairs(self, read_stats, images):
        a = object.__new__(Job)
        a.id, a.settings = "before", {"samples": 96}
        a.spec = dict(input="film", native={"sha": "one"})
        a.shape = (8, 24, 3)
        b = deepcopy(a)
        b.id = "after"
        rec = {"projection": {}, "png": {"sha256": "p"}, "exr": {"sha256": "e"}}
        images.return_value = rec, rec
        same = dict(byteIdentical=True, changedPixels=0, max=0)
        row = dict(index=2, hashes=pair_hashes(rec, rec), png=same, exr=same, equalSPP=True)
        stats = dict(step=16, continuedPixels=61, frameDistribution=[{}], batches=2,
                     rows=6, trace=.2, delivery=1.)
        read_stats.side_effect = lambda j, order: dict(stats, step=24) if j.id == "after" else stats
        record = dict(schema="rg-schedules/1", source="film", native=a.spec["native"], settings=a.settings,
                      order=[2], control=stats, variants=[dict(stats, step=24, frames=[row])], exact=True)
        proof = step_pair(record, a, b, [2])
        self.assertEqual(proof["pixels"], 192)
        self.assertEqual(proof["step"], [16,24])
        row["hashes"]["png"][0] = "changed"
        with self.assertRaisesRegex(ValueError, "these frames"):
            step_pair(record, a, b, [2])
        row["hashes"] = pair_hashes(rec, rec)
        record["variants"][0]["continuedPixels"] += 1
        with self.assertRaisesRegex(ValueError, "telemetry"):
            step_pair(record, a, b, [2])

    def test_change_in_darkest_possible_code(self):
        a = np.zeros((2, 2, 3), np.float32)
        b = a.copy()
        b[0, 0, :2] = 1 / 65535
        delta = differences(a, b, False)
        self.assertEqual(delta["changedPixels"], 1)
        self.assertEqual(delta["max"], 1)
        self.assertAlmostEqual(delta["mean"], 2 / 12)

    def test_high_dynamic_range(self):
        a = np.full((2, 2, 3), 7.5, np.float32)
        b = a.copy()
        b[1, 0, 1] = 31.5
        self.assertEqual(differences(a, b, True), dict(max=24, mean=2, changedPixels=1))

    @patch("scripts.render_analysis.scheduling.read", return_value={"stats": {"order": [7, 0]}})
    def test_controlled_experiment(self, _read):
        from pathlib import Path
        a = object.__new__(Job)
        a.path = Path(".")
        a.indices = {0, 7}
        a.spec = dict(backend="rust", native=dict(sha="a"), renderer="abc")
        a.settings = dict(mode="production", experiment="default", samples=12)
        b = deepcopy(a)
        b.settings["experiment"] = "compact"
        self.assertEqual(compatible(a, b), [7, 0])
        b.settings["samples"] = 6
        with self.assertRaisesRegex(ValueError, "quality"):
            compatible(a, b)
        b.settings["samples"] = 12
        b.settings["experiment"] = "fixed"
        with self.assertRaisesRegex(ValueError, "estimator"):
            compatible(a, b)
        for origin, target in [("separate-queue","closed-queue"), ("closed-queue","hold-budget-queue")]:
            a.settings["experiment"] = origin
            b.settings["experiment"] = target
            self.assertEqual(compatible(a, b), [7, 0])
        b.settings["experiment"] = "closed-all-queue"
        with self.assertRaisesRegex(ValueError, "estimator"):
            compatible(a, b)
        startup = dict(queueStep=16, compact=True, transportSha256="identical")
        first = dict(stats=dict(order=[7, 0], readyEvent=dict(startup=startup)))
        second = deepcopy(first)
        test = second["stats"]["readyEvent"]["startup"]
        test["queueStep"] = 24
        a.settings["experiment"] = "footprint-film-queue"
        b.settings["experiment"] = "footprint-film-aligned-queue"
        _read.side_effect = [first, second]
        self.assertEqual(compatible(a, b), [7, 0])
        test["transportSha256"] = "other"
        _read.side_effect = [first, second]
        with self.assertRaisesRegex(ValueError, "transport"):
            compatible(a, b)
        b.settings["experiment"] = "footprint-film-joint-queue"
        with self.assertRaisesRegex(ValueError, "estimator"):
            compatible(a, b)
        b.spec["native"]["sha"] = "b"
        with self.assertRaisesRegex(ValueError, "native"):
            compatible(a, b)
