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
FN Hit trace(Ray r,float time,u32 visibility){
    u32 a=MISS,b=0,c=0,d=0,e=__float_as_uint(200.f);
    optixTrace(params.world,r.origin,r.dir,visibility==CAMERA?.00015f:0.f,200.f,time,
        visibility,OPTIX_RAY_FLAG_DISABLE_ANYHIT,0,1,0,a,b,c,d,e);
    return {a,b,__uint_as_float(c),__uint_as_float(d),__uint_as_float(e)};
}
FN bool unblocked(float3 origin,float3 direction,float limit,float time){
    u32 hit=0;
    optixTrace(params.world,origin,direction,0.f,limit,time,SHADOW,
        OPTIX_RAY_FLAG_DISABLE_ANYHIT|OPTIX_RAY_FLAG_TERMINATE_ON_FIRST_HIT|OPTIX_RAY_FLAG_DISABLE_CLOSESTHIT,
        0,1,0,hit);
    return hit==MISS;
}
FN float linear(float s){return s<=.04045f?s/12.92f:__powf((s+.055f)/1.055f,2.4f);}
FN float hashNoise(int x,int y){return uniform(hash32(u32(x)*0x41c64e6du+u32(y)*0x9e3779b9u));}
FN float noise(float u,float v){
    int i=__float2int_rd(u),j=__float2int_rd(v);
    u-=i;v-=j;u=u*u*(3.f-2.f*u);v=v*v*(3.f-2.f*v);
    return mix(mix(hashNoise(i,j),hashNoise(i+1,j),u),mix(hashNoise(i,j+1),hashNoise(i+1,j+1),u),v);
}
struct Surface {
    float3 pos,ng;
    Basis axis;
    float3 color;
    float rough,coat;
    u32 id;
    bool front;
};
FN float3 offsetPoint(const Surface &s,float3 direction) {
    // Scale with distance from the local origin, staying below the thin
    // ribbon and veneer dimensions of the workshop.
    float eps=1.6e-6f+1.5e-6f*max3(make_float3(fabsf(s.pos.x),fabsf(s.pos.y),fabsf(s.pos.z)));
    return s.pos+s.ng*copysignf(eps,dot(direction,s.ng));
}
FN bool metal(u32 id){return id>=Brass && id<=Steel;}
FN float3 tint(u32 id,float &rough){
    switch(id){
        case Brass:return make_float3(.87f,.505f,.158f);
        case BrassRim:return make_float3(.94f,.618f,.248f);
        case Bronze:return make_float3(.48f,.23f,.09f);
        case Steel:return make_float3(.63f,.66f,.68f);
        case Glass:rough=.016f;return make_float3(.94f,.986f,1);
        case Ivory:rough=.295f;return make_float3(.86f,.79f,.60f);
        case Red:rough=.35f;return make_float3(.54f,.034f,.018f);
        case Rubber:rough=.64f;return make_float3(.019f,.015f,.013f);
        case Pip:rough=.42f;return make_float3(.009f,.008f,.006f);
        case Cobalt:rough=.21f;return make_float3(.002f,.028f,.44f);
        case Aqua:rough=.18f;return make_float3(.019f,.54f,.88f);
        case Milk:rough=.19f;return make_float3(.64f,.86f,1);
        case Plaster:rough=.82f;return make_float3(.46f,.444f,.38f);
        case Paint:rough=.57f;return make_float3(.036f,.104f,.092f);
        case Linen:rough=.46f;return make_float3(.73f,.65f,.49f);
        case Leaf:rough=.48f;return make_float3(.051f,.15f,.043f);
        case Soil:rough=.86f;return make_float3(.046f,.029f,.012f);
        case Blue:rough=.59f;return make_float3(.021f,.067f,.088f);
        case Ochre:rough=.57f;return make_float3(.44f,.2f,.043f);
        case Wine:rough=.61f;return make_float3(.18f,.032f,.019f);
        case Terracotta:rough=.75f;return make_float3(.35f,.094f,.035f);
        default:rough=.5f;return make_float3(.77f,.88f,1);
    }
}
FN float3 wood(u32 id,float2 uv,float &rough,float3 &normal,const Basis &frame) {
    u32 set=id==Maple||id==End?0:id==Oak||id==Parquet?4:2;
    float4 c=tex2D<float4>(params.maps[set],uv.x,1.f-uv.y);
    float4 n=tex2D<float4>(params.maps[set+1],uv.x,1.f-uv.y);
    float3 raw=make_float3(linear(c.x),linear(c.y),linear(c.z));
    rough=.17f+.48f*n.w;
    float3 bump=unit(world(frame,make_float3(n.x*2.f-1.f,n.y*2.f-1.f,n.z*2.f-1.f)));
    normal=unit(lerp3(normal,bump,.87f));
    if(id==Maple)return pow3(raw,2.55f)*make_float3(1.43f,1.14f,.86f);
    if(id==End){
        float r=sqrtf(uv.x*uv.x+uv.y*uv.y);
        float rings=.855f+.145f*__sinf(760.f*r+4.f*noise(uv.x*90.f,uv.y*90.f));
        return pow3(raw,2.55f)*make_float3(.92f,.72f,.56f)*rings;
    }
    if(id==Walnut)return pow3(raw,1.53f)*make_float3(2.18f,1.15f,.608f);
    if(id==Ebony)return raw*make_float3(.14f,.104f,.082f);
    if(id==Parquet)return raw*make_float3(1.88f,1.62f,1.45f);
    return raw*make_float3(1.45f,1.14f,.91f);
}
FN Surface shade(Ray ray,Hit hit,float time){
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
    float tone=float(tri.w>>8)*(1.f/65535.f);
    float rough=.5f,coat=0.f;
    float3 color;
    if(id<=End) {
        color=wood(id,uv,rough,n,Basis{t,bit,n});
        coat=.085f;
    } else {
        color=tint(id,rough);
        if(metal(id)){
            float fine=.7f*noise(39.f*uv.x,2250.f*uv.y)+.3f*noise(78.f*uv.x,4500.f*uv.y);
            rough=(id==BrassRim?.031f:.055f)+.172f*fine;
            n=unit(n+bit*((fine-.5f)*.006f));
        }else{
            if(tone<1.f)color=color*(id==Linen?make_float3(tone,.95f*tone,.85f*tone):make_float3(tone,tone,__powf(tone,1.6f)));
            if(id==Ivory||id==Red)coat=.16f;
            if(id==Ivory||id==Red||id==Plaster||id==Paint||id==Terracotta){
                float3 p=(a.p*w+b.p*u+c.p*v)*(id==Plaster?478.f:1204.f);
                float px=noise(p.x+p.z,p.y),py=noise(p.y+p.z,p.x+117.f);
                rough+=.12f*(px+py-1.f);
                n=unit(n+(t*(px-.5f)+bit*(py-.5f))*(id==Plaster?.06f:.012f));
            }
        }
    }
    if(dot(n,ray.dir)>=-.00001f || dot(n,ng)<.1f)n=ng;
    t=unit(t-n*dot(n,t));
    return {ray.origin+ray.dir*hit.t,ng,Basis{t,cross(n,t),n},color,rough,coat,id,front};
}
