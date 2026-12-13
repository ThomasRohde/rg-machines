"""Known-error stress test of the two offline temporal filters.

A verified film supplies motion and high-frequency detail. Only in this
control, average it to 1080p, add synthetic correlated grain with a known
clean counterpart and score both grain reduction and changes to the clean
signal. These are never renderer quality or speed results.
"""
from functools import lru_cache
from argparse import ArgumentParser
from pathlib import Path
from statistics import mean
from time import perf_counter

from .jobs import Job, require, select, write
from .temporal_filter import filtered, neighbors
from .rigid import Guides
from .metrics import y709

import cv2 as cv
import numpy as np


def score(a, b, region=None):
    dy = y709(a) - y709(b)
    if region is not None:
        dy = dy[region]
    return float(np.sqrt(np.mean(dy**2,dtype=np.float64))*255.)


def add_grain(image, i):
    # The same perturbation is passed to every method. Most of the
    # variation lies in Y', with a smaller colour noise component.
    rng = np.random.default_rng(57677+i)
    noise = rng.standard_normal((*image.shape[:2],4),dtype=np.float32)
    noise = cv.GaussianBlur(noise,(7,7),1.25)
    noise = (noise[:,:,0,None]*.85+noise[:,:,1:]*.45)*.045
    return np.rint(np.clip(image+noise,0,1)*65535).astype(np.float32)/65535


def control(source, guides, frames, dest):
    require(guides.info["source"]==source.spec["input"] and source.shape==(2160,3840,3),
            "Use the same 4K source")
    require((guides.h,guides.w)==(1080,1920), "Expected native HD motion vectors")
    timeline = guides.cuts
    for i, cut in timeline.items():
        require(source.receipt(i)["cut"]==cut, "Different cuts")
    @lru_cache(maxsize=3)
    def pair(i):
        clean=cv.resize(source.pixels(source.receipt(i)),(guides.w,guides.h),interpolation=cv.INTER_AREA)
        clean=np.rint(clean*65535).astype(np.float32)/65535
        return clean, add_grain(clean,i)
    data = {}
    for method in ["image","rigid","camera"]:
        guides.camera=method=="camera"
        results = []
        for i in frames:
            indices = neighbors(timeline,i)
            require(indices,"No same-shot neighbour")
            clean, input_image = pair(i)
            adj = [pair(j) for j in indices]
            edge = cv.morphologyEx(y709(clean),cv.MORPH_GRADIENT,np.ones((3,3),np.uint8)) > .10
            def mapping(offset,img):
                return guides.align(i,indices[offset],img)
            guide = None if method=="image" else mapping
            begin = perf_counter()
            estimate, coverage = filtered(input_image,[v[1] for v in adj],guide)
            seconds = perf_counter()-begin
            unperturbed, _ = filtered(clean,[v[0] for v in adj],guide)
            trials = dict(before=score(input_image,clean),after=score(estimate,clean),
                          edgeBefore=score(input_image,clean,edge),edgeAfter=score(estimate,clean,edge),
                          cleanRms=score(unperturbed,clean),cleanEdgeRms=score(unperturbed,clean,edge),
                          coverage=coverage,filterSeconds=seconds)
            results.append(dict(frame=i,neighbors=indices,**trials))
            print(f"{method} F{i:03} coverage {coverage:.1%}  RMS {trials['before']:.3f} "
                  f"to {trials['after']:.3f}  clean {trials['cleanRms']:.3f}",flush=True)
        data[method]=dict(frames=results,averages={k:mean(r[k] for r in results) for k in trials})
        write(dest,dict(schema="rg-temporal-control/1",film=source.spec["input"],job=source.id,
                        guides=guides.info["exe"], methods=data,
                        warning="Injected noise on a reduced image. Not a renderer benchmark."))


if __name__=="__main__":
    p=ArgumentParser(description=__doc__)
    p.add_argument("source",type=Job)
    p.add_argument("guides",type=Guides)
    p.add_argument("output",type=Path)
    p.add_argument("--frames",type=select,default=[14,38,39,41,46,50,54,56])
    args=p.parse_args()
    cv.setNumThreads(1)
    control(args.source,args.guides,args.frames,args.output)
