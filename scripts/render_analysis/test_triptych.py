"""Independent window and soundtrack checks for the three-renderer movies."""
from pathlib import Path
from tempfile import TemporaryDirectory
import copy
import unittest

from .jobs import np, read
from .triptych import (CELL, CROP, checksum, sound_match, timeline, verify)


class TriptychTests(unittest.TestCase):
    def test_fixed_window_fits_both_native_sizes(self):
        for series in read(Path(__file__).with_name("study.json"))["films"]:
            ids = (list(range(120)) if series["id"].startswith("bell") else
                   [f for a, b in ((195, 206), (348, 359), (571, 585), (594, 605))
                    for f in range(a, b+1)])
            sections = timeline(series, ids)
            self.assertEqual(len(sections), len(series["shots"]))
            self.assertEqual([i for s in sections for i in range(s["first"], s["stop"])],
                             list(range(len(ids))))
            for s, (start, _, label) in zip(sections, series["shots"]):
                self.assertEqual((ids[s["first"]], s["name"]), (start, label))
                self.assertTrue(0 <= s["x"] <= 1920-CELL and 0 <= s["y"] <= 1080-CROP)
            with self.assertRaises(ValueError):
                timeline(series, list(reversed(ids)))

    def test_stereo_lag_and_swapped_channels(self):
        rng = np.random.default_rng(1080)
        s = rng.normal(size=(12000, 2)).astype(np.float32)
        decoded = np.pad(s, ((0, 481), (0, 0)))
        self.assertEqual(sound_match(s, decoded)["offsetSamples"], 0)
        for shift in (-1, 1):
            self.assertEqual(sound_match(s, np.roll(decoded, shift, 0))["offsetSamples"], shift)
        for other in (np.roll(decoded, 2, 0), decoded[:, ::-1], decoded[:500], decoded*0):
            with self.assertRaises(ValueError):
                sound_match(s, other)

    def test_comparison_receipt(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp)/"movie"
            src.write_bytes(b"fixture")
            plan = dict(frames=[13, 14], sections=[])
            hashes = [["A", "B", "C"], ["D", "E", "F"]]
            key = dict(schema="rg-comparison-film/1", plan=plan, sourceFrames=hashes, bytes=7,
                       mix="stereo", video=checksum(src), panelMAE=[[1]*6, [2]*6],
                       audio=dict(samples=4000, rate=48000, correlation=.98, offsetSamples=0))
            self.assertEqual(verify(key, plan, hashes, src)["peakMAE"], 2)
            for k, v in (("bytes", 8), ("video", "stale"), ("sourceFrames", hashes[::-1]),
                         ("plan", {**plan, "frames": [14, 15]}), ("panelMAE", [[1]*6]),
                         ("panelMAE", [[0]*6, [5]*6]), ("panelMAE", [[np.nan]*6]*2),
                         ("audio", {**key["audio"], "correlation": .9})):
                invalid = copy.deepcopy(key)
                invalid[k] = v
                with self.subTest(field=k), self.assertRaises(ValueError):
                    verify(invalid, plan, hashes, src)
