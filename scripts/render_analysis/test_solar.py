import unittest

from .solar import charge
from .disc_study import closure


class SolarBudget(unittest.TestCase):
    def setUp(self):
        self.built = dict(solarSamples=512, solarSha256="a"*64)
        self.settings = dict(width=16, height=8, experiment="footprint-facing-solar512-queue")
        self.item = dict(pixels=2, batches=1, cameraSamples=1024, seconds=.015)
        self.times = [dict(gpu=dict(trace=.7, solar=self.item))]

    def test_checks_the_independent_pilot_and_unmodified_energy(self):
        def measured(**updates):
            baseline = dict(groupError=1e-6, selection=dict(pixels=400), frame=14,
                            focus=dict(pixels=400, cameraSamples=64000, focused=7))
            return dict(records=[{**baseline, **updates}])
        closure(measured())
        for change in (dict(groupError=.001), dict(selection=dict(pixels=399)),
                       dict(focus=dict(pixels=400, cameraSamples=51200, focused=7)),
                       dict(focus=dict(pixels=400, cameraSamples=64000, focused=0))):
            with self.assertRaises(ValueError):
                closure(measured(**change))

    def test_separate_pilot_budgets_for_temporal_neighbours(self):
        plan = dict(self.built, solarSamples=65536,
                    solarFocus=dict(base=128, pilot=32, search=dict(budget=2**22, maximum=1024)))
        sizes = [578, 4100, 0]
        per_shutter = 578*1024 + 4100*512
        samples = per_shutter + (sum(sizes)-1)*128 + 65536
        item = dict(self.item, pixels=sum(sizes), focused=1, pilotBatches=2, batches=4,
                    cameraSamples=samples, exposurePixels=sizes)

        def audit(record, setup=plan):
            times = [dict(gpu=dict(trace=.7, solar=record, temporal=dict(generated=[0, 1, 2])))]
            return charge(setup, times, dict(width=1920, height=1080))

        usage = audit(item)
        self.assertEqual(usage["total"], samples)
        self.assertEqual(usage["focus"]["pilots"], per_shutter)
        for coverage in ([4678, 0, 0], [578, 4100], [578, 4100, True], [], [578, 4101, -1]):
            with self.assertRaises(ValueError):
                audit(dict(item, exposurePixels=coverage))
        with self.assertRaises(ValueError):
            audit(item, dict(plan, solarFocus=dict(base=128, pilot=32)))
        with self.assertRaises(ValueError):
            audit(dict(item, cameraSamples=samples-1))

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

    def test_rays_include_discarded_probes_and_count_either_budget_once(self):
        plan = dict(self.built, solarSamples=65536, solarFocus=dict(base=128, pilot=32))
        cfg = dict(self.settings, experiment="footprint-facing-hard-solar65536-guard-temporal")
        item = dict(self.item, focused=1, pilotBatches=1, batches=3, cameraSamples=65536+128+64)
        def run(v):
            return charge(plan, [dict(gpu=dict(trace=.1, solar=v))], cfg)
        usage = run(item)
        self.assertEqual(usage["total"], 65728)
        self.assertEqual(usage["focus"]["fraction"], .5)
        self.assertEqual(usage["focus"]["pilots"], 64)
        for changes in (dict(focused=2), dict(batches=2), dict(batches=1), dict(cameraSamples=65664)):
            with self.assertRaises(ValueError):
                run({**item, **changes})
        with self.assertRaises(ValueError):
            charge(dict(self.built, solarFocus=plan["solarFocus"]), self.times, self.settings)

    def test_temporal_pilot_lists_are_separate_for_each_generated_exposure(self):
        plan = dict(self.built, solarSamples=65536, solarFocus=dict(base=128, pilot=32))
        cfg = dict(self.settings, experiment="default")
        # A seek generates three exposures. Four pixels in total see glass,
        # two different exposures each contribute one near the sun.
        data = dict(self.item, pixels=4, focused=2, batches=7, pilotBatches=3,
                    cameraSamples=2*65536 + 2*128 + 4*32)
        def run(**patch):
            return charge(plan, [dict(gpu=dict(trace=.1, temporal=dict(generated=[14, 13, 15]),
                                               solar={**data, **patch}))], cfg)
        usage = run()
        self.assertEqual(usage["total"], data["cameraSamples"])
        self.assertEqual(usage["launches"], 7)
        self.assertEqual(usage["exposures"], 3)
        for changes in (dict(pilotBatches=0), dict(pilotBatches=4), dict(batches=4),
                        dict(pilotBatches=1), dict(batches=3), dict(pilotBatches=True)):
            with self.assertRaises(ValueError):
                run(**changes)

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
