#pragma once
// The full estimator is in solar.h. A small independently scrambled set
// of camera paths asks whether a smooth reflection comes within about
// six solar radii of the disc. Use every pilot ray and throw away its
// radiance. The projected cone affects variance and cost only.
FN bool nearDisc(u32 x,u32 y,Sampler sam){
    float time=params.shutter?shutterTime(sam.one()):.5f;
    Basis view={};
    Ray ray=cameraRay(x,y,sam,time,view);
    Hit hit=trace(ray,time,CAMERA);
    if(hit.instance==MISS || (params.meshes[hit.instance].tri[hit.primitive].w&255u)!=Glass)
        return false;
    Surface s=shade(ray,hit,time);
    return s.front && dot(reflect3(ray.dir,s.axis.n),sun())>=.9974f;
}

FN float solarPartial(u32 idx,u32 first,u32 limit){
    u32 x=idx%params.width, y=idx/params.width;
    PixelNet net=pixels(x,y,idx,params.seed,0u,0u);
    float sum=0.f;
    #pragma unroll 1
    for(u32 n=first;n<limit;++n)sum+=solarWeight(x,y,net.draw(n));
    return sum;
}
FN void addDisc(u32 idx,float sum,u32 samples){
    params.color[idx]=params.color[idx]+sunlight()*(SUN_PDF*sum/float(samples));
}

// Reuse the continuation list ABI for a separate, bounded work queue.
// start = stage, end = pilot or bundle size. solar = current estimator size.
// firstY is the offset within the compact list for stages 1 and 2.
extern "C" __global__ void __raygen__path(){
    const Pass &p=params.pass;
    uint3 coord=optixGetLaunchIndex();
    if(p.start==0u){
        u32 idx=p.active[coord.x],x=idx%params.width,y=idx/params.width;
        PixelNet pilot=pixels(x,y,idx,params.seed^0xb7e15163u,0u,0u);
        u32 hits=0;
        #pragma unroll 1
        for(u32 n=0;n<p.end;++n)hits+=nearDisc(x,y,pilot.draw(n));
        if(hits)p.next[atomicAdd(p.size,1u)]=idx;
        else addDisc(idx,solarPartial(idx,0u,params.solar),params.solar);
        return;
    }
    const u32 idx=p.next[params.firstY+coord.y];
    const u32 groups=params.solar/p.end;
    if(p.start==1u){
        u32 first=coord.x*p.end;
        float value=solarPartial(idx,first,first+p.end);
        p.moments[coord.y*groups+coord.x]=make_float2(value,0.f);
    }else{
        // Add short contiguous runs in pixel sample order. Floating
        // point addition never follows the atomic insertion order.
        float sum=0.f;
        for(u32 i=0;i<groups;++i)sum+=p.moments[coord.y*groups+i].x;
        addDisc(idx,sum,params.solar);
    }
}
