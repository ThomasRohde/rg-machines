import unittest

from .jobs import select
from .screen import targets, validate


class TrialReference(unittest.TestCase):
    def test_select_control(self):
        for suffix, width in (("4k", 3840), ("hd", 1920)):
            self.assertEqual(targets(width, [14, 41, 50, 56])[0], "ref512-" + suffix)
        self.assertEqual(targets(1920, select("10-20,34-62")), ("baseline-hd", None, "cover-bellhd"))
        self.assertEqual(targets(960, select("12,100,203,281,354,380,442,518,577,589,602"))[0], "room-look")
        self.assertEqual(targets(3840, select("10-20")),
                         ("baseline-4k", None, "aperture-bell4k"))
        self.assertEqual(targets(3840, select("11-16,38-41,48-51,54-58")),
                         ("baseline-4k", None, "aperture-bell4k"))
        self.assertEqual(targets(1920, select("195-206,348-359,571-585,594-605")),
                         ("room-hd", None, "aperture-roomhd"))
        with self.assertRaisesRegex(ValueError, "No matched"):
            targets(3840, [14, 41, 50, 57])

    def test_validate_identity_and_order(self):
        frames = [14, 41, 50, 56]
        settings = {"width": 1920, "samples": 96}
        request = dict(name="target", frames=frames, engine="rust", settings=settings, source="film")
        actual = dict(input="film", backend="rust", settings=settings)
        self.assertEqual(validate(request, actual, frames, "rust")[0], "ref512-hd")
        for spec in (dict(engine="rust-production"), dict(source="different"),
                     dict(frames=frames[::-1]), dict(settings={**settings, "samples": 1024})):
            with self.assertRaisesRegex(ValueError, "Unexpected"):
                validate({**request, **spec}, actual, frames, "rust")
