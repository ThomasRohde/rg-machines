"""Frame synchronisation and source-resolution guarantees for companion prints."""
import unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
import numpy as np
from PIL import Image

from . import companion as film


class TrackingTest(unittest.TestCase):
    def setUp(self):
        def job():
            r = dict(projection={"pawn": [0., 0., 1., .5, .45]}, time=3/24, cut=0)
            return SimpleNamespace(receipt=lambda _: r, spec={"input": "id"},
                                   settings={"rate": 24}, shape=(1080, 1920, 3))
        self.jobs = [job(), job(), job()]
        p = dict(index=3, cut=0, time=3/24, root=[.5, .45], anchor=[1., 0.])
        self.tracks = [dict(key="pawn", title="Pawn", frames=[p])]

    def sequence(self, indices):
        with patch.object(film, "positions", return_value=self.tracks), \
                patch.object(film, "checksum", return_value="id"), patch.object(film, "verify_trio"):
            return film.plan(Path("film"), self.jobs, indices, [])

    def test_alignment(self):
        self.assertEqual(self.sequence([3]), [dict(frame=3, title="Pawn", root="pawn",
                                                   x=1920-film.WIDTH, y=0)])
        self.jobs[-1].receipt(3)["projection"]["pawn"][3] += .0002
        with self.assertRaisesRegex(ValueError, "drift"):
            self.sequence([3])

    def test_schedule(self):
        with self.assertRaisesRegex(ValueError, "unique"):
            self.sequence([3, 3])
        with self.assertRaisesRegex(ValueError, "anchor"):
            self.sequence([3, 4])
        self.tracks.append(self.tracks[0])
        with self.assertRaisesRegex(ValueError, "Two subjects"):
            self.sequence([3])
        self.jobs[0].settings["at"] = .01
        with self.assertRaisesRegex(ValueError, "24 fps"):
            self.sequence([3])

    def test_silent_film_and_soundtrack_can_coexist(self):
        from tempfile import TemporaryDirectory
        with TemporaryDirectory() as name:
            folder = Path(name)
            (folder/"compare.mp4").write_bytes(b"with sound")
            (folder/"compare.json").write_text('{"schema":"other"}', encoding="utf-8")
            for j in self.jobs:
                j.id = "id"
                j.receipt(3).update(png=dict(sha256="image"), seconds=1)
            with (patch.object(film, "plan", return_value=self.sequence([3])),
                  patch.object(film, "layout"), patch.object(film, "checksum", return_value="hash"),
                  patch.object(film, "transcode", side_effect=lambda path, *_args, **_kw:
                               path.write_bytes(b"quarter speed")) as encode):
                for _ in range(2):
                    dest = film.export(Path("source"), self.jobs, "Trial", [3], [], folder)
                    self.assertEqual(dest.read_bytes(), b"quarter speed")
                self.assertEqual(encode.call_count, 1)
            self.assertEqual((folder/"compare.mp4").read_bytes(), b"with sound")
            self.assertEqual(film.read(folder/"compare.json"), {"schema": "other"})

    def test_magnification_is_exact(self):
        for i, job in enumerate(self.jobs, 1):
            # High frequency signal. Any interpolation will change it.
            pixels = np.zeros(job.shape, np.uint16)
            pixels[1::2, 1::2, i-1] = 65535
            job.pixels = lambda _, p=pixels: p
        item = self.sequence([3])[0]
        rgb = film.render_print(Image.new("RGB", (1920, 1080)), self.jobs, item, 1, 1)
        for job, x in zip(self.jobs, film.X, strict=True):
            np.testing.assert_array_equal(rgb[540:540+film.HEIGHT, x:x+film.WIDTH],
                                          job.pixels({})[:film.HEIGHT, -film.WIDTH:])
