"""Visible material measurements stay attached to the right scene and frame."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from . import materials
from .jobs import cv, np, read, write
from .regions import collect, matte


class Patch:
    settings = dict(rate=24, shutter=90)
    shape = (540, 960, 3)
    spec = {"input": "test"}
    indices = {14}

    def __init__(self, value):
        self.id = str(value)
        self.value = value

    def compatible(self, other):
        if self.settings != other.settings:
            raise ValueError("settings")

    def receipt(self, frame):
        record = dict(sha256=self.id)
        return dict(time=frame/24, cut=1, projection={}, png=record, exr=record)

    def pixels(self, receipt, linear=False):
        array = np.full(self.shape, .25, np.float32)
        array[:, 480:] = self.value
        return array


class SurfaceTests(unittest.TestCase):
    def setUp(self):
        files = TemporaryDirectory()
        self.addCleanup(files.cleanup)
        root = Path(files.name)
        self.folder = root / "masks"
        self.path = self.folder / "cpu-visibility" / "000014.png"
        self.path.parent.mkdir(parents=True)
        self.config = self.folder / "control.json"
        write(self.config, dict(source="test", rate=24, shutter=90, frames=[14]))
        ids = np.ones(Patch.shape, np.uint8)
        ids[:, 480:, 2] = materials.NAMES.index("Glass")
        cv.imwrite(str(self.path), ids)
        self.args = (root, root/"preview", dict(masks="masks", frames="14"), [Patch(.5), Patch(.4), Patch(.3)])

    def test_mask_and_display(self):
        ids = materials.interiors(self.path, 2)
        self.assertEqual(list(ids[10, 477:483]), [1, 255, 255, 255, 255, 11])
        rgba = matte(ids == 11)
        self.assertEqual(rgba[10, 482, 3], 0)
        self.assertGreater(rgba[10, 481, 3], rgba[10, 478, 3])
        data = collect(*self.args, None)
        self.assertFalse(data["high"])
        glass = next(row for row in data["rows"] if row["name"] == "Glass")
        self.assertEqual(glass["stats"][0]["pixels"], 478*540)
        self.assertAlmostEqual(glass["stats"][0]["lumaBias"], -.1)
        self.assertAlmostEqual(glass["stats"][1]["lumaMAE"], .2)
        self.assertEqual(glass["focus"], 14)

    def test_stale(self):
        with patch.object(materials, "analyze", wraps=materials.analyze) as track:
            data = collect(*self.args, Patch(.6))
            self.assertTrue(data["high"])
            self.assertEqual(collect(*self.args, Patch(.6)), data)
            self.assertEqual(track.call_count, 3)
            collect(*self.args, Patch(.7))
            self.assertEqual(track.call_count, 6)
            cache = self.args[1] / "surfaces" / "interiors.json"
            values = read(cache)
            values["values"][0]["summary"]["Glass"]["lumaMAE"] = .9
            write(cache, values)
            collect(*self.args, Patch(.7))
            self.assertEqual(track.call_count, 9)
            write(self.config, {**read(self.config), "shutter": 60})
            with self.assertRaisesRegex(ValueError, "identity"):
                collect(*self.args, Patch(.7))
