#pragma once
#include "surface.h"
#include "confidence.h"

// Entries have no temporal feedback. Each view is a complete, denoised,
// native-resolution rendering of one exposure. Pairwise warm-up is bounded.
struct RigidStep {float4 rotation;float3 shift;float deforming;};
struct Window {
    FilmPixel* pixels[3];
    const RigidStep* steps[2];
    Lens adjacent[2];
    u32 count,pack;
};
static_assert(sizeof(FilmPixel)==20 && sizeof(Window)==176 && sizeof(RigidStep)==32);

FN float3 filmVector(const Lens& lens,u32 x,u32 y){
    float u=((2.f*x+1.f)/params.width-1.f)*lens.halfWidth;
    float v=(1.f-(2.f*y+1.f)/params.height)*lens.halfHeight;
    return lens.forward+lens.right*u+lens.up*v;
}
FN void storeFrame(const Window& win,const Lens& view,u32 x,u32 y,u32 idx){
    Ray ray={view.eye,unit(filmVector(view,x,y))};
    Hit h=trace(ray,.5f,CAMERA);
    u32 key=0;
    float depth=0.f;
    if(h.instance!=MISS) {
        u32 id=params.meshes[h.instance].tri[h.primitive].w&255u;
        key=((h.instance+1u)<<8)|id;
        depth=dot(ray.dir,view.forward)*h.t;
    }
    // The solar marker persists on device until this slot is complete.
    // In the full-edge programs, all mixed metal and glass pixels also
    // use exactly the cap. A zero key excludes both outgoing history and
    // incoming bilinear taps, with one extra pixel on the current grid.
    if(win.pack>=2u){
        u32 samples=params.counts[idx];
        if((samples&SOLAR_PIXEL)||(win.pack==3u&&(samples&0x3fffu)==params.samples))key=0;
    }
    win.pixels[0][idx]={params.color[idx],key,depth};
}
// Pin the correspondence to a mesh in local space. Reject if a dynamic
// point moves quickly, or the receiving pixel sees a different surface.
FN bool reproject(const Window& win,u32 i,const FilmPixel& current,
                  float3 world,float pitch,float3& out){
    const RigidStep& step=win.steps[i][(current.key>>8)-1u];
    if(step.deforming!=0.f)return false;
    float3 moved=rotate(step.rotation,world)+step.shift;
    float3 offset=moved-world;
    if(!nearRest(dot(offset,offset),pitch))return false;
    const Lens& v=win.adjacent[i];
    float3 rel=moved-v.eye;
    float z=dot(rel,v.forward);
    if(z<=.00015f)return false;
    float x=(1.f+dot(rel,v.right)/(v.halfWidth*z))*(.5f*params.width)-.5f;
    float y=(1.f-dot(rel,v.up)/(v.halfHeight*z))*(.5f*params.height)-.5f;
    if(!(x>=0.f && y>=0.f && x<float(params.width-1u) && y<float(params.height-1u)))return false;
    u32 j=u32(y)*params.width+u32(x);
    float dx=x-u32(x),dy=y-u32(y);
    float px=2.f*v.halfHeight*z/params.height;
    const FilmPixel* image=win.pixels[i+1];
    const FilmPixel a=image[j],b=image[j+1],c=image[j+params.width],d=image[j+params.width+1];
    if(!consistent(a,current.key,z,px) || !consistent(b,current.key,z,px) ||
       !consistent(c,current.key,z,px) || !consistent(d,current.key,z,px))return false;
    out=lerp3(lerp3(a.light,b.light,dx),lerp3(c.light,d.light,dx),dy);
    return true;
}
FN void filterFrame(const Window& win,const Lens& view,u32 x,u32 y,u32 idx){
    FilmPixel cur=win.pixels[0][idx];
    params.color[idx]=cur.light;
    params.counts[idx]=0;
    if(!reusable(cur.key)||x==0||y==0||x+1==params.width||y+1==params.height)return;
    // Keep silhouettes and material boundaries in the current exposure.
    Range3 range={cur.light,cur.light};
    for(u32 v=y-1;v<=y+1;++v)for(u32 u=x-1;u<=x+1;++u){
        const FilmPixel tap=win.pixels[0][v*params.width+u];
        if(cur.key!=tap.key)return;
        range.low=low3(range.low,tap.light);
        range.high=high3(range.high,tap.light);
    }
    float3 pos=view.eye+filmVector(view,x,y)*cur.depth;
    float pitch=2.f*view.halfHeight*cur.depth/params.height;
    float3 change=rgb(0);
    float sum=0.f;
    for(u32 k=0;k<win.count;k++){
        // Preserve the exact input in static shots, including high-frequency detail.
        if(maxChange(cur.light,win.pixels[k+1][idx].light)<1e-6f)continue;
        float3 next;
        if(!reproject(win,k,cur,pos,pitch,next))continue;
        float w=historyWeight(cur.light,next);
        if(w<=.001f)continue;
        change=change+(bounded(next,range,cur.light)-cur.light)*w;
        sum+=w;
    }
    params.color[idx]=cur.light+change/(1.f+sum);
    params.counts[idx]=sum>0.f?1:0;
}
extern "C" __global__ void __raygen__path(){
    uint3 coord=optixGetLaunchIndex();
    const Window& win=*params.window;
    u32 x=coord.x,y=coord.y+params.firstY,idx=y*params.width+x;
    const Lens& v=params.lens[KEYS/2];
    if(win.pack)storeFrame(win,v,x,y,idx);
    else filterFrame(win,v,x,y,idx);
}
