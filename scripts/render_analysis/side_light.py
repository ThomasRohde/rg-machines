"""Directional lighting control for the workshop wall and side panel."""
import argparse
import hashlib
from pathlib import Path
from typing import NamedTuple

import numpy as np

from .jobs import cv, read, require, write

# The lamp radiates into a hemisphere. A white Lambert receiver supplies
# one further 1/pi. World coordinates are film metres with Y up.


class Receiver(NamedTuple):
    width: float
    height: float
    power: float
    d: float
    y: float
    field: float
    extent: float
    z_max: float
    patches: tuple
    radius: float

    @property
    def scale(self):
        return self.power / (self.width * self.height * np.pi**2)


ROOM = Receiver(2.75, 3.3, 184., 4.4, 2.37, 9., 3.9, 2.42,
                ((354,-2.49,.45), (380,-2.66,.32), (442,-2.15,.59), (518,1.29,1.33)), .20)
TABLE = Receiver(1.49, 1.72, 40., 2.05, .87, 2.88, 1.23, .53,
                 ((None,-.96,0.), (None,-.48,.10), (None,0.,-.20), (None,.60,.0)), .09)
LAYOUTS = {"room": ROOM, "table": TABLE}


def exact(x, z, lamp=ROOM):
    """Integrate d * y / (d² + y² + t²)² over the rectangle."""
    d = x + lamp.d
    def horizontal(y):
        r = np.sqrt(d*d+y*y)
        lo, hi = .12 - lamp.width/2 - z, .12 + lamp.width/2 - z
        return (np.arctan(hi/r) - np.arctan(lo/r))/r
    return .5 * d * lamp.scale * (horizontal(lamp.y-lamp.height/2) - horizontal(lamp.y+lamp.height/2))


def integrate(x, z, probability=.25, count=20, *, warp=False, lamp=ROOM):
    """Lambert prediction for the uniform and warped direct proposals.

    The BSDF-sampled complement is absent when a wall stops all those
    paths. Values are the blue-channel radiance, with the unit colour.
    """
    d = np.asarray(x) + lamp.d
    z = np.asarray(z)
    total = np.zeros(np.broadcast(d, z).shape, np.float64)
    retained = total.copy()
    nodes, weights = np.polynomial.legendre.leggauss(count)
    # Integrate in physical area, irrespective of how a point is sampled.
    for a, aw in zip(nodes, weights):
        t = .12 + a * lamp.width/2 - z
        for b, bw in zip(nodes, weights):
            y = lamp.y + b * lamp.height/2
            s = d*d+t*t+y*y
            density = 1. / (lamp.width * lamp.height)
            if warp:
                density = panel_pdf(t, y, d, z, lamp)
            light_pdf = probability * density * s * np.sqrt(s) / d
            cosine_pdf = y / (np.pi*np.sqrt(s))
            weight = 1 / (1 + (cosine_pdf / light_pdf)**2)
            flux = d*y/(s*s) * (aw*bw*lamp.width*lamp.height/4*lamp.scale)
            total += flux
            retained += flux*weight
    return total, retained


def panel_pdf(t, y, d, z, lamp=ROOM):
    def density(q, center, size, h2):
        h2 = np.maximum(h2, .015625*size*size)
        a, b = center-size/2, center+size/2
        lo, hi = a/np.sqrt(h2+a*a), b/np.sqrt(h2+b*b)
        active = ((hi-lo) > .006) & (np.maximum(np.abs(lo),np.abs(hi)) < .998)
        return np.where(active, h2/((h2+q*q)**1.5*np.maximum(hi-lo, 1e-8)), 1./size)
    return (density(t, .12-z, lamp.width, d*d+lamp.y**2+lamp.height**2/12) *
            density(y, lamp.y, lamp.height, d*d+t*t))


def floor(lamp=ROOM):
    j, i = np.indices((64, 96), np.float64)
    return (i+.5-48.)*(lamp.field/96), (j+.5-32.)*(lamp.field/96)


def control(directory):
    meta = read(directory / "control.json")
    require(meta["device"] == "CPU", "Expected an independent Cycles control")
    lamp = LAYOUTS[meta.get("layout", "room")]
    x, z = floor(lamp)
    plates, hashes = {}, {}
    for stem in ["side-open","side-pass","side-direct","side-solid","all-open","all-pass","all-direct"]:
        file = directory / (stem + ".exr")
        hashes[stem] = hashlib.sha256(file.read_bytes()).hexdigest()
        rgb = cv.imread(str(file), cv.IMREAD_UNCHANGED)
        require(rgb is not None and rgb.shape == (64,96,3) and np.isfinite(rgb).all(), "Bad lighting control")
        plates[stem] = rgb[:,:,0].astype(np.float64)
    theory = exact(x,z,lamp)
    total, blocked = integrate(x,z,lamp=lamp)
    _, warped = integrate(x,z,warp=True,lamp=lamp)
    mask = (np.abs(x) < lamp.extent) & (np.abs(z) < lamp.z_max)
    def relative(a):
        return float(np.mean(np.abs(a[mask]/theory[mask] - 1)))
    stats = dict(quadrature=relative(total), cycles=relative(plates["side-open"]),
                 noMIS=relative(plates["side-direct"]), shadowMax=float(np.max(plates["side-solid"][mask])))
    rows = []
    for frame, px, pz in lamp.patches:
        region = (np.abs(x-px) < lamp.radius) & (np.abs(z-pz) < lamp.radius)
        avg = lambda v: float(np.mean(v[region]))
        full = avg(theory)
        rows.append(dict(frame=frame, x=px, z=pz, analytic=full, samples=int(region.sum()),
                         nativeUniform=avg(blocked)/full, nativeWarped=avg(warped)/full,
                         cyclesOne=avg(plates["side-pass"])/full,
                         cyclesWall=1-avg(plates["all-open"]-plates["all-pass"])/full,
                         cyclesAll=1-avg(plates["all-direct"]-plates["all-pass"])/full,
                         cyclesDirect=avg(plates["side-direct"])/full,
                         cyclesAllBlue=avg(plates["all-pass"])))
    # Changing the wall can also expose another lamp. Use the same wall
    # and disable MIS on the side light alone to isolate its contribution.
    # This can still contain variance and interactions with the light tree.
    approx = {}
    loss = plates["all-direct"] - plates["all-pass"]
    y = plates["all-pass"]
    require(y[mask].min() > .001, "Invalid reference")
    for warp in (False, True):
        for fraction in (1., .5, .4):
            _, window = integrate(x,z,probability=.25*fraction,warp=warp,lamp=lamp)
            delta = (window - theory + loss)[mask] / y[mask]
            name = ("warp" if warp else "area") + str(round(fraction*100))
            approx[name] = dict(mae=float(np.mean(abs(delta))), bias=float(np.mean(delta)),
                                rms=float(np.sqrt(np.mean(delta**2))))
    require(stats["quadrature"] < 1e-6 and stats["cycles"] < .005 and
            stats["noMIS"] < .005 and stats["shadowMax"] < 1e-6, "Invalid light isolation")
    return dict(schema="rg-side-wall/2", scene=meta, sha256=hashes, checks=stats, positions=rows,
                samples=int(mask.sum()), models=approx)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    folder = parser.parse_args().folder
    result = control(folder)
    write(folder/"measurements.json", result)
    print(result["checks"])
    for row in result["positions"]:
        print(row)
    for key, value in result["models"].items():
        print(key, value)
