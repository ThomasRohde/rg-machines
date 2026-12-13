#pragma once
#include "transport.h"

// Local shading coordinates. Evaluate f * cos(theta_i) and the mixture
// density together so BSDF sampling and direct lighting agree.
struct Eval {float3 value;float pdf;};
struct Material {
    float ax,ay,gloss;
    float3 f0,diffuse;
};
FN Material material(const Surface &s){
    bool conductor=metal(s.id);
    float aspect=conductor?.81117f:1.f; // sqrt(1 - .9 * .38)
    float alpha=fmaxf(.001f,sq(s.rough));
    float spec=.04f+.038f*s.coat;
    float3 f0=conductor?s.color:rgb(spec);
    float3 diffuse=conductor?rgb(0):s.color*(1.f-.04f*s.coat);
    float gloss=conductor?1.f:fminf(.65f,fmaxf(.09f,spec/(spec+lum(diffuse))));
    return {alpha/aspect,alpha*aspect,gloss,f0,diffuse};
}
FN float ggxLength(Material m,float3 v){
    return sqrtf(sq(m.ax*v.x)+sq(m.ay*v.y)+sq(v.z));
}
// Symmetric interface loss on the way in and out. Under a cosine-weighted
// hemisphere, E[(1 - cos(theta))^5] is 1/21. The 21/20 factor keeps the
// integrated diffuse reflectance at the intended value under uniform light.
FN float diffuseEntry(float cosine) {
    return 1.05f*(1.f-pow5(1.f-saturate(cosine)));
}
FN float3 baseResponse(Material m,float3 v) {
    return m.diffuse*(.96f*(1.f-pow5(1.f-saturate(v.z))));
}
FN Eval evaluate(Material m,float3 v,float3 l){
    if(l.z<=0.f || v.z<=0.f) return {rgb(0),0.f};
    float3 h=unit(l+v);
    float d=INV_PI/(m.ax*m.ay*sq(sq(h.x/m.ax)+sq(h.y/m.ay)+sq(h.z)));
    float gv=ggxLength(m,v);
    float visibility=.5f*l.z/fmaxf(1e-10f,l.z*gv+v.z*ggxLength(m,l));
    float3 spec=lerp3(m.f0,rgb(1.f),pow5(1.f-saturate(.5f*dot(v+l,h))));
    float3 value=spec*(d*visibility);
    // Dielectric Fresnel attenuation of the diffuse base.
    float diff=l.z*INV_PI;
    value=value+baseResponse(m,v)*(diff*diffuseEntry(l.z));
    float pdf=mix(diff,.5f*d/(gv+v.z),m.gloss);
    return {value,pdf};
}

// Visible normal sampling in stretched projected-area space.
FN float3 visibleNormal(Material m,float3 v,float2 u){
    float3 vh=unit(make_float3(m.ax*v.x,m.ay*v.y,v.z));
    float3 t=vh.z<.99999f?unit(make_float3(-vh.y,vh.x,0.f)):make_float3(1,0,0);
    float3 b=cross(vh,t);
    float2 d=disk(u);
    d.y=mix(sqrtf(fmaxf(0.f,1.f-sq(d.x))),d.y,.5f*(1.f+vh.z));
    float3 h=t*d.x+b*d.y+vh*sqrtf(fmaxf(0.f,1.f-sq(d.x)-sq(d.y)));
    return unit(make_float3(m.ax*h.x,m.ay*h.y,fmaxf(h.z,0.f)));
}
struct Scatter {
    float3 dir,weight;
    float pdf;
    bool diffuse,transmit;
};
FN Scatter bounce(const Surface &s,Material m,float3 wo,float choose,float2 u) {
    float3 v=local(s.axis,wo);
    float ribbon=(s.id==Aqua||s.id==Cobalt)?.21f:0.f;
    if(choose<ribbon) return {-wo,s.color,0.f,false,true};
    bool glossy=choose<ribbon+(1.f-ribbon)*m.gloss;
    float3 l=glossy?reflect3(-v,visibleNormal(m,v,u)):hemisphere(u);
    float3 dir=world(s.axis,l);
    if(l.z<=0.f || dot(dir,s.ng)<=0.f)return {dir,rgb(0),0.f,false,false};
    Eval e=evaluate(m,v,l);
    return {dir,e.value/fmaxf(e.pdf,1e-15f),e.pdf*(1.f-ribbon),!glossy,false};
}

// When indirect diffuse is supplied by the grid, sample only the glossy
// continuation, including its original probability in the MIS density.
FN Scatter glossyOnly(const Surface &s, Material m,float3 wo,float choose,float2 u){
    if(choose>=m.gloss)return {s.ng,rgb(0),0.f,false,false};
    float prob=m.gloss;
    m.diffuse=rgb(0); m.gloss=1.f;
    Scatter result=bounce(s,m,wo,0.f,u);
    result.weight=result.weight/prob;
    result.pdf*=prob;
    return result;
}

// Ideal dielectric limit of the .016 roughness glass. The two interfaces
// use reciprocal eta. Beer-Lambert attenuation is applied per interior segment.
FN Scatter glass(const Surface &s,float3 wo,float u){
    float eta=s.front?1.f/1.49f:1.49f;
    float3 n=s.axis.n;
    float ci=saturate(dot(n,wo));
    float ct2=1.f-eta*eta*(1.f-ci*ci);
    float ct=sqrtf(fmaxf(0.f,ct2));
    float F=ct2<=0.f?1.f:.5f*(sq((eta*ci-ct)/(eta*ci+ct))+sq((ci-eta*ct)/(ci+eta*ct)));
    if(u<F) {
        float3 r=reflect3(-wo,n);
        if(dot(r,s.ng)<0)r=reflect3(-wo,s.ng);
        return {r,rgb(1.f),0.f,false,false};
    }
    float3 l=unit(-wo*eta+n*(eta*ci-ct));
    if(dot(l,s.ng)>0.f)l=unit(l-2.f*dot(l,s.ng)*s.ng);
    return {l,s.color*(eta*eta),0.f,false,true};
}
FN float3 absorption(float length){
    return make_float3(__expf(-.991f*48.f*length),__expf(-.595f*48.f*length),__expf(-.01f*48.f*length));
}
