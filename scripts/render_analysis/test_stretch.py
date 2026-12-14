"""Ensure the lower sample tests use an ordinary, chronological release."""
import unittest
from .stretch import confirm_cost, expected, FULL


class CostTargetTests(unittest.TestCase):
    def test_release(self):
        ordinary = dict(backend="rust", native=dict(filter="oidn-quick", shader="release", lookup="v1"),
                        settings=dict(samples=40, denoiser="oidn-quick", threshold=.055, experiment="default"))
        copy = expected(ordinary, 4, "optix")
        self.assertEqual(copy["native"], dict(filter="optix", shader="release", lookup="v1"))
        self.assertEqual(copy["settings"], dict(samples=4, denoiser="optix", threshold=.055, experiment="default"))
        self.assertEqual(ordinary["settings"]["samples"], 40)
        self.assertEqual(ordinary["native"]["filter"], "oidn-quick")
        ordinary["settings"]["experiment"] = "fixed"
        with self.assertRaises(ValueError):
            expected(ordinary, 4, "optix")

    def test_continuous_schedule(self):
        cuts = {i: i//30 for i in FULL}
        times = []
        for i in FULL:
            need = [k for k in (i, i-1, i+1) if cuts.get(k) == cuts[i]]
            new = [k for k in need if k > i or i % 30 == 0]
            times.append(dict(index=i, gpu=dict(temporal=dict(frames=need, generated=new))))
        self.assertEqual(confirm_cost(times, cuts)["generated"], 120)
        with self.assertRaises(ValueError):
            confirm_cost(times[:-1], cuts)
        with self.assertRaises(ValueError):
            confirm_cost([dict(index=i) for i in FULL], cuts)
