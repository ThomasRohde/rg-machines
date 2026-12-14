"""Guard against a missing, duplicated or mismatched moving-surface test."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np

from .reordering import audit_rows, read_buffer


class ScheduleAudit(unittest.TestCase):
    def setUp(self):
        cache = TemporaryDirectory()
        self.addCleanup(cache.cleanup)
        self.root = Path(cache.name)
        self.rows = []
        self.names = ("control", "candidate")
        self.image = np.zeros((2, 4, 3), dtype="<f4")
        for name in self.names:
            self.rows.append(dict(frame=14, y=8, samples=16, quality="production", mode="full", rows=2,
                                  kernel=name, albedo={}, normal={}, prefix=name))
            for key in ("primary", "axis", "albedo", "normal", "beauty"):
                self.image.tofile(self.root/f"{name}-{key}.f32")

    def test_across_kernels_compares_each_buffer_to_the_intended_control(self):
        a = self.image.copy()
        a[0, 0, 2] = .2
        a.tofile(self.root/"candidate-beauty.f32")
        rows = audit_rows(self.root, self.rows[::-1], self.names, 4)
        self.assertEqual(rows[1]["kernel"], "candidate")
        self.assertEqual(rows[1]["vs"]["beauty"]["count"], 1)
        self.assertEqual(rows[1]["vs"]["primary"]["count"], 0)

    def test_requires_same_camera_exposure(self):
        for key, value in (("frame", 16), ("quality", "cinematic"), ("y", 12), ("samples", 2),
                           ("mode", "still"), ("rows", 3)):
            with self.subTest(key=key):
                rows = [self.rows[0], {**self.rows[1], key: value}]
                with self.assertRaisesRegex(ValueError, "exposures"):
                    audit_rows(self.root, rows, self.names, 4)

    def test_rejects_repeated_control(self):
        with self.assertRaisesRegex(ValueError, "Repeated"):
            audit_rows(self.root, self.rows+self.rows, self.names, 4)

    def test_nonfinite_cannot_pass_as_equal(self):
        a = self.image.copy()
        a[0, 0, 0] = np.nan
        a.tofile(self.root/"control-primary.f32")
        with self.assertRaisesRegex(ValueError, "Nonfinite"):
            read_buffer(self.root, 4, self.rows[0], "primary")
