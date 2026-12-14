#pragma once
constexpr int KEYS=9;
struct Lens {
    float3 eye; float aperture;
    float3 forward; float focus;
    float3 right; float halfWidth;
    float3 up; float halfHeight;
};

// Shared between OptiX and the host optical controls. A null table selects
// the box reconstruction kernel. Table entries store the left tail of the
// inverse Blackman-Harris CDF at squared-probability knots (256 intervals).
FN float pixelSample(float u, const float* table) {
    if (!table) return u;
    float t=256.f*sqrtf(2.f*fminf(u,1.f-u));
    int index=int(t)<256?int(t):255;
    float a=mix(table[index],table[index+1],t-index);
    return .5f+(u<.5f?a:-a);
}
// Cycles 5.2.5 tabulates a flat shutter at 256 midpoint quantiles. Its
// integral uses 255 bins, normalized using a denominator of 256 during
// inversion. Linear interpolation therefore reduces to this affine map.
// Keep the full authored key span in the IAS. Only the *draws* change.
FN float shutterTime(float u) {
    return (u*255.f+.5f)*(255.f/65536.f);
}

FN float2 aperture(float2 u){
    // Nine equal-area sectors. The first blade faces the positive X axis
    // at zero rotation. Reuse the fractional part for a uniform triangle.
    float blade=u.x*9.f, i=floorf(blade), r=sqrtf(u.y);
    float sn,cs;
    __sincosf(i*2.f*PI/9.f,&sn,&cs);
    float x=r*.93969262f,y=(2.f*(blade-i)-1.f)*r*.34202014f;
    return make_float2(cs*x-sn*y,sn*x+cs*y);
}

struct Ray {float3 origin,dir;};
FN Ray lensRay(const Lens *lenses,u32 width,u32 height,const float *filter,
               u32 x,u32 y,Sampler &sam,float time,Basis &view){
    float f=time*(KEYS-1);
    int i=int(f)<KEYS-1?int(f):KEYS-2; f-=i;
    const Lens &a=lenses[i],&b=lenses[i+1];
    float3 eye=lerp3(a.eye,b.eye,f);
    float3 forward=unit(lerp3(a.forward,b.forward,f));
    float3 right=unit(lerp3(a.right,b.right,f));
    float3 up=unit(cross(right,forward));
    right=cross(forward,up);
    // The OptiX HDR guide is in right-handed camera space. Preserve
    // the sampled orientation even at a cut or during a fast pan.
    view={right,up,-forward};
    float2 jitter=sam.pair(),lens=aperture(sam.pair());
    jitter=make_float2(pixelSample(jitter.x,filter),pixelSample(jitter.y,filter));
    float u=(2.f*(x+jitter.x)/width-1.f)*a.halfWidth;
    float v=(1.f-2.f*(y+jitter.y)/height)*a.halfHeight;
    float3 offset=(right*lens.x+up*lens.y)*mix(a.aperture,b.aperture,f);
    return {eye+offset,unit((forward+right*u+up*v)*mix(a.focus,b.focus,f)-offset)};
}
