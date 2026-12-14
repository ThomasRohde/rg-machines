import unittest

from .solar import charge


class SolarBudget(unittest.TestCase):
    def setUp(self):
        self.built = dict(solarSamples=512, solarSha256="a"*64)
        self.settings = dict(width=16, height=8, experiment="footprint-facing-solar512-queue")
        self.item = dict(pixels=2, batches=1, cameraSamples=1024, seconds=.015)
        self.times = [dict(gpu=dict(trace=.7, solar=self.item))]

    def test_control_has_no_extra_work(self):
        self.assertIsNone(charge({}, [dict(gpu={})], {}))

    def test_coverage_counts_exposures_and_time_counts_deliveries(self):
        self.times[0]["gpu"]["temporal"] = dict(generated=[0, 1, 2])
        self.times.append(dict(gpu=dict(temporal=dict(generated=[]), trace=0.,
            solar=dict(pixels=0, batches=0, cameraSamples=0, seconds=0.))))
        usage = charge(self.built, self.times, self.settings)
        self.assertEqual(usage["total"], 1024)
        self.assertEqual(usage["perFrame"], 512)
        self.assertEqual(usage["coverage"], 2/(128*3))
        self.assertEqual(usage["seconds"], .0075)
        self.assertEqual(usage["exposures"], 3)

    def test_rejects_undeclared_or_inconsistent_costs(self):
        for config in [{}, dict(self.built, solarSamples=128), dict(self.built, solarSha256="")]:
            with self.assertRaises(ValueError):
                charge(config, self.times, self.settings)
        with self.assertRaises(ValueError):
            charge({}, self.times, {})
        for updates in [dict(seconds=.8), dict(seconds=float("nan")), dict(cameraSamples=0),
                        dict(batches=0), dict(pixels=129, cameraSamples=129*512), dict(pixels=2.)]:
            with self.assertRaises(ValueError):
                charge(self.built, [dict(gpu=dict(trace=.7, solar={**self.item, **updates}))], self.settings)
