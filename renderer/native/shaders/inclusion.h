#pragma once
#include "bsdf.h"

// The cobalt and aqua bands form one thin, closed solid inside a larger
// refractive body. No straight next-event connection to an exterior lamp
// exists here. MIS resumes at the next non-delta interface outside the ball.
// Use the inlay's relative 1.08 IOR on both faces and the GGX VNDF. Pick
// reflection, refraction or a pigmented substrate by their energy fractions.
// For the first two, the directional Jacobian, Fresnel term and visible
// normal density cancel. Correlated Smith G2/G1 and radiance eta^2 remain.
FN Scatter inclusion(const Surface &s, float3 wo, float select, float2 slope, float2 matteUv) {
    constexpr float ior=1.08f;
    float eta=s.front?1.f/ior:ior;
    float3 v=local(s.axis,wo);
    float ci=fmaxf(v.z,1e-7f);
    Material film={};
    film.ax=film.ay=fmaxf(.001f,sq(s.rough));
    float3 h=visibleNormal(film,v,slope);
    float c=saturate(dot(h,v));
    float transmitted=1.f-eta*eta*(1.f-c*c);
    float d=sqrtf(fmaxf(transmitted,0.f));
    float fresnel=transmitted<=0.f?1.f:
        .5f*(sq((eta*c-d)/(eta*c+d))+sq((c-eta*d)/(c+eta*d)));
    if(select>=fresnel+(1.f-fresnel)*.21f) {
        float3 l=world(s.axis,hemisphere(matteUv));
        return {l,dot(l,s.ng)>0.f?s.color:rgb(0),0.f,true,false};
    }
    bool crossBoundary=select>=fresnel;
    float3 l=crossBoundary?unit(-v*eta+h*(eta*c-d)):reflect3(-v,h);
    float3 dir=world(s.axis,l);
    float side=crossBoundary?-1.f:1.f;
    if(side*l.z<=0.f || side*dot(s.ng,dir)<=0.f)
        return {dir,rgb(0),0.f,false,crossBoundary};
    float gv=ggxLength(film,v),gl=ggxLength(film,l);
    float go=fabsf(l.z)*(gv+ci)/fmaxf(1e-12f,fabsf(l.z)*gv+ci*gl);
    float3 weight=crossBoundary?interfaceTint(s.color)*(eta*eta):rgb(1);
    return {dir,weight*go,0.f,false,crossBoundary};
}
