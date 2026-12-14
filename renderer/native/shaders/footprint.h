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
FN u32 opticalBudget(u32 x,u32 y,u32 limit) {
    FootprintHit center=footprintHit(x,y,0);
    u32 tier=focusBudget(center.id,4u);
    bool mixed=false;
    #pragma unroll 1
    for(u32 slot=1;slot<=4 && tier!=4u;++slot) {
        FootprintHit q=footprintHit(x,y,slot);
        u32 value=focusBudget(q.id,4u);
        tier=value>tier?value:tier;
        mixed=mixed||distinct(center,q);
    }
#ifdef RG_SPARSE
    return footprintBudget(tier,mixed,limit,true);
#else
    return footprintBudget(tier,mixed,limit,false);
#endif
}
#endif
