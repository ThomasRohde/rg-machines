#pragma once
#include "bsdf.h"

// An optional angular floor for paths that have already scattered over
// a wide solid angle. The minimum path PDF is measured per steradian.
// Isolate this deliberate bias from the actual micro-roughness of glass.
FN float minimumLobe(float density){
    return .5f*sqrtf(fmaxf(0.f,1.f-density));
}
FN float broaden(float prior,const Scatter& next,float cosine){
    // A delta glass bounce has no finite sampling density. The inlay
    // has no direct-light estimator and reports zero MIS density, but
    // its exposed diffuse branch sends about 79% into a cosine lobe.
    float p=next.pdf;
    if(next.diffuse && p==0.f)p=.79f*INV_PI*saturate(cosine);
    return p>0.f?fmaxf(prior,minimumLobe(p)):prior;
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
