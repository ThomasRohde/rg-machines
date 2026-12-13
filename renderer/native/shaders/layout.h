#pragma once
#include <optix.h>
#include <cuda_runtime.h>

#define FN static __forceinline__ __device__
using u32=unsigned int;
using u64=unsigned long long;
constexpr float PI=3.14159265358979323846f;
constexpr float INV_PI=1.f/PI;
constexpr unsigned CAMERA=1, BOUNCE=2, SHADOW=4, MISS=0xffffffffu;
constexpr int KEYS=9;
enum Finish : unsigned {
    Maple, Walnut, Oak, Parquet, Ebony, End, Brass, BrassRim, Bronze, Steel,
    Glass, Ivory, Red, Rubber, Pip, Cobalt, Aqua, Milk, Plaster, Paint, Linen,
    Leaf, Soil, Blue, Ochre, Wine, Terracotta, Sky,
};
enum Diagnostic : unsigned { Beauty, MaterialID, Normal, Depth, Albedo, Variance };

struct Vertex {float3 p,n;float2 uv;};
struct Mesh {const Vertex* v; const uint4* tri;u32 dynamic,pad;};
struct Pose {float4 q;float3 p;float pad;};
struct Lens {
    float3 eye; float aperture;
    float3 forward; float focus;
    float3 right; float halfWidth;
    float3 up; float halfHeight;
};
struct Record {
    float3 pos;
    u32 key;
    float3 normal,irradiance;
};
struct Grid {Lens lens; Record* records;float weight;u32 pad;};
struct History {
    Grid grids[2];
    const float4 *bounds;
    u32 count,build,width,height;
};
struct Params {
    OptixTraversableHandle world;
    const Mesh* meshes;
    const Pose* poses;
    float3 *color,*albedo,*normal;
    unsigned short* counts;
    cudaTextureObject_t maps[6];
    u32 width,height,firstY,samples;
    u32 seed,production,room,diagnostic;
    u32 adaptive,shutter;
    float threshold;
    u32 reserved;
    Lens lens[KEYS];
    History history;
};
static_assert(sizeof(Params)==912 && sizeof(Record)==40 && sizeof(Mesh)==24 && sizeof(Vertex)==32 && sizeof(Pose)==32);
extern "C" {__constant__ Params params;}

FN float3 rgb(float x){return make_float3(x,x,x);}
FN float3 operator+(float3 a,float3 b){return make_float3(a.x+b.x,a.y+b.y,a.z+b.z);}
FN float3 operator-(float3 a,float3 b){return make_float3(a.x-b.x,a.y-b.y,a.z-b.z);}
FN float3 operator-(float3 a){return make_float3(-a.x,-a.y,-a.z);}
FN float3 operator*(float3 a,float3 b){return make_float3(a.x*b.x,a.y*b.y,a.z*b.z);}
FN float3 operator*(float3 a,float b){return make_float3(a.x*b,a.y*b,a.z*b);}
FN float3 operator*(float a,float3 b){return b*a;}
FN float3 operator/(float3 a,float b){return a*(1.f/b);}
FN float dot(float3 a,float3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}
FN float3 cross(float3 a,float3 b){return make_float3(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
FN float3 unit(float3 v){return v*rsqrtf(fmaxf(1e-30f,dot(v,v)));}
FN float max3(float3 v){return fmaxf(v.x,fmaxf(v.y,v.z));}
FN float lum(float3 c){return dot(c,make_float3(.2126f,.7152f,.0722f));}
FN float3 lerp3(float3 a,float3 b,float t){return a+(b-a)*t;}
FN float mix(float a,float b,float t){return a+(b-a)*t;}
FN float saturate(float t){return fminf(1.f,fmaxf(0.f,t));}
FN float3 saturate3(float3 t){return make_float3(saturate(t.x),saturate(t.y),saturate(t.z));}
FN float3 pow3(float3 v,float p){return make_float3(__powf(v.x,p),__powf(v.y,p),__powf(v.z,p));}
FN float sq(float x){return x*x;}
FN float pow5(float t){return t*sq(sq(t));}
FN float3 reflect3(float3 v,float3 n){return v-n*(2.f*dot(n,v));}
FN float3 tangent(float3 n){
    return unit(fabsf(n.z)>.9f ? make_float3(n.z,0,-n.x) : make_float3(n.y,-n.x,0));
}
struct Basis {
    float3 x,y,n;
};
FN Basis basis(float3 n){float3 x=tangent(n);return {x,cross(n,x),n};}
FN float3 local(const Basis &b,float3 v){return make_float3(dot(v,b.x),dot(v,b.y),dot(v,b.n));}
FN float3 world(const Basis &b,float3 v){return b.x*v.x+b.y*v.y+b.n*v.z;}
FN float3 rotate(float4 q,float3 v){
    float3 a=make_float3(q.x,q.y,q.z);
    return v+2.f*cross(a,cross(a,v)+q.w*v);
}
FN float4 rotation(u32 instance,float t){
    const Pose* p=params.poses+instance*KEYS;
    if(!params.shutter) return p[4].q;
    float u=t*(KEYS-1);
    int i=min(KEYS-2,int(u));u-=i;
    float4 a=p[i].q,b=p[i+1].q;
    float4 q=make_float4(mix(a.x,b.x,u),mix(a.y,b.y,u),mix(a.z,b.z,u),mix(a.w,b.w,u));
    float inv=rsqrtf(q.x*q.x+q.y*q.y+q.z*q.z+q.w*q.w);
    return make_float4(q.x*inv,q.y*inv,q.z*inv,q.w*inv);
}
