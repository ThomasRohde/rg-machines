#pragma once
#include "light.h"
#include "microglass.h"

// A second estimator for one term of emitted(): the unoccluded solar
// disc in the front reflection of the first glass hit. Sky, softboxes,
// scene reflection and all transmitted light remain in the main pass.
// The flag is computed from camera coverage, never the light samples.
FN float solarWeight(u32 x,u32 y,Sampler sam) {
    float time=params.shutter?shutterTime(params.joint?coupledTime(sam):sam.one()):.5f;
    Basis view={};
    Ray ray=cameraRay(x,y,sam,time,view);
    Hit hit=trace(ray,time,CAMERA);
    if(hit.instance==MISS || (params.meshes[hit.instance].tri[hit.primitive].w&255u)!=Glass)
        return 0.f;
    Surface s=shade(ray,hit,time);
    if(!s.front)return 0.f;
    Sampler slope=sam;
    slope.dim+=96;
    GlassEvent event=roughGlass(s,-ray.dir,sam.one(),slope.pair(),0.f);
    float3 d=event.mirror;
    if(event.directWeight<=0.f || dot(d,sun())<SUN_COS)return 0.f;
    // The full reflection sees BOUNCE visibility. The shadow mask is
    // different (for example on a wall behind a connected emitter).
    Hit obstacle=trace({offsetPoint(s,d),d},time,BOUNCE);
    return obstacle.instance==MISS?event.directWeight:0.f;
}

#ifdef RG_DISC
#include "disc.h"
#else
extern "C" __global__ void __raygen__path(){
    uint3 coord=optixGetLaunchIndex();
    u32 x=coord.x,y=coord.y+params.firstY;
    u32 index=y*params.width+x;
    if(!(params.counts[index]&SOLAR_PIXEL))return;
    PixelNet net=pixels(x,y,index,params.seed,0u,0u);
    float sum=0.f;
    for(u32 n=0;n<params.solar;++n)
        sum+=solarWeight(x,y,net.draw(n));
    // Include all misses in the denominator, even at a mixed pixel.
    params.color[index]=params.color[index]+sunlight()*(SUN_PDF*sum/float(params.solar));
}
#endif
