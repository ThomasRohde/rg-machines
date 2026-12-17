#pragma once
#include <optix.h>
#include <cuda_runtime.h>

#define FN static __forceinline__ __device__
using u32=unsigned int;
using u64=unsigned long long;
#include "transport.h"
#include "net.h"
#include "lens.h"
constexpr unsigned CAMERA=1, BOUNCE=2, SHADOW=4, MISS=0xffffffffu;
// Bits 0-12 are the path count (up to 4096), bit 15 marks an atlas hit.
constexpr unsigned SOLAR_PIXEL=0x4000u;
enum Diagnostic : unsigned { Beauty, MaterialID, Normal, Depth, Albedo, Variance, Visibility, Early, Late };

struct Vertex {float3 p,n;float2 uv;};
struct Pigment {float4 inverse;float3 center;float tone;};
struct Mesh {const Vertex* v; const uint4* tri;const Pigment *pigments;u32 dynamic,pad;};
struct Pose {float4 q;float3 p;float pad;};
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
struct Pass {
    const u32* active;
    u32 *next,*size;
    float2 *moments;
    u32 start,end;
};
struct Lamp {
    float3 pos; float reach;
    float3 power; float angle;
    float3 axis; float soft;
};
static_assert(sizeof(Lamp)==48);
struct Params {
    OptixTraversableHandle world;
    const Mesh* meshes;
    const Pose* poses;
    float3 *color,*albedo,*normal;
    unsigned short* counts;
    cudaTextureObject_t maps[7];
    u32 width,height,firstY,samples;
    u32 seed,production,room,diagnostic;
    // 0 = fixed paths, 1 = variance and optional material budgets,
    // 2 = variance only with the same ceiling on every material.
    u32 adaptive,shutter;
    float threshold;
    u32 tileShift;
    Lens lens[KEYS];
    History history;
    const float4 *balls;
    u32 ballCount,joint;
    const float* pixelFilter;
    cudaTextureObject_t energy;
    Pass pass;
    u32 solar,lampCount;
    const Lamp *lamps;
    u32 wet,padding;
#ifdef RG_FLOW
    const struct Window* window;
#elif defined(RG_SPATIAL)
    float3 *guideTint,*guideAxis;
#endif
};
#ifdef RG_FLOW
static_assert(sizeof(Params)==1024);
#elif defined(RG_SPATIAL)
static_assert(sizeof(Params)==1032);
#else
static_assert(sizeof(Params)==1016);
#endif
static_assert(sizeof(Pass)==40 && sizeof(Record)==48 && sizeof(Mesh)==32 && sizeof(Pigment)==32 && sizeof(Vertex)==32 && sizeof(Pose)==32);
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
