#pragma once
#include "surface.h"
#include "bsdf.h"

#ifdef RG_CONNECTION
#include "microglass.h"
#endif
#include "panel_strategy.h"
#ifdef RG_SELECTION
#include "selection.h"
FN float3 visibility(const Surface &s,float time,float3 dir,float limit,float3 value) {
    if(max3(value)<=1e-7f)return rgb(0);
    return unblocked(offsetPoint(s,dir),dir,limit,time)?value:rgb(0);
}
#endif
// Blender 5.2's connected World Background node emits neutral 0.05.
// The blue World.color property is independent of that node. Confirmed
// against the unobstructed pixels of the moving marble control.
FN float3 sky(){return rgb(.05f);}
FN float3 sun(){return unit(make_float3(-.81f,params.room?.57f:.80f,1.f));}
FN float3 sunlight(){return make_float3(6.7f,6.7f*.797f,6.7f*.588f);}
#ifdef RG_CAUSTICS
#include "caustics.h"
#endif
constexpr float SUN_SIN=.011999712f;
constexpr float SUN_COS=.99992800086f;
constexpr float SUN_PDF=INV_PI/(SUN_SIN*SUN_SIN);
FN float3 emitted(Ray ray,Hit hit,float scatterPdf,bool excludeSun,bool sampleSun=true){
    float3 sum=rgb(0);
    if(hit.instance==MISS) {
        sum=sky();
        if(!excludeSun && dot(ray.dir,sun())>=SUN_COS) {
            float w=(!sampleSun||scatterPdf==0.f)?1.f:lightWeight(scatterPdf,SUN_SHARE*SUN_PDF);
            sum=sum+sunlight()*(SUN_PDF*w);
        }
    }
    #pragma unroll
    for(int i=0;i<3;i++){
        Panel a=panel(i,params.room);
        float cosL=-dot(a.normal,ray.dir);
        if(cosL<=0.f)continue;
        float t=dot(a.normal,ray.origin-a.center)/cosL;
        if(t<=0.f || t>=hit.t)continue;
        float3 delta=ray.origin-a.center+ray.dir*t;
        if(fabsf(dot(a.x,delta))>.5f*a.width || fabsf(dot(a.y,delta))>.5f*a.height)continue;
#if defined(RG_PANELS) || defined(RG_SPHERICAL)
        float2 point=make_float2(dot(a.x,delta),dot(a.y,delta));
        float density=panelPoint<false>(a,a.center-ray.origin,point).pdf;
        float pdf=a.probability*density*t*t/cosL;
#else
        float pdf=a.probability*t*t/(cosL*a.width*a.height);
#endif
        float mis=scatterPdf==0.f?1.f:lightWeight(scatterPdf,AREA_SHARE*pdf);
        sum=sum+a.le*mis;
    }
    return sum;
}
FN float3 directSample(const Surface &s,Material m,float3 v,float time,
                       float3 dir,float limit,float3 le,float pdf,bool cached,float scale=1.f){
    Eval e;
#ifdef RG_CONNECTION
    if(s.id==Glass) {
        // A straight shadow segment reaches an external emitter only
        // via front-face reflection or back-face transmission.
        float side=s.front?1.f:-1.f;
        if(side*dot(s.ng,dir)<=0.f || side*dot(s.axis.n,dir)<=0.f)return rgb(0);
        e=glassDensity(s,m,v,local(s.axis,dir));
    }else
#endif
    {
        if(dot(s.ng,dir)<=0.f || dot(s.axis.n,dir)<=0.f)return rgb(0);
        e=evaluate(m,v,local(s.axis,dir));
    }
    if(s.id==Aqua||s.id==Cobalt){e.value=e.value*.79f;e.pdf*=.79f;}
    float3 contribution=le*e.value*(lightWeight(pdf*scale,e.pdf)/pdf);
    if(cached){
        float cosine=fmaxf(0.f,dot(s.axis.n,dir))*INV_PI;
        float3 diffuse=matte(m,dot(s.axis.n,dir));
        float glossyPdf=fmaxf(0.f,e.pdf-(1.f-m.gloss)*cosine);
        contribution=le*(diffuse+(e.value-diffuse)*lightWeight(pdf*scale,glossyPdf))/pdf;
    }
    if(max3(contribution)<=1e-7f)return rgb(0);
#ifdef RG_SELECTION
    return contribution;
#else
    return unblocked(offsetPoint(s,dir),dir,limit,time)?contribution:rgb(0);
#endif
}
// Inverse-square point lights and conical spotlights from the recorded
// workshop. A delta source has no competing BSDF density.
FN float3 practical(const Surface &s,Material m,float3 wo,float time){
    float3 result=rgb(0);
    for(u32 i=0;i<params.lampCount;i++){
        const Lamp &lamp=params.lamps[i];
        if(max3(lamp.power)<=0.f)continue;
        float3 delta=lamp.pos-s.pos;
        float d2=dot(delta,delta);
        if(d2<1e-10f || (lamp.reach>0.f && d2>=sq(lamp.reach)))continue;
        float d=sqrtf(d2);
        float3 dir=delta/d;
        if(dot(s.ng,dir)<=0.f||dot(s.axis.n,dir)<=0.f)continue;
        float fall=lamp.reach>0.f?sq(saturate(1.f-sq(sq(d/lamp.reach)))):1.f;
        if(lamp.angle>0.f){
            float outer=cosf(lamp.angle),inner=cosf(lamp.angle*(1.f-lamp.soft));
            float a=saturate((-dot(dir,lamp.axis)-outer)/fmaxf(1e-7f,inner-outer));
            fall*=a*a*(3.f-2.f*a);
        }
        if(fall<=0.f || !unblocked(offsetPoint(s,dir),dir,d,time))continue;
        Eval e=evaluate(m,local(s.axis,wo),local(s.axis,dir));
        result=result+lamp.power*e.value*(fall/fmaxf(1e-6f,d2));
    }
    return result;
}

FN float3 direct(const Surface &s,Material m,float3 wo,float time,Sampler &sam,bool cached,bool primary,bool &covered,bool protect) {
    float3 v=local(s.axis,wo);
    float2 d=disk(sam.pair());
    float3 l=world(basis(sun()),make_float3(SUN_SIN*d.x,SUN_SIN*d.y,
        sqrtf(1.f-sq(SUN_SIN)*(sq(d.x)+sq(d.y)))));
    float3 result=rgb(0);
#ifdef RG_SINGLE
    // At indirect hits draw exactly one proposal from a 50/50 mixture.
    // The corresponding BSDF estimator uses twice the BSDF PDF in its
    // power heuristic, equivalent to halving the light density.
    if(!primary && sam.one()<.5f)
        return directSample(s,m,v,time,l,200.f,sunlight()*SUN_PDF,.5f*SUN_PDF,cached);
    if(primary)
#endif
#ifdef RG_PANEL_GLASS
    // At a transmissive exit use only the continuation for the sun.
    // The corresponding BSDF estimator must then use full solar weight.
    if(s.id!=Glass || s.front)
#endif
        result=directSample(s,m,v,time,l,200.f,sunlight()*SUN_PDF,SUN_PDF,cached,SUN_SHARE);
#ifdef RG_CAUSTICS
    if(receivesFocus(primary))result=result+focusSun(s,m,v,l,time,covered,primary);
#endif
    float areaScale=AREA_SHARE;
#if defined(RG_PANELS) || defined(RG_PACKED) || defined(RG_SPHERICAL) || defined(RG_NEAR)
    ++sam.dim; // keep all subsequent dimensions aligned with the control
    float2 u=sam.pair();
#ifdef RG_NEAR
    float3 chances=panelChances(s.pos,params.room);
#ifdef RG_FACING
    // Preserve the local draw for conductor and transmission paths.
    // The true conditional probability is always used in the estimator.
    if(!metal(s.id) && s.id!=Glass && s.id!=Aqua && s.id!=Cobalt){
        float3 towards=facingChances(s.pos,s.axis.n,params.room);
#ifdef RG_BLEND
        chances=lerp3(towards,chances,.5f);
#else
        chances=towards;
#endif
    }
#endif
    int index=choosePanel(chances,u.x);
    Panel a=panel(index,params.room);
    float drawn=panelChance(chances,index);
    // Keep the density seen by both branches of MIS fixed while
    // dividing the sampled estimator by the actual draw probability.
    areaScale*=a.probability/drawn;
    a.probability=drawn;
#else
    Panel a=panel(packedPanel(u.x),params.room);
#endif
#else
    float choice=sam.one();
    Panel a=panel(choice<.55f?0:choice<.75f?1:2,params.room);
    float2 u=sam.pair();
#endif
#if defined(RG_PANELS) || defined(RG_SPHERICAL)
    LightPoint point=panelPoint<true>(a,a.center-s.pos,u);
    float3 delta=a.center-s.pos+a.x*point.x+a.y*point.y;
#else
    float3 delta=a.center-s.pos+a.x*((u.x-.5f)*a.width)+a.y*((u.y-.5f)*a.height);
#endif
    float d2=dot(delta,delta);
    float3 dir=delta*rsqrtf(fmaxf(d2,1e-16f));
    float cosL=-dot(a.normal,dir);
    if(cosL<=1e-6f || d2<1e-10f)
#ifdef RG_SELECTION
        return visibility(s,time,l,200.f,result);
#else
        return result;
#endif
#if defined(RG_PANELS) || defined(RG_SPHERICAL)
    float pdf=a.probability*point.pdf*d2/cosL;
#else
    float pdf=a.probability*d2/(a.width*a.height*cosL);
#endif
#ifdef RG_SINGLE
    if(!primary)pdf*=.5f;
#endif
#ifdef RG_SELECTION
    float distance=sqrtf(d2);
    float3 other=directSample(s,m,v,time,dir,distance,a.le,pdf,cached,areaScale);
#if defined(RG_SELECT_CAMERA)
    protect=protect || !primary;
#elif !defined(RG_SELECT_PRIMARY)
    protect=protect || primary;
#endif
#ifdef RG_DOMINANT
    // Use the weighted choice only if the two known radiance estimates
    // differ by at least 4x. This decision precedes the visibility draw.
    float x=lum(result),y=lum(other);
    protect=protect || 4.f*fminf(x,y)>fmaxf(x,y);
#endif
    if(protect)return visibility(s,time,l,200.f,result)+visibility(s,time,dir,distance,other);
    // Use a separate dimension. A different visibility decision must not
    // affect the shutter, light proposals, BSDF or termination sequence.
    Sampler shadow=sam;
    shadow.dim+=320u;
    ShadowChoice c=shadowChoice(result,other,shadow.one());
    float3 value=(c.first?result:other)/c.probability;
    return visibility(s,time,c.first?l:dir,c.first?200.f:distance,value);
#else
    return result+directSample(s,m,v,time,dir,sqrtf(d2),a.le,pdf,cached,areaScale);
#endif
}
