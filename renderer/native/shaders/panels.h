#pragma once
#include "transport.h"

// The same window, edge strip, left fill and finite sun as studio.py.
// Blender area-light energy is total radiant flux. Lights add radiance
// along an intersecting BSDF ray without occluding the rest of the set.
struct Panel {
    float3 center,normal,x,y,le;
    float width,height,probability;
};
FN Panel panel(int i,bool room) {
    float3 p,n,x,color;
    float w,h,power,prob;
    if(i==0){
        p=room?make_float3(-.4f,2.76f,4.24f):make_float3(-.48f,1.2f,1.67f);
        n=make_float3(0,0,-1);
        x=make_float3(1,0,0);
        color=make_float3(.616f,.783f,1);
        w=room?10.f:4.3f; h=room?5.2f:2.88f; power=room?670.f:87.f;prob=.55f;
    }else if(i==1){
        p=room?make_float3(2.09f,3.8f,-1.7f):make_float3(.79f,1.26f,-.79f);
        n=unit(make_float3(0,room?.94f:.16f,0)-p);
        x=unit(cross(n,make_float3(0,1,0)));
        color=make_float3(.88f,.94f,1.f);
        w=room?.29f:.16f; h=room?1.09f:.85f;power=room?87.f:19.f;prob=.20f;
    }else{
        p=room?make_float3(-4.4f,2.37f,.12f):make_float3(-2.05f,.87f,.12f);
        n=make_float3(1,0,0);x=make_float3(0,0,1);
        color=make_float3(.667f,.795f,1);
        w=room?2.75f:1.49f;h=room?3.3f:1.72f;power=room?184.f:40.f;prob=.25f;
    }
    return {p,n,x,cross(x,n),color*(power*INV_PI/(w*h)),w,h,prob};
}

// Each coordinate interval has a density proportional to
// h^2/(h^2 + x^2)^(3/2), with primitive x/sqrt(h^2+x^2). Its inverse
// gives a continuous warp with no rejection. For a rectangle the first
// axis uses the second moment of the remaining extent in h^2. The second
// axis then samples relative to the actual first coordinate. The proposal
// approximates projected area. Its *actual* PDF is used for both MIS paths.
struct Span {
    float center,width,h2,lo,range;
};
FN Span spanFor(float center,float width,float h2) {
    // Limit concentration near the plane and fall back to uniform when
    // subtracting nearly equal endpoints would lose float precision.
    h2=fmaxf(h2,.015625f*sq(width));
    float l=center-.5f*width,r=center+.5f*width;
    float a=l*rsqrtf(h2+l*l), b=r*rsqrtf(h2+r*r);
    float d=(b-a>.006f && fmaxf(fabsf(a),fabsf(b))<.998f)?b-a:0.f;
    return {center,width,h2,a,d};
}
FN float offsetWithin(Span a,float u){
    if(a.range==0.f)return (u-.5f)*a.width;
    float t=a.lo+a.range*u;
    float x=t*sqrtf(a.h2/(1.f-t*t))-a.center;
    return fmaxf(-.5f*a.width,fminf(x,.5f*a.width));
}
FN float spanPdf(Span a,float x){
    if(a.range==0.f)return 1.f/a.width;
    float q=a.h2+sq(x+a.center);
    return a.h2*rsqrtf(q)/(q*a.range);
}
struct LightPoint {float x,y,pdf;};
// With Draw=false, input is the metric offset from panel centre of a
// BSDF sample. This avoids computing inverse transforms on the MIS path.
template<bool Draw>
FN LightPoint panelWarp(Panel a,float3 relative,float2 u){
    float cx=dot(a.x,relative),cy=dot(a.y,relative);
    float d2=sq(dot(a.normal,relative));
    Span first=spanFor(cx,a.width,d2+cy*cy+a.height*a.height/12.f);
    float x=Draw?offsetWithin(first,u.x):u.x;
    Span second=spanFor(cy,a.height,d2+sq(cx+x));
    float y=Draw?offsetWithin(second,u.y):u.y;
    return {x,y,spanPdf(first,x)*spanPdf(second,y)};
}
// Put the three panels side by side in one unit square, in proportion
// to their selection probabilities. All three are still sampled.
FN int packedPanel(float &x){
    int i=x<.55f?0:x<.75f?1:2;
    x=i==0?x/.55f:i==1?(x-.55f)/.20f:(x-.75f)/.25f;
    return i;
}
