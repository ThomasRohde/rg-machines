#pragma once
#include "bsdf.h"

// An optional angular floor for paths that have already scattered over
// a wide solid angle. The minimum path PDF is measured per steradian.
// Isolate this deliberate bias from the actual micro-roughness of glass.
FN float minimumLobe(float density){
#ifdef RG_SLIGHT
    return .125f*sqrtf(fmaxf(0.f,1.f-density));
#elif defined(RG_MILD)
    return .25f*sqrtf(fmaxf(0.f,1.f-density));
#else
    return .5f*sqrtf(fmaxf(0.f,1.f-density));
#endif
}
FN float broaden(float prior,const Scatter& next,float cosine){
    // A delta glass bounce has no finite sampling density. The inlay
    // has no direct-light estimator and reports zero MIS density, but
    // its exposed diffuse branch sends about 79% into a cosine lobe.
    float p=next.pdf;
    if(next.diffuse && p==0.f)p=.79f*INV_PI*saturate(cosine);
    return p>0.f?fmaxf(prior,minimumLobe(p)):prior;
}

// Vary the post-scatter floor for transmission independently of opaque
// surfaces. Preserve the actual shell roughness on a camera ray.
FN float glassLobe(float value){
#ifdef RG_COAT_ONLY
    return 0.f;
#elif defined(RG_THIN_FILTER)
    return .5f*value;
#elif defined(RG_MID_FILTER)
    return .75f*value;
#else
    return value;
#endif
}

struct GlassEvent {
    Scatter path;
    float3 mirror;
    float directWeight;
};
FN float correlatedVisibility(Material m,float3 v,float3 l) {
    float z=fabsf(l.z),gv=ggxLength(m,v);
    return fminf(1.f,z*(gv+v.z)/fmaxf(z*gv+v.z*ggxLength(m,l),1e-12f));
}

// Sample the visible GGX normal once. The reflected emitter term uses
// the same facet as the path. Conditional branch sampling cancels F or
// 1-F, and VNDF sampling cancels D, the direction Jacobian and Smith G1.
// The transmitted radiance keeps the squared relative index of refraction.
FN GlassEvent roughGlass(const Surface& s,float3 wo,float choice,float2 slope,float floorAlpha){
    Material m={};
    m.ax=m.ay=fmaxf(sq(s.rough),floorAlpha);
    const float eta=s.front?1.f/1.49f:1.49f;
    float3 v=local(s.axis,wo);
    float3 facet=visibleNormal(m,v,slope);
    float ci=saturate(dot(facet,v));
    float ct2=1.f-eta*eta*(1.f-ci*ci);
    float ct=sqrtf(fmaxf(0.f,ct2));
    float F=ct2<=0.f?1.f:.5f*(sq((eta*ci-ct)/(eta*ci+ct))+sq((ci-eta*ct)/(ci+eta*ct)));
    float3 l=reflect3(-v,facet);
    float3 reflected=unit(world(s.axis,l));
    bool valid=l.z>0.f && dot(reflected,s.ng)>0.f;
    float g=valid?correlatedVisibility(m,v,l):0.f;
    GlassEvent out={{reflected,rgb(g),0.f,false,false},reflected,g*F};
    if(choice>=F && ct2>0.f) {
        float3 transmitted=unit(-v*eta+facet*(eta*ci-ct));
        float3 dir=unit(world(s.axis,transmitted));
        bool inside=transmitted.z<0.f && dot(dir,s.ng)<0.f;
        float value=inside?eta*eta*correlatedVisibility(m,v,transmitted):0.f;
        out.path={dir,interfaceTint(s.color)*value,0.f,false,true};
    }
    return out;
}

// Solid-angle density of a visible microfacet followed by a Fresnel
// branch. v points to the preceding vertex and l to the next. Both are
// unit vectors in the shading frame, whose normal faces the viewer.
// eta is incident IOR / transmitted IOR, also for the Jacobian below.
FN Eval glassDensity(const Surface& s,Material m,float3 v,float3 l) {
    Eval zero={rgb(0),0.f};
    if(v.z<=0.f || l.z==0.f)return zero;
    float eta=s.front?1.f/1.49f:1.49f;
    bool transmitted=l.z<0.f;
    float3 h=unit((transmitted?v*eta:v)+l);
    if(h.z<0.f)h=-h;
    float ci=dot(v,h),cl=dot(l,h);
    if(ci<=0.f || (transmitted?cl>=0.f:cl<=0.f))return zero;
    float ct2=1.f-eta*eta*(1.f-sq(saturate(ci)));
    if(transmitted && ct2<=0.f)return zero;
    float ct=sqrtf(fmaxf(0.f,ct2));
    float F=ct2<=0.f?1.f:.5f*(sq((eta*ci-ct)/(eta*ci+ct))+sq((ci-eta*ct)/(ci+eta*ct)));
    float a2=sq(m.ax);
    float D=INV_PI*a2/sq(sq(h.x)+sq(h.y)+a2*sq(h.z));
    float density=2.f*D/(ggxLength(m,v)+v.z);
    // Reflection converts projected facet area by 1/(4 ci).
    // For transmission use |cl|/|eta*v+l|^2 instead.
    float pdf=transmitted?
        density*ci*(1.f-F)*(-cl)/sq(eta*ci+cl):density*(.25f*F);
    float3 gain=transmitted?interfaceTint(s.color)*sq(eta):rgb(1);
    return {gain*(pdf*correlatedVisibility(m,v,l)),pdf};
}
