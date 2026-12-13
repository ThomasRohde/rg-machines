"""Validate and apply pinhole motion vectors from the original rigid bodies.

Each direction stores target minus source pixel offset at pixel centres and
a surface flag word. These are geometric, centre-of-exposure correspondences.
Material, instance and depth visibility cannot track a reflection or predict
a moving shadow. The denoising experiment also tests actual pixel colours.
"""
from argparse import ArgumentParser
from pathlib import Path
from statistics import mean
import hashlib
import cv2 as cv
import numpy as np
from .jobs import require, read, write, select
from .media import Image, ImageDraw, font, resize

BOUND, SPECULAR, VISIBLE, FAST, OUTSIDE, DIFFERENT, DEPTH = (1 << b for b in range(8,15))


def axis(h, w):
    y, x = np.indices((h, w), np.float32)
    return np.dstack((x, y))


def remap(image, xy):
    return cv.remap(image, xy, None, cv.INTER_LINEAR, borderMode=cv.BORDER_REFLECT101)


class Guides:
    def __init__(self, path, camera=False):
        self.camera = camera
        self.dir = Path(path)
        doc = read(self.dir / "guides.json")
        require(doc["schema"] == "rg-motion/1", "Unexpected guide version")
        self.info = doc
        self.cuts = dict(doc["profile"]["frames"])
        self.h, self.w = doc["height"], doc["width"]
        self.axis = axis(self.h, self.w)
        expected = {(i,j) for i in self.cuts for j in (i-1,i+1)
                    if j in self.cuts and self.cuts[i] == self.cuts[j]}
        require(expected == {tuple(k) for k in doc["profile"]["pairs"]}, "Missing or cross-shot pair")

    def check(self, job, timeline):
        require(self.info["source"] == job.spec["input"], "Different source film")
        for key in ["width", "height", "rate", "shutter"]:
            require(self.info[key] == job.settings[key], f"Different {key}")
        for i, cut in timeline.items():
            require(self.cuts.get(i) == cut, f"No matching motion guide frame {i}")

    def load(self, i, j):
        require(abs(i-j) == 1 and self.cuts[i] == self.cuts[j], "Wrong frame or shot")
        name = f"{i:06}-{j:06}.rgv"
        data = (self.dir / "vectors" / name).read_bytes()
        require(len(data) == self.w*self.h*12 and
                self.info["files"][name] == hashlib.sha256(data).hexdigest(),
                f"Damaged motion vectors {name}")
        src = np.frombuffer(data, dtype="<f4").reshape(self.h, self.w, 3)
        motion, mask = src[:, :, :2].copy(), src[:, :, 2].view("<u4").copy()
        require(np.isfinite(motion).all(), "Nonfinite vector")
        return motion, mask

    def mapping(self, i, j):
        move, flags = self.load(i,j)
        inverse, reverse = self.load(j,i)
        xy = self.axis + move
        # The target footprint must itself see the same surface when
        # traced back. Keep the 1/32 pixel remap discretization in mind.
        discrepancy = move + remap(inverse, xy)
        error = cv.magnitude(discrepancy[:,:,0], discrepancy[:,:,1])
        valid = ((flags & VISIBLE) != 0) & (remap(((reverse & VISIBLE) != 0).astype(np.float32),xy) > .999)
        return xy, flags, valid, error

    def align(self, i, j, image):
        xy, flags, valid, error = self.mapping(i, j)
        move = xy-self.axis if self.camera else None
        return remap(image,xy), history_mask(flags, valid, error, move)


def history_mask(flags, valid, error, motion=None):
    if motion is None:
        return eligible(flags, valid, error)
    # Large *uniform translations* on static scenery do not imply a
    # large change of footprint. Reject abrupt scale, shear and parallax
    # changes by bounding the Frobenius norm of J(warp)-I. Keep the speed
    # limit for any recorded body. Never transfer glass or metal here.
    slope = np.zeros(flags.shape,np.float32)
    for dx,dy in [(1,0),(0,1)]:
        derivative = cv.Sobel(motion,cv.CV_32F,dx,dy,ksize=3,scale=.125)
        slope += np.sum(derivative*derivative,axis=2)
    stable = ((flags & BOUND) == 0) & (slope < .22**2)
    relaxed = np.where(stable, flags & np.uint32(0xffffffff ^ FAST), flags)
    return eligible(relaxed, valid, error)


def eligible(flags, valid, error):
    keep = valid & (error < .35) & ((flags & (SPECULAR|FAST)) == 0)
    # A two-pixel erosion protects narrow silhouettes, soft occlusion
    # boundaries, and subpixel features on either side of the visible edge.
    return cv.erode(keep.astype(np.uint8), np.ones((5,5), np.uint8))


def fraction(mask):
    return float(np.mean(mask, dtype=np.float64))


def score(guides, i, j, draw):
    xy, flags, valid, error = guides.mapping(i,j)
    delta = xy-guides.axis
    speed = cv.magnitude(delta[:,:,0], delta[:,:,1])
    visible = flags & VISIBLE != 0
    fast = flags & FAST != 0
    spec = flags & SPECULAR != 0
    hidden = flags & (DIFFERENT|DEPTH) != 0
    fixed = eligible(flags,valid,error)
    relaxed = history_mask(flags,valid,error,delta)
    safe = relaxed if guides.camera else fixed
    mobile = visible & (flags & BOUND != 0)
    require(not np.any(visible & hidden), "Conflicting visibility mask")
    require(not np.any((fixed != 0) & (hidden | spec | fast)), "History acceptance bug")
    require(not np.any((relaxed != 0) & (hidden | spec | (fast & mobile))), "Camera acceptance bug")
    stats = dict(source=i, target=j, covered=fraction(flags!=0),visible=fraction(visible),
                 outOfFrame=fraction(flags & OUTSIDE != 0), occlusion=fraction(hidden),
                 specular=fraction(spec), fast=fraction(fast), movingRoot=fraction(mobile),
                 mutual=fraction(valid), eligible=fraction(safe),
                 fixedSpeed=fraction(fixed), trackingCamera=fraction(relaxed),
                 roundtripMedian=float(np.median(error[valid])) if valid.any() else None,
                 roundtripP99=float(np.percentile(error[valid],99)) if valid.any() else None,
                 visibleMaxSpeed=float(speed[visible].max()) if visible.any() else None,
                 rootP95=float(np.percentile(speed[mobile],95)) if mobile.any() else None)
    if not draw:
        return stats, None
    h, w = speed.shape
    # XY in screen coordinates. Hue is direction. A logarithmic scale
    # keeps the motion of the background visible during a fast impact.
    hue = np.arctan2(delta[:,:,1], delta[:,:,0]) * (180/np.pi) + 180
    brightness = np.clip(np.log1p(speed)*.25, 0, 1)
    hsv = np.dstack((hue,np.full_like(speed,.75),brightness)).astype(np.float32)
    data = cv.cvtColor(hsv, cv.COLOR_HSV2RGB)
    rgb = np.rint(255*data).astype(np.uint8)
    rgb[flags & OUTSIDE != 0] = [55,53,51]
    mask = np.full((h,w,3),[18,41,46],np.uint8)
    mask[fast] = [129,160,197]
    mask[safe!=0] = [47,146,129]
    mask[spec] = [227,166,63]
    mask[hidden] = [239,89,53]
    return stats, (resize(rgb,576), resize(mask,576))


def plot(path, views, camera):
    ink, sub = "#152e33", "#46616a"
    canvas = Image.new("RGB",(1220,214+380*len(views)),"#f3f0e9")
    d = ImageDraw.Draw(canvas)
    def label(x,y,msg,size=15,color=ink,strong=False,anchor="la"):
        d.text((x,y),msg,font=font(size,strong),fill=color,anchor=anchor)
    label(27,22,"RG    /    RIGID MOTION                 03    RECORDED POSES AND DEPTH",14,sub,True)
    label(27,51,"Where can we reuse a neighbour?",32,ink,True)
    label(27,102,"Displacement    /    hue gives direction, brightness gives speed",16,ink,True)
    title = "Allow smooth camera motion" if camera else "Fixed limit on pixel speed"
    label(618,102,title + "    /    before the colour test",16,ink,True)
    label(27,134,"Vectors run from the current frame to the previous one.",14,sub)
    for start,color,text in [(618,"#2f9281","Keep"),(698,"#e3a63f","Reflective"),(809,"#81a0c5","Fast"),
                             (889,"#ef5935","Occluded"),(1001,"#12292e","Other rejection")]:
        d.rectangle((start,139,start+10,149),fill=color)
        label(start+17,133,text,14,sub)
    for k,(stats,(rgb,mask)) in enumerate(views):
        y=170+k*380
        canvas.paste(Image.fromarray(rgb),(27,y))
        canvas.paste(Image.fromarray(mask),(618,y))
        label(27,y+334,f"F{stats['source']:03}    →    F{stats['target']:03}",16,ink,True)
        label(173,y+336,f"Peak visible displacement    {stats['visibleMaxSpeed']:.1f} px",14,sub)
        label(618,y+334,f"{stats['eligible']:.1%} eligible",16,ink,True)
        label(774,y+336,f"{stats['occlusion']:.2%} occlusion or mixed footprint",14,sub)
    label(27,canvas.height-39,"Pinhole geometry at shutter centre. Colour, highlight and shadow rejection can further reduce reuse. Camera cuts always discard history.",14,sub)
    canvas.save(path)


def audit(guides, frames):
    entries, views = [], []
    for i, j in guides.info["profile"]["pairs"]:
        results,images = score(guides,i,j,i in frames and i>j)
        entries.append(results)
        if images is not None:
            views.append((results,images))
    stats = {k:mean(values) for k in entries[0] if k not in ("source","target")
             and (values:=[m[k] for m in entries if m[k] is not None])}
    suffix = "-camera" if guides.camera else ""
    write(guides.dir/f"audit{suffix}.json",dict(source=guides.info["source"], camera=guides.camera, pairs=entries, mean=stats))
    if views:
        require({row["source"] for row,_ in views}==set(frames),"Unavailable or cross-cut frame requested")
        plot(guides.dir/f"reprojection{suffix}.png",views,guides.camera)
    print(f"{len(entries)} pairs. Eligible {stats['eligible']:.2%}, occluded or mixed {stats['occlusion']:.2%}, "
          f"average p99 round trip {stats['roundtripP99']:.4f} px.")


if __name__=="__main__":
    p=ArgumentParser(description=__doc__)
    p.add_argument("guides",type=Guides)
    p.add_argument("--show",type=select,default=[])
    p.add_argument("--track-camera",action="store_true")
    args=p.parse_args()
    cv.setNumThreads(1)
    args.guides.camera = args.track_camera
    audit(args.guides,args.show)
