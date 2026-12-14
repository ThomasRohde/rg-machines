"""Directional reflectance of an IOR 1.5 GGX interface.

We integrate a constant radiance environment with a Hammersley sequence over
the visible normal distribution. The change of measure cancels D and the
view masking factor analytically. Computation is independent of ray tracing.
"""
import numpy as np
from pathlib import Path
import argparse


def disk(n):
    k = np.arange(n)
    v = np.zeros(n)
    for i in range(n.bit_length()-1):
        v += ((k >> i) & 1) * (2.**(-1-i))
    r = np.sqrt((k + 0.5)/n)
    return r * np.cos(2*np.pi*v), r * np.sin(2*np.pi*v)


def integrate(roughness, mu, x, y):
    alpha = max(.001, roughness*roughness)
    z = np.maximum(1e-8,mu[:,None])
    v = np.sqrt(np.maximum(0.,1-z*z))
    dv = np.hypot(z, alpha*v)
    vz, vx = z/dv, alpha*v/dv
    # Basis of the projected visible disk. Stretch the clipped half of
    # the disk and undo the ellipsoidal stretch when constructing h.
    b = .5*((1+vz)*y+(1-vz)*np.sqrt(1-x*x))
    c = np.sqrt(np.maximum(0., 1-x*x-b*b))
    hx, hy, hz = alpha*(c*vx-b*vz), alpha*x, np.maximum(0., c*vz+b*vx)
    scale = 1/np.sqrt(hx*hx+hy*hy+hz*hz)
    d = (v*hx+z*hz)*scale
    cos_i = 2*d*hz*scale-z
    root = np.sqrt(1.25+d*d)
    fresnel = .5*(((d-root)/(d+root))**2 + ((2.25*d-root)/(2.25*d+root))**2)
    positive = np.maximum(cos_i,0.)
    di = np.sqrt(alpha*alpha+(1-alpha*alpha)*positive**2)
    masking = positive*(dv+z) / (positive*dv+di*z)
    return np.mean(fresnel*masking, axis=1)


def generate(steps, rays):
    sample = disk(rays)
    mu = np.linspace(0,1,steps+1)**1.5
    radii = np.linspace(0,1,steps+1)
    reflectance = np.array([integrate(r,mu,*sample) for r in radii])
    return radii, mu, reflectance


def measure(path, steps=48, rays=8192):
    if path.exists():
        a = np.load(path)
        r,mu,E = a["roughness"],a["mu"],a["E"]
    else:
        r,mu,E = generate(steps,rays)
        np.savez(path,roughness=r,mu=mu,E=E)
    print("rms roughness    ".ljust(22)+ " ".join("%5.3f"%u for u in mu[::6]))
    avg = np.trapezoid(2*mu*E,mu,axis=1)
    for a,v,w in zip(r[::3],E[::3],avg[::3]):
        print(f"r={a:5.3f} mean={w:.4f}   " + " ".join("%5.3f"%u for u in v[::6]))
    return r,mu,E


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("--steps",type=int,default=48)
    parser.add_argument("--rays",type=int,default=8192)
    args=parser.parse_args()
    measure(args.out,args.steps,args.rays)
