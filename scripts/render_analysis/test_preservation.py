import unittest
from .preservation import confirm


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

    def test_does_not_replace_repeat_test(self):
        with self.assertRaises(ValueError):
            confirm(self.new, self.new)
