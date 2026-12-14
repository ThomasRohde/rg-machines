"""Attribute wood lighting differences to location and viewing angle.

The independent CPU centre ray gives depth and instance labels. Reconstruct
a normal from adjacent 3D points in the unperturbed mesh. Omit borders,
silhouettes and high curvature. Results describe the interior of a patch,
not individual glints, roughness normals or depth-of-field mixtures.
"""
from argparse import ArgumentParser
from pathlib import Path
import math
import numpy as np
from .jobs import Job, cv, paired, read, require, select, write
from .materials import NAMES
from .metrics import y709

W, H = 320, 180


def unit(v):
    return v / np.maximum(1e-10, np.linalg.norm(v, axis=-1, keepdims=True))


def lens(shot, t):
    keys = shot["frames"]
    u = np.clip((t-shot["t"])/(shot["end"]-shot["t"]), 0., 1.) * (len(keys)-1)
    a = int(u)
    def vector(k):
        return np.array(keys[a][k])*(1-u+a) + np.array(keys[min(a+1,len(keys)-1)][k])*(u-a)
    eye = vector("eye")
    forward = unit(vector("target")-eye)
    if np.linalg.norm(np.cross(forward,[0,1,0])) == 0:
        forward = unit(forward - [0.,0.,.0001])
    right = unit(np.cross(forward, [0,1,0]))
    down = np.cross(forward, right)
    return eye, np.stack((right,down,forward))


def reconstruct(depth, ids, shot, t):
    h, w = depth.shape
    require(ids.shape == (h, w, 3) and np.isfinite(depth).all(), "Invalid geometry")
    y,x = np.indices(depth.shape, dtype=np.float64)
    tick = 2*math.tan(math.radians(shot["fov"])/2)/h
    ray = np.stack(((x+.5-w/2)*tick, (y+.5-h/2)*tick, np.ones_like(depth)), axis=-1)
    point = ray * depth[:,:,None]
    dx,dy = np.roll(point,-1,1)-point, np.roll(point,-1,0)-point
    u,v = point-np.roll(point,1,1), point-np.roll(point,1,0)
    normal = unit(np.cross(dx+u, dy+v))
    cosine = np.abs((normal*unit(ray)).sum(-1))
    edge = cv.morphologyEx(ids, cv.MORPH_GRADIENT, np.ones((3,3), np.uint8))
    valid = (depth>0) & (edge.max(-1)==0)
    valid &= (unit(np.cross(dx,dy))*unit(np.cross(u,v))).sum(-1)>.999
    valid[:1] = valid[-1:] = False
    valid[:,:1] = valid[:,-1:] = False
    eye, basis = lens(shot,t)
    return np.where(valid,ids[...,2],0), np.clip(cosine,0.,1.), eye+point@basis


def surfaces(folder, info, index):
    name = folder / "angles" / f"{index:06}"
    depth = np.fromfile(name.with_suffix(".f32"), dtype="<f4").reshape(H,W,3)[...,2]
    ids = cv.imread(str(name.with_suffix(".png")), cv.IMREAD_COLOR)
    require(ids is not None, "Run geometry --attributes first")
    t = index*info["speed"]/info["rate"]
    shot = next(s for s in reversed(info["shots"]) if s["t"] <= t)
    return reconstruct(depth, ids, shot, t)


def collect(folder, frames, ref, tests):
    control, scene = read(folder/"control.json"), read(folder/"job.json")
    require(ref.spec["input"] == control["source"] and scene["rate"] == ref.settings["rate"]
            and set(frames) <= set(control["frames"]) & ref.indices, "Wrong geometry selection")
    for test in tests:
        ref.compatible(test)
        require(set(frames) <= test.indices, "Missing requested trial")
    rows = []
    bins = [("all",0.,1.01)] + [(str(i),i/5,(i+1)/5 + (1e-6 if i==4 else 0)) for i in range(5)]
    for index in frames:
        key, theta, point = surfaces(folder, scene, index)
        def luma(job):
            _, receipt = paired(ref, job, index)
            return cv.resize(y709(job.pixels(receipt, True)), (W,H), interpolation=cv.INTER_AREA)
        truth = luma(ref)
        ratios = [(luma(job)+.001)/(truth+.001) for job in tests]
        for name in ["Parquet","Maple","Walnut","Oak"]:
            for section, lo, hi in bins:
                region = (key == NAMES.index(name)) & (theta >= lo) & (theta < hi)
                if region.sum() < 200:
                    continue
                mu = float(np.median(theta[region]))
                rows.append(dict(frame=index, material=name, bin=section, samples=int(region.sum()),
                                 center=np.median(point[region], axis=0).tolist(), cosine=mu,
                                 degrees=math.degrees(math.acos(mu)), y=float(np.median(truth[region])),
                                 ratios=[float(np.median(x[region])) for x in ratios]))
    return dict(schema="rg-incidence/1", source=ref.spec["input"], reference=ref.id,
                tests=[j.id for j in tests], rows=rows)


if __name__ == "__main__":
    p = ArgumentParser(description=__doc__)
    p.add_argument("geometry", type=Path)
    p.add_argument("reference", type=Path)
    p.add_argument("tests", type=Path, nargs="+")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--frames", type=select)
    args = p.parse_args()
    cv.setNumThreads(1)
    ref = Job(args.reference)
    study = collect(args.geometry, args.frames or sorted(ref.indices), ref, [Job(x) for x in args.tests])
    write(args.out, study)
    for row in study["rows"]:
        if row["bin"] == "all":
            print(f"{row['frame']:4} {row['material']:9} {row['degrees']:5.1f} deg",
                  np.round(row["center"], 2), np.round(row["ratios"], 4))
