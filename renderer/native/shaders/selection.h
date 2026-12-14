#pragma once
// Both proposals have already been weighted against the BSDF. We only
// choose which visibility term to evaluate. The expectation over this
// extra draw is the original sum for every fixed pair of directions.
struct ShadowChoice {
    bool first;
    float probability;
};
FN ShadowChoice shadowChoice(float3 a,float3 b,float u){
    float x=lum(a),y=lum(b);
    if(!(x>0.f))return {false,1.f};
    if(!(y>0.f))return {true,1.f};
    // Keep both nonzero directions reachable even when their brightness
    // ratio is larger than the precision of the sampler's float mantissa.
    float p=fminf(.9999f,fmaxf(.0001f,x/(x+y)));
    bool first=u<p;
    return {first,first?p:(1.f-p)};
}
