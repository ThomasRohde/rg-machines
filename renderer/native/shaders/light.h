#pragma once
#include "surface.h"
#include "bsdf.h"

// The same window, edge strip, left fill and finite sun as studio.py.
// Blender area-light energy is total radiant flux. Lights add radiance
// along an intersecting BSDF ray without occluding the rest of the set.
struct Panel {
    float3 center,normal,x,y,le;
    float width,height,probability;
};
FN Panel panel(int i) {
    bool room=params.room;
    float3 p,n,x,color;
    float w,h,power,prob;
    if(i==0){
        p=room?make_float3(-.4f,2.76f,4.24f):make_float3(-.48f,1.2f,1.67f);
        n=make_float3(0,0,-1);
        x=make_float3(1,0,0);
        color=make_float3(.616f,.783f,1);
        w=room?10.f:4.3f; h=room?5.2f:2.88f; power=room?670.f:87.f;prob=.55f;
    }else if(i==1){
        p=room?make_float3(2.09f,3.8f,-1.7f):make_float3(.79f,1.26f,-.79f);
        n=unit(make_float3(0,room?.94f:.16f,0)-p);
        x=unit(cross(n,make_float3(0,1,0)));
        color=make_float3(.88f,.94f,1.f);
        w=room?.29f:.16f; h=room?1.09f:.85f;power=room?87.f:19.f;prob=.20f;
    }else{
        p=room?make_float3(-4.4f,2.37f,.12f):make_float3(-2.05f,.87f,.12f);
        n=make_float3(1,0,0);x=make_float3(0,0,1);
        color=make_float3(.667f,.795f,1);
        w=room?2.75f:1.49f;h=room?3.3f:1.72f;power=room?184.f:40.f;prob=.25f;
    }
    return {p,n,x,cross(x,n),color*(power*INV_PI/(w*h)),w,h,prob};
}
FN float3 sky(){return make_float3(.085f,.12f,.19f);}
FN float3 sun(){return unit(make_float3(-.81f,params.room?.57f:.80f,1.f));}
FN float3 sunlight(){return make_float3(6.7f,6.7f*.797f,6.7f*.588f);}
#ifdef RG_CAUSTICS
#include "caustics.h"
#endif
constexpr float SUN_SIN=.011999712f;
constexpr float SUN_COS=.99992800086f;
constexpr float SUN_PDF=INV_PI/(SUN_SIN*SUN_SIN);
FN float weight(float a,float b){return sq(a)/(sq(a)+sq(b)+1e-30f);}
FN float3 emitted(Ray ray,Hit hit,float scatterPdf,bool excludeSun){
    float3 sum=rgb(0);
    if(hit.instance==MISS) {
        sum=sky();
        if(!excludeSun && dot(ray.dir,sun())>=SUN_COS) {
            float w=scatterPdf==0.f?1.f:weight(scatterPdf,SUN_PDF);
            sum=sum+sunlight()*(SUN_PDF*w);
        }
    }
    #pragma unroll
    for(int i=0;i<3;i++){
        Panel a=panel(i);
        float cosL=-dot(a.normal,ray.dir);
        if(cosL<=0.f)continue;
        float t=dot(a.normal,ray.origin-a.center)/cosL;
        if(t<=0.f || t>=hit.t)continue;
        float3 delta=ray.origin-a.center+ray.dir*t;
        if(fabsf(dot(a.x,delta))>.5f*a.width || fabsf(dot(a.y,delta))>.5f*a.height)continue;
        float pdf=a.probability*t*t/(cosL*a.width*a.height);
        float mis=scatterPdf==0.f?1.f:weight(scatterPdf,pdf);
        sum=sum+a.le*mis;
    }
    return sum;
}
FN float3 directSample(const Surface &s,Material m,float3 v,float time,
                       float3 dir,float limit,float3 le,float pdf,bool cached){
    if(dot(s.ng,dir)<=0.f || dot(s.axis.n,dir)<=0.f)return rgb(0);
    Eval e=evaluate(m,v,local(s.axis,dir));
    if(s.id==Aqua||s.id==Cobalt){e.value=e.value*.79f;e.pdf*=.79f;}
    float3 contribution=le*e.value*(weight(pdf,e.pdf)/pdf);
    if(cached){
        float cosine=fmaxf(0.f,dot(s.axis.n,dir))*INV_PI;
        float3 diffuse=baseResponse(m,v)*(cosine*diffuseEntry(dot(s.axis.n,dir)));
        float glossyPdf=fmaxf(0.f,e.pdf-(1.f-m.gloss)*cosine);
        contribution=le*(diffuse+(e.value-diffuse)*weight(pdf,glossyPdf))/pdf;
    }
    if(max3(contribution)<=1e-7f)return rgb(0);
    return unblocked(offsetPoint(s,dir),dir,limit,time)?contribution:rgb(0);
}
FN float3 direct(const Surface &s,Material m,float3 wo,float time,Sampler &sam,bool cached,bool primary,bool &covered) {
    float3 v=local(s.axis,wo);
    float2 d=disk(sam.pair());
    float3 l=world(basis(sun()),make_float3(SUN_SIN*d.x,SUN_SIN*d.y,
        sqrtf(1.f-sq(SUN_SIN)*(sq(d.x)+sq(d.y)))));
    float3 result=directSample(s,m,v,time,l,200.f,sunlight()*SUN_PDF,SUN_PDF,cached);
#ifdef RG_CAUSTICS
    if(primary)result=result+focusSun(s,m,wo,l,time,covered);
#endif
    float choice=sam.one();
    Panel a=panel(choice<.55f?0:choice<.75f?1:2);
    float2 u=sam.pair();
    float3 delta=a.center-s.pos+a.x*((u.x-.5f)*a.width)+a.y*((u.y-.5f)*a.height);
    float d2=dot(delta,delta);
    float3 dir=delta*rsqrtf(fmaxf(d2,1e-16f));
    float cosL=-dot(a.normal,dir);
    if(cosL<=1e-6f || d2<1e-10f)return result;
    float pdf=a.probability*d2/(a.width*a.height*cosL);
    return result+directSample(s,m,v,time,dir,sqrtf(d2),a.le,pdf,cached);
}
