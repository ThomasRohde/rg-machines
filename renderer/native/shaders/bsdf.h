#pragma once
#include "transport.h"

#include "energy.h"

// Local shading coordinates. Evaluate f * cos(theta_i) and the mixture
// density together so BSDF sampling and direct lighting agree.
struct Eval {float3 value;float pdf;};
struct Material {
    float ax,ay,gloss;
    float3 f0,diffuse;
    float rough,coat;
#ifdef RG_BALANCE
    float3 gain;
#endif
#ifdef RG_WIDEN
    float minimum;
#endif
};
FN float clearAlpha(Material m){
#ifdef RG_WIDEN
    return fmaxf(m.minimum,coatingAlpha(m.coat));
#else
    return coatingAlpha(m.coat);
#endif
}
// In the pigment trial, a reflected diffuse photon can encounter the
// coloured base again. Sum the geometric series per channel. A perfectly
// white substrate still returns exactly t / average at either extreme.
FN float3 pigmentReturn(float3 c,float t,float average){
    float loss=1.f-average;
    return make_float3(c.x*t/(1.f-loss*c.x),c.y*t/(1.f-loss*c.y),c.z*t/(1.f-loss*c.z));
}

FN float3 substrate(float3 c,float t,float average){
#if defined(RG_BALANCE)
    return c*t;
#elif defined(RG_MIXED)
    return lerp3(pigmentReturn(c,t,average),c*(t/average),.5f);
#elif defined(RG_PIGMENT)
    return pigmentReturn(c,t,average);
#elif defined(RG_VIEW)
    // Empirical view-weighted comparison against a layered diffuse shader.
    // The corresponding incoming transmission is disabled in energy.h.
    return c*t;
#else
    return c*(t/average);
#endif
}
FN Material material(const Surface &s,float3 v){
    float alpha=fmaxf(.001f,sq(s.rough));
    if(metal(s.id)){
        constexpr float aspect=.81117f; // sqrt(1 - .9 * .38)
        Material m={alpha/aspect,alpha*aspect,1.f,s.color,rgb(0),-1.f,0.f};
#ifdef RG_BALANCE
        m.gain=metalGain(s.color,losses(s.rough,v.z,true));
#endif
        return m;
    }
    // Kelemen-style reciprocal coupling. The specular lobe's directional
    // albedo determines how much flux can reach the diffuse substrate.
    // Normalize by the cosine-weighted mean transmission so a white
    // base returns unit radiance inside a white furnace.
    Loss e=losses(s.rough,v.z);
#ifdef RG_BALANCE
    Loss escape=losses(s.rough,v.z,true);
    Coating weights=balancedLayers(e,escape,s.coat);
    float t=weights.pass;
#else
    float t=transmission(e,s.coat);
#endif
    float average=(1.f-e.average)*coatingPass(s.coat);
    float glossy=1.f-t;
    float choose=glossy/fmaxf(glossy+t*lum(s.color),1e-8f);
    Material m={alpha,alpha,fminf(.94f,fmaxf(.06f,choose)),rgb(.04f),
                substrate(s.color,t,average),s.rough,s.coat};
#ifdef RG_BALANCE
    m.gain=make_float3(weights.under,weights.top,0.f);
#endif
    return m;
}
FN float ggxLength(Material m,float3 v){
    return sqrtf(sq(m.ax*v.x)+sq(m.ay*v.y)+sq(v.z));
}
FN float layerProbability(Material m) {
    return m.coat/(coatingPass(m.coat)+m.coat);
}
FN float3 matte(Material m,float cosine) {
    return m.diffuse*(cosine*INV_PI*diffuseEntry(m.rough,m.coat,cosine));
}
// Value and density for one visible-normal GGX lobe before Fresnel.
FN float2 lobe(Material m,float3 v,float3 l,float3 h){
    float d=INV_PI/(m.ax*m.ay*sq(sq(h.x/m.ax)+sq(h.y/m.ay)+sq(h.z)));
    float gv=ggxLength(m,v);
    float visibility=.5f*l.z/fmaxf(1e-10f,l.z*gv+v.z*ggxLength(m,l));
    return make_float2(d*visibility,.5f*d/(gv+v.z));
}
FN Eval evaluate(Material m,float3 v,float3 l){
    if(l.z<=0.f || v.z<=0.f) return {rgb(0),0.f};
    float3 h=unit(l+v);
    float ci=saturate(.5f*dot(v+l,h));
    float2 body=lobe(m,v,l,h);
    if(m.rough<0.f){
        float3 spec=lerp3(m.f0,rgb(1.f),pow5(1.f-ci));
#ifdef RG_BALANCE
        spec=spec*m.gain;
#endif
        return {spec*body.x,body.y};
    }
#ifdef RG_BALANCE
    body.x*=m.gain.x;
#endif
    if(m.coat>0.f){
        Material top=m;
        top.ax=top.ay=clearAlpha(m);
        float2 clear=lobe(top,v,l,h);
#ifdef RG_BALANCE
        body.x+=m.gain.y*clear.x;
#else
        body.x=coatingPass(m.coat)*body.x+m.coat*clear.x;
#endif
        body.y=mix(body.y,clear.y,layerProbability(m));
    }
    float3 value=rgb(fresnel15(ci)*body.x)+matte(m,l.z);
    return {value,mix(l.z*INV_PI,body.y,m.gloss)};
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
// The palette specifies the tint of a complete transmissive solid. Both
// the marble and its closed inlay have an entering and a leaving face.
FN float3 interfaceTint(float3 c) {
    return make_float3(sqrtf(c.x),sqrtf(c.y),sqrtf(c.z));
}
FN Scatter bounce(const Surface &s,Material m,float3 wo,float choose,float2 u) {
    float3 v=local(s.axis,wo);
    float ribbon=(s.id==Aqua||s.id==Cobalt)?.21f:0.f;
    if(choose<ribbon) return {-wo,interfaceTint(s.color),0.f,false,true};
    bool glossy=choose<ribbon+(1.f-ribbon)*m.gloss;
    Material draw=m;
    if(m.coat>0.f && choose<ribbon+(1.f-ribbon)*m.gloss*layerProbability(m))
        draw.ax=draw.ay=clearAlpha(m);
    float3 l=glossy?reflect3(-v,visibleNormal(draw,v,u)):hemisphere(u);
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
    Scatter result=bounce(s,m,wo,choose/prob,u);
    result.weight=result.weight/prob;
    result.pdf*=prob;
    return result;
}

// Ideal dielectric limit of the .016 roughness glass. The two interfaces
// use reciprocal eta. Beer-Lambert attenuation is applied per interior segment.
FN Scatter glassBranch(const Surface &s,float3 wo,float u,float &reflectance){
    float ior=s.id==Water?1.333f:s.id==Ice?1.31f:1.49f;
    float eta=s.front?1.f/ior:ior;
    float3 n=s.axis.n;
    float ci=saturate(dot(n,wo));
    float ct2=1.f-eta*eta*(1.f-ci*ci);
    float ct=sqrtf(fmaxf(0.f,ct2));
    float F=ct2<=0.f?1.f:.5f*(sq((eta*ci-ct)/(eta*ci+ct))+sq((ci-eta*ct)/(ci+eta*ct)));
    reflectance=F;
    if(u<F) {
        float3 r=reflect3(-wo,n);
        if(dot(r,s.ng)<0)r=reflect3(-wo,s.ng);
        return {r,rgb(1.f),0.f,false,false};
    }
    float3 l=unit(-wo*eta+n*(eta*ci-ct));
    if(dot(l,s.ng)>0.f)l=unit(l-2.f*dot(l,s.ng)*s.ng);
    // Our direct-light rays pass straight through water. At a submerged
    // receiver they omit the returning index factor. Use the same
    // convention here so the two factors still cancel. Fresnel, colour
    // and Snell's law above apply at every water interface as usual.
    return {l,interfaceTint(s.color)*(s.id==Water?1.f:eta*eta),0.f,false,true};
}
FN Scatter glass(const Surface &s,float3 wo,float u){
    float unused;
    return glassBranch(s,wo,u,unused);
}

// A threshold of four for indirect lighting is a mean-channel bound.
// All three channels are rescaled together to preserve the hue.
FN float3 indirectLimit(float3 c){
    float total=fabsf(c.x)+fabsf(c.y)+fabsf(c.z);
    return total>12.f?c*(12.f/total):c;
}
FN float3 absorption(float length){
    return make_float3(__expf(-.991f*48.f*length),__expf(-.595f*48.f*length),__expf(-.01f*48.f*length));
}
