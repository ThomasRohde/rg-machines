import unittest

from .promotion import FRAMES, identity


class Promotion(unittest.TestCase):
    def setUp(self):
        self.a = dict(backend="rust", settings=dict(experiment="pilot-temporal", samples=40),
                      native=dict(binaryHash="A", shader="1", uuid="gpu"))
        self.b = dict(backend="rust", settings=dict(experiment="default", samples=40),
                      native=dict(binaryHash="B", shader="2", uuid="gpu"))
        self.first = dict(research=True, compact=True, temporal=True, historyMask="glass",
                          programCount=181, queueStep=8, varySeed=False, filter="CUDA",
                          reconstruction="Blackman-Harris", transportSha256="a"*64,
                          solarSamples=16384, solarFocus=dict(pilot=32, base=128), solarSha256="c"*64)
        self.final = dict(self.first, programCount=14, research=False)

    def test_release_can_change_its_binary_and_the_set_of_shaders(self):
        identity(self.a, self.b, self.first, self.final)
        self.assertEqual(len(FRAMES), 19)
        self.assertEqual((FRAMES[0], FRAMES[-1]), (11, 58))

    def test_release_cannot_change_sampling(self):
        for key, value in (("transportSha256", "d"*64), ("research", True),
                           ("historyMask", "optical"), ("queueStep", 16),
                           ("filter", "OptiX"), ("temporal", False), ("solarSamples", 4096),
                           ("solarFocus", None), ("varySeed", True), ("solarSha256", "b"*64)):
            with self.subTest(key=key), self.assertRaisesRegex(ValueError, "integrator"):
                identity(self.a, self.b, self.first, {**self.final, key: value})

    def test_changed_device_or_cap_is_rejected(self):
        for key, update in (("settings", dict(samples=32)), ("native", dict(uuid="other")),
                            ("native", dict(binaryHash="A")), ("native", dict(shader="1"))):
            with self.subTest(key=key), self.assertRaises(ValueError):
                final = {**self.b, key: {**self.b[key], **update}}
                identity(self.a, final, self.first, self.final)
