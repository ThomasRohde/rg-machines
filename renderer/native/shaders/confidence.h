#pragma once
// Shared by the GPU reprojector and its host rejection tests. All light
// stays in scene-linear RGB. A bounded curve is used for confidence only.
struct FilmPixel {
    float3 light;
    u32 key;
    float depth;
};
struct Range3 {float3 low,high;};
FN float3 low3(float3 x,float3 y){
    return make_float3(fminf(x.x,y.x),fminf(x.y,y.y),fminf(x.z,y.z));
}
FN float3 high3(float3 x,float3 y){
    return make_float3(fmaxf(x.x,y.x),fmaxf(x.y,y.y),fmaxf(x.z,y.z));
}
FN float maxChange(float3 a,float3 b){
    return fmaxf(fabsf(a.x-b.x),fmaxf(fabsf(a.y-b.y),fabsf(a.z-b.z)));
}
FN float3 mapConfidence(float3 c){
    // Like a bounded film response, roll off large linear noise swings.
    return make_float3(c.x/(.26f+c.x),c.y/(.26f+c.y),c.z/(.26f+c.z));
}
FN float historyWeight(float3 center,float3 other){
    if(fmaxf(max3(center),max3(other))>3.f)return 0.f;
    float error=maxChange(mapConfidence(center),mapConfidence(other));
    return .65f*sq(fmaxf(0.f,1.f-sq(error/.051f)));
}
FN float3 bounded(float3 other,Range3 limits,float3 center){
    float3 margin=(center+rgb(.04f))*.012f;
    return low3(limits.high+margin,high3(limits.low-margin,other));
}
FN bool reusable(u32 key){
    u32 id=key&255u;
    return (key>>8)>0u && !metal(id) && id!=Glass && id!=Cobalt && id!=Aqua && id!=Sky;
}
FN bool consistent(FilmPixel tap,u32 key,float depth,float footprint){
    return tap.key==key && fabsf(tap.depth-depth)<=2.5f*footprint;
}
FN bool nearRest(float shiftSquared,float footprint){
    // Limit only the object's displacement. Full camera motion is accounted
    // for by the authored two-view projection, including fast pans.
    return shiftSquared<=sq(1.5f*footprint);
}
