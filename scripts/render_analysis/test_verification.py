import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

from .verification import deliveries, projections


class DeliveryTests(unittest.TestCase):
    def test_require_complete_projection_checks(self):
        sample = dict(frames=12, poses=76, visible=19, worstPixels=.0004,
                      worstMetres=.00000001, worstAngle=.000002)
        doc = dict(schema="rg-study-review/1", projections=sample)
        self.assertEqual(projections(doc, 12), sample)
        with self.assertRaises(ValueError):
            projections(doc, 3)
        sample["worstPixels"] = 1.1
        with self.assertRaises(ValueError):
            projections(doc, 12)

    def test_cross_check_decoded_file(self):
        with TemporaryDirectory() as tmp:
            directory = Path(tmp)
            directory.joinpath("film.mp4").write_bytes(b"test")
            job = SimpleNamespace(path=directory, indices={0})
            summary = dict(complete=True, films=[dict(file="film.mp4", frames=1, bytes=4)])
            check = dict(files=[dict(name="film.mp4", bytes=4, frames=1,
                                     sha256=hashlib.sha256(b"test").hexdigest(),
                                     ssim=dict(at=0, min=.996, mean=.996))])
            item = deliveries(job, summary, check, directory)[0]
            self.assertEqual(item["url"], "film.mp4")
            directory.joinpath("film.mp4").write_bytes(b"edit")
            with self.assertRaises(ValueError):
                deliveries(job, summary, check, directory)
            summary["films"][0]["file"] = "../film.mp4"
            check["files"][0]["name"] = "../film.mp4"
            with self.assertRaises(ValueError):
                deliveries(job, summary, check, directory)
