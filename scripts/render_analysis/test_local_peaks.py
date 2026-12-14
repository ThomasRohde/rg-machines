from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
import numpy as np
from .local_peaks import collect, search, winner


class LocalPeaks(unittest.TestCase):
    def test_scans_every_valid_origin(self):
        rng = np.random.default_rng(591)
        for n in (1, 5, 11):
            a, b = [rng.integers(0, 65536, size=(11, 17, 3), dtype=np.int64) for _ in range(2)]
            diff = abs(a-b)
            best = max((int(diff[y:y+n, x:x+n].sum()), -y, -x)
                       for y in range(12-n) for x in range(18-n))
            got = search(a.astype(np.float32)/65535, b.astype(np.float32)/65535, n)
            self.assertEqual((got["count"], -got["y"], -got["x"]), best)

    def test_large_bright_region_and_tie(self):
        black = np.zeros((128, 160, 3), np.float32)
        white = black.copy()
        white[30:, 60:] = 1
        self.assertEqual(search(black, white, 96), dict(x=60, y=30, count=96**2*3*65535, mae=255))
        rows = [dict(index=i, peaks=[dict(count=3), dict(count=3)]) for i in [3, 5]]
        self.assertEqual(winner(rows)[:2], (3, 0))

    def test_replay_scans_an_absent_file_only(self):
        with (TemporaryDirectory() as output, patch("scripts.render_analysis.local_peaks.scan") as scan,
              patch("scripts.render_analysis.local_peaks.select") as select,
              patch("scripts.render_analysis.local_peaks.draw_sheet")):
            root = Path(output)
            folder = root/"checks"/"peaks-motion.json"
            series = dict(id="motion", peaks=True)
            collect(root, root/"report", [], series)
            scan.assert_called_once_with([], folder)
            folder.parent.mkdir()
            folder.write_text("{}", encoding="utf-8")
            select.side_effect = ValueError("Wrong spatial study")
            with self.assertRaisesRegex(ValueError, "Wrong spatial"):
                collect(root, root/"report", [], series)
            self.assertEqual(scan.call_count, 1)

    def test_no_padding(self):
        black = np.zeros((9, 8, 3), np.float32)
        with self.assertRaises(ValueError):
            search(black, black, 9)
