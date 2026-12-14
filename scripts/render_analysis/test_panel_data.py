"""The offline lamp chart must use complete, matched controls and coherent estimates."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from .jobs import write
from .plot_panels import EXTENDED, METHODS, RECEIVER, measure, verify_extended, verify_receiver


def mock_results(methods):
    rows = [dict(room=k//35, point=[k, 0, 0, 0, int(k % 7 == 0), 0, int(blocked)],
                 mean=[1.0]*8, reference=1., mse=[.01]*8, method=method)
            for k in range(70) for blocked in (False, True) for method in methods]
    summary = [dict(method=method, occluder=blocked, relativeRms=[.1]*8, dcError96=0.)
               for blocked in (False, True) for method in methods]
    return dict(rows=rows, summary=summary, limits=[4, 8, 12, 16, 24, 32, 48, 96],
                seeds=512, maximumPdfError=0., shader="control")


class PanelData(unittest.TestCase):
    def test_matched(self):
        with TemporaryDirectory() as root:
            file = Path(root) / "panels.json"
            write(file, mock_results(METHODS))
            original = measure(file)
            write(file, mock_results(EXTENDED))
            write(file.with_suffix(".summary.json"), measure(file, EXTENDED))
            full = verify_extended(file, original)
            self.assertEqual(full["count"], 70)
            self.assertEqual(len(full["trials"]), 16)
            original["trials"][0]["dcError"] = .002
            with self.assertRaisesRegex(ValueError, "control changed"):
                verify_extended(file, original)

    def test_receiver_keeps_the_control_rows(self):
        with TemporaryDirectory() as root:
            file = Path(root) / "panels.json"
            write(file, mock_results(EXTENDED))
            first = measure(file, EXTENDED)
            write(file, mock_results(RECEIVER))
            write(file.with_suffix(".summary.json"), measure(file, RECEIVER))
            data = verify_receiver(file, first)
            self.assertEqual(len(data["trials"]), 26)
            first["trials"][-1]["rms"][0] += .003
            with self.assertRaisesRegex(ValueError, "Receiver test"):
                verify_receiver(file, first)

    def test_damaged(self):
        with TemporaryDirectory() as root:
            file = Path(root) / "panels.json"
            data = mock_results(EXTENDED)
            data["rows"][-1]["mean"][2] = 9.
            write(file, data)
            with self.assertRaisesRegex(ValueError, "Mean bias"):
                measure(file, EXTENDED)
            data["rows"].pop()
            write(file, data)
            with self.assertRaisesRegex(ValueError, "format"):
                measure(file, EXTENDED)
