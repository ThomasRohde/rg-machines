import unittest

from .duration import estimate, model, resources


def data():
    return dict(count=120, order=list(range(120)), settings=dict(rate=24), wall=250.,
                first=12., encode=24., delivery=274.5, bytes=1200, films=240)


class Duration(unittest.TestCase):
    def test_setup_overhead_and_first_frame_are_counted_once(self):
        plan = model(data())
        self.assertEqual(plan["following"], 2.)
        self.assertEqual(plan["observed"]["deliverySeconds"], 274.5)
        self.assertEqual(plan["overhead"], .5)
        self.assertEqual([x["frames"] for x in plan["projections"]], [720, 1440])
        self.assertAlmostEqual(estimate(plan, 30)["deliverySeconds"], 12+719*2+144+.5)
        self.assertEqual(estimate(plan, 17)["totalBytes"], 17*24*12)
        self.assertLess(estimate(plan, 60)["deliverySeconds"], 2*estimate(plan, 30)["deliverySeconds"])

    def test_missing_costs_gaps_and_invalid_ranges(self):
        for item in (dict(first=270.), dict(delivery=250.), dict(order=list(range(1,121))),
                     dict(films=0), dict(encode=float("nan")), dict(count=0)):
            with self.assertRaises(ValueError):
                model({**data(), **item})
        with self.assertRaises(ValueError):
            estimate(model(data()), 0)

    def test_active_memory_is_a_separate_device_high_water_mark(self):
        class Job:
            def receipt(self, index):
                return {"peakAllocatedMiB": [120, 123, 123][index]}
        record = dict(native=True, count=3, order=[0, 1, 2], startup=dict(peakAllocatedMiB=114))
        resources([record], [Job()], False)
        self.assertEqual(record["bufferMiB"], 123)
        self.assertNotIn("duration", record)
        with self.assertRaises(ValueError):
            resources([{**record, "order":[2,1,0]}], [Job()], False)
