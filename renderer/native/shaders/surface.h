#pragma once
#include "sampling.h"

struct Hit {u32 instance,primitive;float u,v,t;};
extern "C" __global__ void __miss__open(){optixSetPayload_0(MISS);}
extern "C" __global__ void __closesthit__triangle(){
    float2 uv=optixGetTriangleBarycentrics();
    optixSetPayload_0(optixGetInstanceId());
    optixSetPayload_1(optixGetPrimitiveIndex());
    optixSetPayload_2(__float_as_uint(uv.x));
    optixSetPayload_3(__float_as_uint(uv.y));
    optixSetPayload_4(__float_as_uint(optixGetRayTmax()));
}
// The camera and bounce dispatches must remain distinct. In an earlier
// build the single, mask-dependent optixTrace site did not preserve the
// primary albedo of moving objects across successive samples. Keep this
// invariant covered by raw_film_guides on the actual compiled pipeline.
FN Hit trace(Ray r,float time,u32 visibility){
    u32 a=MISS,b=0,c=0,d=0,e=__float_as_uint(200.f);
    if(visibility==BOUNCE){
        optixTraverse(params.world,r.origin,r.dir,0.f,200.f,time,
            BOUNCE,OPTIX_RAY_FLAG_DISABLE_ANYHIT,0,1,0,a,b,c,d,e);
        // A reorder between traverse and invoke is significant even
        // for the control that separately groups live shading paths.
        // Omitting it changed moving primary guides on our RTX 4060.
#ifdef RG_HINT
        u32 hint=3u;
        if(optixHitObjectIsHit()){
            u32 instance=optixHitObjectGetInstanceId();
            u32 primitive=optixHitObjectGetPrimitiveIndex();
            u32 id=params.meshes[instance].tri[primitive].w&255u;
            hint=id<=End?0u:metal(id)?1u:id==Glass?2u:3u;
        }
        optixReorder(hint,2u);
#else
        optixReorder();
#endif
        optixInvoke(a,b,c,d,e);
    }else{
        optixTrace(params.world,r.origin,r.dir,.00015f,200.f,time,
            CAMERA,OPTIX_RAY_FLAG_DISABLE_ANYHIT,0,1,0,a,b,c,d,e);
    }
    return {a,b,__uint_as_float(c),__uint_as_float(d),__uint_as_float(e)};
}
FN bool unblocked(float3 origin,float3 direction,float limit,float time){
    // The light can be inside an emissive filament. Let its own shell,
    // a translucent halo and the smoke trail pass shadow rays.
    // Flexible liquids share one acceleration structure with opaque
    // animated details, so test each interface along the shadow ray.
    if(params.lampCount || params.wet) {
        for(int layer=0;layer<24;layer++){
            u32 a=MISS,b=0,c=0,d=0,e=0;
            optixTrace(params.world,origin,direction,0.f,limit,time,SHADOW,
                OPTIX_RAY_FLAG_DISABLE_ANYHIT,0,1,0,a,b,c,d,e);
            if(a==MISS)return true;
            u32 id=params.meshes[a].tri[b].w&255u;
            if((id<Flame||id>Glow) && id!=Water)return false;
            float step=__uint_as_float(e)+.000003f;
            origin=origin+direction*step;
            limit-=step;
            if(limit<=0.f)return true;
        }
        return false;
    }
    const u32 flags=OPTIX_RAY_FLAG_DISABLE_ANYHIT|OPTIX_RAY_FLAG_TERMINATE_ON_FIRST_HIT|
        OPTIX_RAY_FLAG_DISABLE_CLOSESTHIT;
#ifdef RG_SHADOW
    optixTraverse(params.world,origin,direction,0.f,limit,time,SHADOW,flags,0,1,0);
    return optixHitObjectIsMiss();
#else
    u32 hit=0;
    optixTrace(params.world,origin,direction,0.f,limit,time,SHADOW,flags,0,1,0,hit);
    return hit==MISS;
#endif
}
#include "stock.h"
FN float3 offsetPoint(const Surface &s,float3 direction) {
    // Scale with distance from the local origin, staying below the thin
    // ribbon and veneer dimensions of the workshop.
    float eps=1.6e-6f+1.5e-6f*max3(make_float3(fabsf(s.pos.x),fabsf(s.pos.y),fabsf(s.pos.z)));
    return s.pos+s.ng*copysignf(eps,dot(direction,s.ng));
}
FN float3 wood(u32 id,float2 uv,float &rough,float3 &normal,const Basis &frame) {
    u32 set=id==Maple||id==End?0:id==Oak||id==Parquet?4:2;
    float4 c=tex2D<float4>(params.maps[set],uv.x,1.f-uv.y);
    float4 n=tex2D<float4>(params.maps[set+1],uv.x,1.f-uv.y);
    float3 raw=make_float3(linear(c.x),linear(c.y),linear(c.z));
    rough=.17f+.48f*n.w;
    float3 bump=unit(world(frame,make_float3(n.x*2.f-1.f,n.y*2.f-1.f,n.z*2.f-1.f)));
    normal=unit(lerp3(normal,bump,.87f));
#if defined(RG_DETAIL) || defined(RG_METAL)
    return stain<true>(id,uv,raw);
#else
    return stain<false>(id,uv,raw);
#endif
}
#if defined(RG_DETAIL) || defined(RG_METAL)
// Derivative axes follow the same world convention as the reference.
// Motion and a primitive's own placement are both removed before taking
// object-coordinate samples. The UV Jacobian is in the original triangle.
FN Basis bumpAxes(float3 ng){
    float3 a=cross(make_float3(1,1,-1),ng);
    if(dot(a,a)<1e-12f)a=cross(make_float3(-1,1,-1),ng);
    a=unit(a);
    return {a,cross(ng,a),ng};
}
FN float2 shiftUV(float2 uv,float3 direction,float3 sx,float3 sy,float2 edge,float2 side){
    float a=dot(direction,sx),b=dot(direction,sy);
    return make_float2(uv.x+a*edge.x+b*side.x,uv.y+a*edge.y+b*side.y);
}
FN float brushed(float2 uv,float3 &normal,float3 ng,float3 e,float3 f,
                 float2 edge,float2 side,float step,bool bump){
    if(!bump)return polish(uv);
#ifdef RG_POLISH_SLOPE
    float3 gradient;
    float center=brushedSlope(uv,gradient);
#else
    float center=polish(uv);
#endif
    float det=dot(cross(e,f),ng);
    if(fabsf(det)>1e-15f) {
        Basis basis=bumpAxes(ng);
#ifdef RG_POLISH_SLOPE
        float3 sx=cross(f,ng)*(1.f/det);
        float3 sy=cross(ng,e)*(1.f/det);
        float3 g=sx*(edge.x*gradient.x+edge.y*gradient.y)+sy*(side.x*gradient.x+side.y*gradient.y);
        normal=heightNormal(normal,basis.x,basis.y,1.f,0.f,dot(g,basis.x),dot(g,basis.y),.000006f,.22f);
#else
        float3 sx=cross(f,ng)*(step/det);
        float3 sy=cross(ng,e)*(step/det);
        float ca=polish(shiftUV(uv,basis.x,sx,sy,edge,side));
        float cb=polish(shiftUV(uv,basis.y,sx,sy,edge,side));
        normal=heightNormal(normal,basis.x,basis.y,step,center,ca,cb,.000006f,.22f);
#endif
    }
    return center;
}
FN float3 objectAxes(float3 point){return make_float3(point.x,-point.z,point.y);}
FN float coating(float3 p,float3 &normal,float3 ng,u32 id,float step,float4 q,const Pigment &space,bool bump) {
    Basis basis=bumpAxes(ng);
    float4 inv=make_float4(-q.x,-q.y,-q.z,q.w);
    float3 local=objectAxes(rotate(space.inverse,p-space.center));
    float3 a=objectAxes(rotate(space.inverse,rotate(inv,basis.x)));
    float3 b=objectAxes(rotate(space.inverse,rotate(inv,basis.y)));
    if(!bump)return pores(local,id);
#ifdef RG_PORE_SLOPE
    float3 gradient;
    float c=poreSlope(local,id,gradient);
    normal=heightNormal(normal,basis.x,basis.y,1.f,0.f,dot(gradient,a),dot(gradient,b),
                        id==Plaster?.00026f:.000018f,.28f);
#else
    float c=pores(local,id);
    float ca=pores(local+a*step,id),cb=pores(local+b*step,id);
    normal=heightNormal(normal,basis.x,basis.y,step,c,ca,cb,id==Plaster?.00026f:.000018f,.28f);
#endif
    return c;
}
#endif
FN Surface shade(Ray ray,Hit hit,float time,float distance=0.f,bool bump=true){
    const Mesh m=params.meshes[hit.instance];
    uint4 tri=m.tri[hit.primitive];
    Vertex a=m.v[tri.x],b=m.v[tri.y],c=m.v[tri.z];
    float u=hit.u,v=hit.v,w=1.f-u-v;
    float2 uv=make_float2(w*a.uv.x+u*b.uv.x+v*c.uv.x,w*a.uv.y+u*b.uv.y+v*c.uv.y);
    float4 q=rotation(hit.instance,time);
    float3 e=b.p-a.p,f=c.p-a.p;
    float3 ng=unit(rotate(q,cross(e,f)));
    bool front=dot(ray.dir,ng)<0;
    float3 n=unit(rotate(q,a.n*w+b.n*u+c.n*v));
    if(!front){n=-n;ng=-ng;}
    if(dot(n,ng)<0.f || dot(n,ray.dir)>=0.f)n=ng;
    float du=b.uv.x-a.uv.x,dv=b.uv.y-a.uv.y,su=c.uv.x-a.uv.x,sv=c.uv.y-a.uv.y;
    float sign=copysignf(1.f,du*sv-dv*su);
    float3 t=rotate(q,e*sv-f*dv)*sign;
    t=t-n*dot(n,t);
    t=dot(t,t)>1e-22f?unit(t):tangent(n);
    float3 bit=cross(n,t)*(front?sign:-sign);
    u32 id=tri.w&255u;
    // Workshop coatings use the high 24 bits for sRGB, including bit 31.
    bool localPattern=id<32u && (tri.w&0x80000000u)!=0;
    u32 space=(tri.w&0x7fffffffu)>>8;
    float tone=localPattern?m.pigments[space].tone:float(space)*(1.f/65535.f);
#if defined(RG_DETAIL) || defined(RG_METAL)
    // Approximate a compact ray differential at the current hit. Account
    // for the length of the path through glass and after reflection.
    float step=fmaxf(1e-8f,(distance+hit.t)*.2f*params.lens[KEYS/2].halfHeight/params.height);
#endif
    float rough=.5f,coat=0.f;
    float3 color;
    if(id==Filament || id==Reflector){
        // Cold tungsten. The high bits address the light, not a tint.
        color=make_float3(.09759f,.05781f,.03071f);
        rough=.38f;
    } else if(id==Ice){
        color=(tri.w>>8)==0xffffffu?rgb(1.f):make_float3(.651f,.863f,.973f);
        rough=.036f;
    } else if(id==Acrylic){
        // A polished, barely green edge, distinct from absorbing blue glass.
        color=make_float3(.958f,.991f,.984f);
        rough=.016f;
    } else if(id>=32u){
        color=make_float3(linear(float(tri.w>>24)/255.f),linear(float((tri.w>>16)&255u)/255.f),
                          linear(float((tri.w>>8)&255u)/255.f));
        rough=id==Water?.026f:id>=Flame?.8f:float(id-(metal(id)?144u:32u))*.01f;
        if(id==Crumb||id==Fibre){
            float4 tile=tex2D<float4>(params.maps[6],uv.x,uv.y);
            color=color*make_float3(linear(tile.x),linear(tile.y),linear(tile.z));
            rough=id==Crumb?.91f:.92f;
        }
        coat=!metal(id) && rough<.45f?.13f:0.f;
        float3 p=(a.p*w+b.p*u+c.p*v)*1250.f;
        float grain=noise(p.x+p.z,p.y)-.5f;
        rough=fmaxf(.02f,rough+.066f*grain);
        n=unit(n+t*(grain*.009f));
    } else if(id<=End) {
        color=saturate3(wood(id,uv,rough,n,Basis{t,bit,n}));
        coat=.085f;
    } else {
        color=tint(id,rough);
        if(metal(id)){
#if defined(RG_DETAIL) || defined(RG_METAL)
            float fine=brushed(uv,n,ng,rotate(q,e),rotate(q,f),make_float2(du,dv),make_float2(su,sv),step,bump);
#else
            float fine=.7f*noise(39.f*uv.x,2250.f*uv.y)+.3f*noise(78.f*uv.x,4500.f*uv.y);
            n=unit(n+bit*((fine-.5f)*.006f));
#endif
            rough=(id==BrassRim?.031f:.055f)+.172f*fine;
        }else{
            if(tone<1.f)color=color*(id==Linen?make_float3(tone,.95f*tone,.85f*tone):make_float3(tone,tone,__powf(tone,1.6f)));
            if(id==Ivory||id==Red)coat=.16f;
            if(id==Ivory||id==Red||id==Plaster||id==Paint||id==Terracotta){
#ifdef RG_DETAIL
                Pigment spaceInfo={make_float4(0,0,0,1),rgb(0),1.f};
                if(localPattern)spaceInfo=m.pigments[space];
                float field=coating(a.p*w+b.p*u+c.p*v,n,ng,id,step,q,spaceInfo,bump);
                rough+=.24f*(field-.5f);
#else
                float3 p=(a.p*w+b.p*u+c.p*v)*(id==Plaster?478.f:1204.f);
                float px=noise(p.x+p.z,p.y),py=noise(p.y+p.z,p.x+117.f);
                rough+=.12f*(px+py-1.f);
                n=unit(n+(t*(px-.5f)+bit*(py-.5f))*(id==Plaster?.06f:.012f));
#endif
            }
        }
    }
    if(dot(n,ray.dir)>=-.00001f || dot(n,ng)<.1f)n=ng;
    t=unit(t-n*dot(n,t));
    return {ray.origin+ray.dir*hit.t,ng,Basis{t,cross(n,t),n},color,rough,coat,id,front};
}
