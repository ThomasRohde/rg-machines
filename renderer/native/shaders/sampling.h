#pragma once
#include "layout.h"

#include "net.h"

#include "lens.h"
struct Ray {float3 origin,dir;};
FN Ray cameraRay(u32 x,u32 y,Sampler &sam,float time,Basis &view){
    float f=time*(KEYS-1);
    int i=min(KEYS-2,int(f)); f-=i;
    const Lens &a=params.lens[i],&b=params.lens[i+1];
    float3 eye=lerp3(a.eye,b.eye,f);
    float3 forward=unit(lerp3(a.forward,b.forward,f));
    float3 right=unit(lerp3(a.right,b.right,f));
    float3 up=unit(cross(right,forward));
    right=cross(forward,up);
    // The OptiX HDR guide is in right-handed camera space. Preserve
    // the sampled orientation even at a cut or during a fast pan.
    view={right,up,-forward};
    float2 jitter=sam.pair(),lens=aperture(sam.pair());
    jitter=make_float2(pixelSample(jitter.x,params.pixelFilter),pixelSample(jitter.y,params.pixelFilter));
    float u=(2.f*(x+jitter.x)/params.width-1.f)*a.halfWidth;
    float v=(1.f-2.f*(y+jitter.y)/params.height)*a.halfHeight;
    float3 offset=(right*lens.x+up*lens.y)*mix(a.aperture,b.aperture,f);
    return {eye+offset,unit((forward+right*u+up*v)*mix(a.focus,b.focus,f)-offset)};
}
