#pragma once
#include "layout.h"

#include "net.h"

FN float2 disk(float2 u){
    float r=sqrtf(u.x),s,c;
    __sincosf(2.f*PI*u.y,&s,&c);
    return make_float2(r*c,r*s);
}
FN float3 hemisphere(float2 u){
    float2 d=disk(u);
    return make_float3(d.x,d.y,sqrtf(fmaxf(0.f,1.f-u.x)));
}
FN float2 aperture(float2 u){
    // Uniform area over nine sectors, avoiding rejection at blade edges.
    float blade=u.x*9.f, i=floorf(blade), r=sqrtf(u.y);
    float sn,cs;
    __sincosf((i+.5f)*2.f*PI/9.f,&sn,&cs);
    float x=r*.93969262f,y=(2.f*(blade-i)-1.f)*r*.34202014f;
    return make_float2(cs*x-sn*y,sn*x+cs*y);
}
struct Ray {float3 origin,dir;};
FN Ray cameraRay(u32 x,u32 y,Sampler &sam,float time){
    float f=time*(KEYS-1);
    int i=min(KEYS-2,int(f)); f-=i;
    const Lens &a=params.lens[i],&b=params.lens[i+1];
    float3 eye=lerp3(a.eye,b.eye,f);
    float3 forward=unit(lerp3(a.forward,b.forward,f));
    float3 right=unit(lerp3(a.right,b.right,f));
    float3 up=cross(right,forward);
    float2 jitter=sam.pair(),lens=aperture(sam.pair());
    float u=(2.f*(x+jitter.x)/params.width-1.f)*a.halfWidth;
    float v=(1.f-2.f*(y+jitter.y)/params.height)*a.halfHeight;
    float3 offset=(right*lens.x+up*lens.y)*mix(a.aperture,b.aperture,f);
    return {eye+offset,unit((forward+right*u+up*v)*mix(a.focus,b.focus,f)-offset)};
}
