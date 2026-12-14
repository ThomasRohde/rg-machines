"""An authored component may produce more than one rigid body."""
from unittest import TestCase
from .catalog import verify


def records():
    kinds = "marble ramp domino lever weight pendulum bell support".split()
    finishes = "glass maple ivory red steel rubber brass walnut".split()
    pairs = [dict(kind=k, material=m, count=1, bodies=2 if k == "lever" else 1)
             for k, m in zip(kinds, finishes, strict=True)]
    sample = dict(name="Eight finishes", frames=[1], source="source")
    model = dict(frames=168, parts=8, bodies=9, keys=6, pairs=pairs, kinds=kinds, materials=finishes)
    test = dict(pixels=320*180, mismatches=1, interiorDisagreements=0)
    mesh = dict(info=dict(frames=[1]), source="source", rows=[dict(index=1, **test)], **test)
    samples = [dict(key=k, index=1, pixels=960*540, errors=6, awayFromEdge=0)
               for k in ("early", "visibility", "late")]
    rays = dict(frames=[1], source="source", shutter=90, rate=24, rows=samples,
                pixels=3*960*540, errors=18, awayFromEdge=0)
    return sample, mesh, rays, model


class TestCatalog(TestCase):
    def test_components(self):
        verify(*records())

    def test_missing_and_duplicate(self):
        for k in ("kind", "material"):
            d = records()
            d[3]["pairs"][0][k] = d[3]["pairs"][1][k]
            with self.subTest(field=k), self.assertRaises(ValueError):
                verify(*d)

    def test_different_pose(self):
        d = records()
        d[2]["rows"][1]["key"] = "early"
        with self.assertRaises(ValueError):
            verify(*d)
        d = records()
        d[2]["errors"] -= 1
        with self.assertRaises(ValueError):
            verify(*d)
        d = records()
        d[1]["source"] = "different"
        with self.assertRaises(ValueError):
            verify(*d)
