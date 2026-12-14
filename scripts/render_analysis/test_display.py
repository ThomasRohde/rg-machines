"""Separate changes in colour labels from the actual pixel differences."""
import math
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import cv2 as cv
import numpy as np
from PIL import Image

from . import display_check as display
from .media import save_display_png, srgb8


class DisplayTest(unittest.TestCase):
    def test_exact_rgb_values_and_colour_space(self):
        for depth in (8, 16):
            # Include every code at least once with different R, G and B.
            r = np.arange(2**depth, dtype=f"uint{depth}").reshape(-1, 128)
            rgb = np.stack([r, r[:, ::-1], r[::-1]], axis=2)
            with TemporaryDirectory() as dest:
                path = Path(dest) / "proof" / "master.png"
                save_display_png(path, rgb)
                with Image.open(path) as image:
                    self.assertAlmostEqual(image.info["gamma"], 1 / 2.4, places=5)
                    self.assertEqual(image.info["chromaticity"], (.3127, .329, .64, .33, .3, .6, .15, .06))
                    image.verify()
                self.assertEqual(path.read_bytes()[37:45], b"cICP\x01\x01\x00\x01")
                raw = cv.imread(str(path), cv.IMREAD_UNCHANGED)
                self.assertEqual(raw.dtype, rgb.dtype)
                np.testing.assert_array_equal(raw[:, :, ::-1], rgb)

    def test_contact_print_transfer(self):
        a = np.linspace(0., 1., 65536, dtype=np.float32)
        b = srgb8(a)
        self.assertEqual(b.dtype, np.uint8)
        self.assertEqual((b[0], b[-1]), (0, 255))
        self.assertTrue((b[:-1] <= b[1:]).all())
        # The upper branch is affine because the two power terms cancel.
        upper = a > .1
        self.assertLess(float(np.max(abs(b[upper] - 255 * (1.055 * a[upper] - .055)))), .501)
        lower = a < .085
        self.assertLess(float(np.max(abs(b[lower] - 255 * 12.92 * a[lower] ** 2.4))), .501)
        with self.assertRaises(ValueError):
            save_display_png("bad.png", a[:, None, None])


class DisplayCheck(unittest.TestCase):
    def test_identical_and_endpoints(self):
        black = np.zeros((3, 5, 3), dtype=np.uint16)
        self.assertEqual(display.error(black, black),
                         dict(mae=0, changed=0, psnr=None, max=0, channels=45))
        other = black.copy()
        other[0, 0, 0] = 65535
        change = display.error(other, black)
        self.assertEqual(change, display.error(black, other))
        self.assertEqual((change["changed"], change["max"], change["mae"]), (1, 65535, 65535 / 45))
        self.assertAlmostEqual(change["psnr"], 10 * math.log10(45))

    def test_rejects_mismatched_images(self):
        picture = np.zeros((8, 8, 3), dtype=np.uint16)
        for alt in (picture[1:], picture.astype(np.uint8), picture[:, :, 0], picture[:0]):
            with self.assertRaises(ValueError):
                display.error(picture, alt)
            if alt.ndim != 3 or alt.size == 0:
                with self.assertRaises(ValueError):
                    display.error(alt, alt)

    def test_reference_provenance(self):
        entry = dict(source="film", id="job", width=1920, frames=[dict(frame=14)])
        f = dict(source="film", width=1920, resolution="1080p", name="test",
                 reference=dict(id="job", frames=[14]))
        with patch.object(display, "read"), patch.object(display, "validate", return_value=dict(runs=[entry])):
            self.assertEqual(display.collect(Path("."), "test", [f])["runs"][0]["name"], "test")
            for bad in (dict(source="b"), dict(width=24), dict(reference=dict(id="wrong")),
                        dict(reference=dict(id="job", frames=[15]))):
                with self.assertRaises(ValueError):
                    display.collect(Path("."), "test", [dict(f, **bad)])


if __name__ == "__main__":
    unittest.main()
