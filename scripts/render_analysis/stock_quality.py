"""Measure linear colour, roughness and normal errors for the palette chart."""
from argparse import ArgumentParser
from pathlib import Path
from .jobs import read, write, require
from .media import Image, ImageDraw, font

import cv2 as cv
import numpy as np


def read_chart(folder, native):
    chart = read(folder/"stocks.json")
    w,h,n = chart["width"],chart["height"],chart["pitch"]
    data = {}
    split = lambda a: a.reshape(h//n,n,w//n,n,-1).transpose(0,2,1,3,4).reshape(-1,n,n,a.shape[-1])
    for i, t in enumerate(chart["trials"]):
        def channel(key):
            image = cv.imread(str(folder/f"{i}-{key}.exr"),cv.IMREAD_UNCHANGED)
            require(image is not None and image.shape==(h,w,3), "Unexpected chart")
            return image[:,:,::-1]
        source = np.dstack((channel("albedo"),channel("rough")[:,:,0],channel("normal")*2-1))
        output = np.fromfile(native/f"{i}.f32",dtype="<f4").reshape(h,w,14)
        require(np.isfinite(output).all(), "Bad shader samples")
        values = np.stack([split(x) for x in (source,output[:,:,:7],output[:,:,7:])],axis=1)
        for k,name in enumerate(chart["patches"]):
            data.setdefault(name,[]).append(values[k])
    return {k:np.stack(a,axis=1) for k,a in data.items()}


def measure(x, y):
    rgb = np.abs(x[:,:3]-y[:,:3])
    dr = np.abs(x[:,3]-y[:,3])
    normal = np.clip(np.linalg.norm(x[:,4:]-y[:,4:],axis=1)/2,0,1)
    angle = np.degrees(2*np.arcsin(normal))
    result = dict(linearMAE=float(np.mean(rgb)), linearP99=float(np.percentile(rgb,99)),
                  redMean=float(np.mean(y[:,0])), linearBias=float(np.mean(y[:,:3]-x[:,:3])),
                  roughMAE=float(np.mean(dr)),roughMean=float(np.mean(y[:,3])),
                  roughStd=float(np.std(y[:,3])),normalMeanDegrees=float(np.mean(angle)),
                  normalP99Degrees=float(np.percentile(angle,99)),
                  normalSpread=np.std(y[:,4:6],axis=0).tolist())
    if np.std(x[:,3])>1e-6 and np.std(y[:,3])>1e-6:
        result.update(roughCorrelation=float(np.corrcoef(x[:,3],y[:,3])[0,1]))
    return result


def compare(series):
    results = {}
    for name, chart in series.items():
        ref, fast, detailed = chart[:,:,2:-2,2:-2,:].reshape(3,-1,7)
        stats = {key:measure(ref,samples) for key,samples in
                 [("reference",ref),("basic",fast),("detail",detailed)]}
        results[name] = stats
        def row(key):
            return " ".join(f"{r.get(key,0.):.5f}" for r in list(stats.values())[1:])
        print(f"{name:10}  RGB {row('linearMAE')}   rough {row('roughMAE')}   "
              f"corr {row('roughCorrelation')}   angle {row('normalMeanDegrees')}")
    return results


def illustration(series, stats, out):
    paper, ink, sub, line, teal = "#f3f0e9","#152e33","#46616a","#d6d5cc","#007f74"
    image=Image.new("RGB",(1130,816),paper)
    d=ImageDraw.Draw(image)
    def label(x,y,msg,size=15,color=ink,strong=False,anchor="la"):
        d.text((x,y),msg,font=font(size,strong),fill=color,anchor=anchor)
    label(35,21,"RG    /    OPTICAL BENCH                                     04     MATERIAL INPUTS",14,sub,True)
    label(35,46,"Does the surface pattern stay in place?",31,ink,True)
    specs = [("end",2,"End grain","Base colour"),
             ("brass",0,"Brass","Roughness"),
             ("ivory",0,"Lacquered ivory","Roughness")]
    for k,name in enumerate(["Cycles", "First shader", "Detailed shader"]):
        label(288+212*k,107,name,17,ink,True,anchor="ma")
    label(873,104,"Mean absolute error",17,ink,True)
    for row,(name,trial,title,signal) in enumerate(specs):
        y=146+row*195
        label(35,y+55,title,16,ink,True)
        label(35,y+82,signal,14,sub)
        for k,rgb in enumerate(series[name][:,trial]):
            if signal=="Base colour":
                field=np.clip(rgb[:,:,:3],0,1)**(1/2.4)
                key="linearMAE"
            else:
                value=(rgb[:,:,3]-stats[name]["reference"]["roughMean"])*9.0+.5
                field=np.repeat(np.clip(value,0,1)[:,:,None],3,axis=2)
                key="roughMAE"
            pixels=np.rint(field[19:109,19:109]*255).astype(np.uint8)
            image.paste(Image.fromarray(pixels).resize((180,180),Image.Resampling.NEAREST),(198+212*k,y))
        label(875,y+34,"First shader",14,sub)
        label(875,y+56,f"{stats[name]['basic'][key]:.6f}",22,ink,True)
        label(875,y+100,"Detailed shader",14,sub)
        error=stats[name]["detail"][key]
        label(875,y+122,f"{error:.6f}" if error >= 1e-6 else "< 0.000001",22,teal,True)
    d.line((35,741,1095,741),fill=line)
    label(35,756,"Three texture scales   /   46,128 samples per finish   /   linear colour or scalar roughness, range 0–1",15,ink,True)
    label(35,782,"2× crops of the actual material signals before lighting. Roughness contrast is amplified 9× for visibility. Errors cover all three scales.",14,sub)
    image.save(out)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("chart",type=Path)
    parser.add_argument("result",type=Path)
    args = parser.parse_args()
    cv.setNumThreads(1)
    output=read_chart(args.chart,args.result)
    stats=compare(output)
    write(args.result/"quality.json",stats)
    illustration(output,stats,args.result/"stocks.png")
    # Keep these checks separate. Averaging the three signals can
    # conceal an inverted normal or a changed UV convention.
    for name,row in stats.items():
        check=row["detail"]
        require(check["linearMAE"] < .002 and check["roughMAE"] < .0001,
                f"Colour or roughness mismatch on {name}")
        mapped=name in ("maple","walnut","oak","end","ebony","parquet")
        require(check["normalMeanDegrees"] < (.2 if mapped else .002),
                f"Surface normal mismatch on {name}")


if __name__=="__main__":
    main()
