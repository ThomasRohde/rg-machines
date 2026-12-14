"""Native and independent raw records have to agree even for small windows."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
import numpy as np

from .jobs import write
from .media import checksum
from .native_windows import FILM, compare, controls


class UnitGrade:
    def applyRGB(self, values):
        pass


class TestSensor(TestCase):
    def test_linear_mean(self):
        raw = np.full((96, 96, 3), .5, np.float32)
        refs = np.stack((raw*0, raw*2))
        test, shown = compare(UnitGrade(), refs, raw)
        self.assertAlmostEqual(test["meanY"], .5, places=5)
        self.assertEqual(test["rgbMAE"], 0)
        self.assertEqual(test["excess"], 0)
        self.assertEqual(shown.shape, raw.shape)

    def test_registered_exposures(self):
        with TemporaryDirectory() as d:
            folder = Path(d)
            fixture = dict(shutter=90, seed=41)
            job = dict(fixture, preset="cinema-4k", frames=[24], samples=2048, width=3840,
                       height=2160, experiment=FILM[0], denoiser="off")
            (folder / "job.f32").write_bytes(b"test")
            witness = dict(source="film", motion=checksum(folder / "job.f32"), device="device")
            windows = [[24, 2119, 776, 96, 96]]
            write(folder / "job.json", job)
            write(folder / "control.json", dict(poses=witness["motion"], seed=41, samples=2048,
                  schema="rg-detail/1", source="film", windows=windows, kernels=list(FILM)))
            write(folder / "native.json", dict(seed=41, samples=2048, schema="rg-detail-native/1",
                  renders=[dict(kernel=k) for k in FILM], windows=windows,
                  smooth="angle", device={"name": "device"}))
            for k in FILM:
                np.zeros((96, 96, 3), np.float32).tofile(folder / f"{k}-24.f32")
            self.assertEqual(len(controls(folder, fixture, witness, FILM, windows)[1]), 2)
            with self.assertRaises(ValueError):
                controls(folder, fixture, witness, FILM, [[24, 2120, 776, 96, 96]])
            with self.assertRaises(ValueError):
                controls(folder, fixture, witness, FILM[::-1], windows)
            np.full((96, 96, 3), np.nan, np.float32).tofile(folder / f"{FILM[1]}-24.f32")
            with self.assertRaises(ValueError):
                controls(folder, fixture, witness, FILM, windows)
