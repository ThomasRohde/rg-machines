import unittest
from .preservation import confirm, projection_error, summarize


class Preservation(unittest.TestCase):
    def setUp(self):
        self.old = dict(format=1, input="film", assets="workshop", renderer="old",
                        settings={"width": 3840, "shutter": 90},
                        blender=dict(version="5.2", device="OPTIX", name="Laptop GPU", build="abc"))
        gpu = dict(**self.old["blender"], driver="xxx")
        self.new = dict(self.old, contract="rg-scene/1", backend="blender", blender=gpu, renderer="new")

    def test_explicit_legacy_compatibility(self):
        confirm(self.old, self.new)
        for key in ("format", "input", "assets", "settings", "backend", "contract"):
            with self.subTest(key), self.assertRaises(ValueError):
                confirm(self.old, {**self.new, key: "different"})
        for key in ("version", "device", "name", "build"):
            with self.subTest(key), self.assertRaises(ValueError):
                confirm(self.old, dict(self.new, blender={**self.new["blender"], key: "new device"}))

    def test_roundoff_requires_measured_comparison(self):
        point = [0.,1.,0.,.75,.4,1.,0.,0.,0.,1.]
        slightly = point.copy()
        slightly[3] += 1e-7
        settings = {"width": 3840, "height": 2160}
        row = dict(index=2, **projection_error({"ball":point},{"ball":slightly},settings))
        with self.assertRaisesRegex(ValueError, "measure"):
            summarize([row], False)
        result = summarize([row], True)
        self.assertAlmostEqual(result["pixels"], .000384)
        self.assertEqual(result["differingFrames"], [2])
        for k in ("pixels", "metres", "depth", "radians"):
            with self.assertRaises(ValueError):
                summarize([{**row, k:.1}], True)

    def test_pixel_limit_and_peak(self):
        import numpy as np
        from .archive_crops import locate
        error = np.zeros((2, 4, 3))
        error[1, 0] = [1., 1., 1.]
        error[1, 2] = [2., 2., 4.]
        self.assertEqual(locate(error, 1),
                         dict(x=2, y=1, channel="B", peak=4., overLimit=1, limit=1))

    def test_does_not_replace_repeat_test(self):
        with self.assertRaises(ValueError):
            confirm(self.new, self.new)
