"""What fraction of a light remains when surface samples cannot reach it?

This is a forward model for an ideal Lambert patch, independent of both
renderers. It infers an equivalent solid-angle light probability for the
observed *ratio*. It cannot identify a renderer's actual internal PDF.
"""
from argparse import ArgumentParser
from pathlib import Path
import numpy as np

from .jobs import read, write, require
from .side_light import ROOM, LAYOUTS, floor


def response(x, z, count=20, lamp=ROOM):
    """Integrate across the side panel with a uniform angular proposal."""
    d = np.asarray(x).reshape(-1, 1, 1) + lamp.d
    a = .12 - np.asarray(z).reshape(-1, 1, 1) - lamp.width / 2
    require((d > 0).all(), "Receiver lies behind the panel")
    b = a + lamp.width
    bottom, top = lamp.y-lamp.height/2, lamp.y+lamp.height/2
    def primitive(t, y):
        return np.arctan2(t*y, d*np.sqrt(d*d+y*y+t*t))
    angle = primitive(b, top)-primitive(a, top)-primitive(b, bottom)+primitive(a, bottom)
    u, w = np.polynomial.legendre.leggauss(count)
    t = a + lamp.width*(u[None,None,:]+1)/2.
    y = bottom + lamp.height*(u[None,:,None]+1)/2.
    r2 = t*t+y*y+d*d
    flux = lamp.scale * (lamp.width * lamp.height/4) * np.outer(w,w)[None] * d*y/(r2*r2)
    ratio = (y*angle)**2/(r2*np.pi**2)
    def retained(chance):
        """Probability includes the choice among all candidate lights."""
        p = np.asarray(chance).reshape(-1,1,1)
        require(((p >= 0) & (p <= 1)).all(), "Not a probability")
        return float(np.sum(flux * (p*p/(p*p+ratio))) / np.sum(flux))
    return retained, float(np.mean(np.sum(flux, axis=(1,2))))


def infer(retained, target):
    """Monotonic inversion. Report null outside the ideal model's range."""
    if target < 0 or target > retained(1):
        return None
    lo, hi = 0., 1.
    for _ in range(32):
        mid = (lo + hi) / 2
        if retained(mid) < target:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def compare(folder):
    study = read(folder / "measurements.json")
    require(study["schema"] == "rg-side-wall/2", "Unexpected side-light fixture")
    lamp = LAYOUTS[study["scene"].get("layout","room")]
    x,z = floor(lamp)
    rows = []
    for m in study["positions"]:
        region = (np.abs(x-m["x"]) < lamp.radius) & (np.abs(z-m["z"]) < lamp.radius)
        f, total = response(x[region], z[region], lamp=lamp)
        require(abs(total/m["analytic"]-1) < 1e-6 and int(region.sum()) == m["samples"],
                "Different patch")
        rows.append(dict(**m, angularOne=f(1.), angularQuarter=f(.25),
                         equivalent=infer(f,m["cyclesAll"])))
    return dict(schema="rg-side-probability/1", rows=rows)


if __name__ == "__main__":
    p = ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    folder = p.parse_args().folder
    result = compare(folder)
    write(folder/"selection.json", result)
    for row in result["rows"]:
        print(row)
