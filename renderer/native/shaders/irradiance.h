#pragma once
#include "light.h"

// Receiver-space irradiance divided by pi. Never warp a glass, metal or
// lacquer highlight, a primary shadow, or an entire RGB image. Eligibility
// is per actual subpixel hit, including depth of field and motion time.
FN u32 keyOf(u32 instance,u32 material){
    return (instance<<8)|material;
}
FN bool receiver(u32 instance,u32 id){
    return !params.meshes[instance].dynamic &&
        (id<=End || id==Ivory || id==Red || (id>=Plaster && id<Sky));
}
FN Record locate(u32 x,u32 y){
    const History &h=params.history;
    const Lens &l=params.lens[KEYS/2];
    float u=((2.f*x+1.f)/h.width-1.f)*l.halfWidth;
    float v=(1.f-(2.f*y+1.f)/h.height)*l.halfHeight;
    Ray r={l.eye,unit(l.forward+l.right*u+l.up*v)};
    Hit hit=trace(r,.5f,CAMERA);
    Record site={rgb(0),MISS,rgb(0),rgb(0),0.f,0.f};
    if(hit.instance==MISS)return site;
    Surface s=shade(r,hit,.5f);
    if(!receiver(hit.instance,s.id))return site;
    // The Rust scheduler bounds all recorded positions, including between
    // output frames. Reject near-field indirect shadows of moving objects.
    for(u32 i=0;i<h.count;i++){
        float4 sphere=h.bounds[i];
        float3 delta=s.pos-make_float3(sphere.x,sphere.y,sphere.z);
        if(dot(delta,delta)<sphere.w)return site;
    }
    return {s.pos,keyOf(hit.instance,s.id),s.ng,rgb(0),s.rough,s.coat};
}
FN bool lookup(const Surface &s,u32 instance,float3 &value) {
    if(!receiver(instance,s.id))return false;
    const History &h=params.history;
    float total=0.f;
    float3 c=rgb(0);
    for(int k=0;k<2;k++){
        const Grid &g=h.grids[k];
        if(g.weight<=0.f)continue;
        float3 rel=s.pos-g.lens.eye;
        float z=dot(rel,g.lens.forward);
        if(z<=.00015f)continue;
        float u=(dot(rel,g.lens.right)/(g.lens.halfWidth*z)+1.f)*h.width*.5f-.5f;
        float v=(1.f-dot(rel,g.lens.up)/(g.lens.halfHeight*z))*h.height*.5f-.5f;
        if(u<0.f||v<0.f||u>=float(h.width-1)||v>=float(h.height-1))continue;
        int i=int(u),j=int(v);
        float dx=u-i,dy=v-j;
        float footprint=2.f*g.lens.halfHeight*z/h.height;
        for(int p=0;p<4;p++){
            const Record &r=g.records[(j+(p>>1))*h.width+i+(p&1)];
            if(r.key!=keyOf(instance,s.id) || dot(r.normal,s.ng)<.995f)continue;
            float3 d=r.pos-s.pos;
            if(fabsf(dot(d,s.ng))>.00012f+.07f*footprint || dot(d,d)>sq(3.f*footprint))continue;
            float w=g.weight*((p&1)?dx:1.f-dx)*((p&2)?dy:1.f-dy);
            c=c+r.irradiance*w;
            total+=w;
        }
    }
    if(total<.65f)return false;
    value=c/total;
    return true;
}
FN Ray irradianceRay(const Record &r,Sampler &sam) {
    float3 p=r.pos;
    float epsilon=1.6e-6f+1.5e-6f*max3(make_float3(fabsf(p.x),fabsf(p.y),fabsf(p.z)));
    return {p+r.normal*epsilon,world(basis(r.normal),hemisphere(sam.pair()))};
}
