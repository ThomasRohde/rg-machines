#pragma once
#include "budget.h"

// Determine a pixel's material coverage independently of its path samples.
// Pinhole plus four points in the nine-blade aperture. The coordinates
// are fixed across the film. A point at the focus distance is invariant
// to the lens offset. The shutter keys use object and camera motion.
struct OpticalProbe {u32 key;float x,y,r,s;};
FN OpticalProbe extentProbe(u32 slot) {
    switch(slot) {
        case 0:return {4,0.f,0.f,0.f,0.f};
        case 1:return {1,-.35f,-.35f,-.56f,-.56f};
        case 2:return {3,+.35f,+.35f,+.56f,-.56f};
        case 3:return {5,+.35f,-.35f,-.56f,+.56f};
        default:return {7,-.35f,+.35f,+.56f,+.56f};
    }
}
struct FootprintHit {u32 instance,id;float distance;};
FN bool distinct(FootprintHit center,FootprintHit other) {
    return center.id!=other.id || center.instance!=other.instance ||
        fabsf(other.distance-center.distance)>.02f*center.distance;
}
FN u32 footprintBudget(u32 tier,bool mixed,u32 limit,bool sparse) {
    // All tier increments are fractions of the maximum, so a user's cap
    // remains binding even for odd values or a one-sample diagnostic.
    if(tier==4u)return limit;
    if(mixed)++tier;
    if(sparse&&tier==1u)return (3u*limit+15u)/16u;
    return (tier*limit+3u)/4u;
}

#ifdef __CUDACC__
FN FootprintHit footprintHit(u32 x,u32 y,u32 slot){
    OpticalProbe p=extentProbe(slot);
#ifdef RG_SHORT_PROBE
    if(slot){
        float polarity=slot==1u?-1.f:1.f;
        float orthogonal=((x^y)&1u)?-polarity:polarity;
        p={slot==1u?1u:7u,.35f*polarity,.35f*orthogonal,.56f*orthogonal,-.56f*polarity};
    }
#endif
    u32 key=params.shutter?p.key:KEYS/2;
    const Lens &l=params.lens[key];
    float u=((2.f*(x+.5f+p.x))/params.width-1.f)*l.halfWidth;
    float v=(1.f-(2.f*(y+.5f+p.y))/params.height)*l.halfHeight;
    float3 offset=(l.right*p.r+l.up*p.s)*l.aperture;
    Ray r={l.eye+offset,unit((l.forward+l.right*u+l.up*v)*l.focus-offset)};
    Hit hit=trace(r,float(key)/(KEYS-1),CAMERA);
    u32 id=hit.instance==MISS?Sky:params.meshes[hit.instance].tri[hit.primitive].w&255u;
    return {hit.instance,id,hit.t};
}
FN u32 opticalBudget(u32 x,u32 y,u32 limit,bool &glass) {
    FootprintHit center=footprintHit(x,y,0);
    u32 tier=focusBudget(center.id,4u);
    bool mixed=false;
#ifdef RG_SHORT_PROBE
    // Pinhole plus two off-axis samples. Alternate diagonals to cover
    // both sensor axes without introducing any time dependence.
    constexpr u32 probes=2;
#else
    constexpr u32 probes=4;
#endif
    #pragma unroll 1
    for(u32 k=1;k<=probes && tier!=4u;++k) {
        FootprintHit q=footprintHit(x,y,k);
        u32 value=focusBudget(q.id,4u);
        tier=value>tier?value:tier;
        mixed=mixed||distinct(center,q);
    }
    glass=tier==4u;
#ifdef RG_METAL_EDGE
    if(tier==2u && mixed)return limit;
#endif
#ifdef RG_SPARSE
    return footprintBudget(tier,mixed,limit,true);
#else
    return footprintBudget(tier,mixed,limit,false);
#endif
}
#endif
