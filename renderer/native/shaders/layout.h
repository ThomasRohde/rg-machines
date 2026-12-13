#pragma once
#include <optix.h>
#include <cuda_runtime.h>

#define FN static __forceinline__ __device__
using u32=unsigned int;
using u64=unsigned long long;
#include "transport.h"
constexpr unsigned CAMERA=1, BOUNCE=2, SHADOW=4, MISS=0xffffffffu;
constexpr int KEYS=9;
enum Diagnostic : unsigned { Beauty, MaterialID, Normal, Depth, Albedo, Variance, Visibility, Early, Late };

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
    float rough,coat;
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
    const float4 *balls;
    u32 ballCount,pad;
    const float* pixelFilter;
    cudaTextureObject_t energy;
};
static_assert(sizeof(Params)==944 && sizeof(Record)==48 && sizeof(Mesh)==24 && sizeof(Vertex)==32 && sizeof(Pose)==32);
extern "C" {__constant__ Params params;}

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
