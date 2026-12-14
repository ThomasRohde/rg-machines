#pragma once
#include "panels.h"

// Actual light sampling and the MIS partition are deliberately independent.
// One shadow candidate comes from the sun, one from the rectangles. The
// half variant uses the power heuristic of a 50/50 single-light mixture
// while keeping both estimators. In the 60/40 experiment the sun gets
// more mass. A panel and its BSDF hit use *the same* mixture density.
// At a shared visible connection, the weights sum to one. The workshop
// left wall passes shadow rays only, so the convention matters there.
#ifdef RG_HALF_LIGHT
constexpr float SUN_SHARE=.5f, AREA_SHARE=.5f;
#elif defined(RG_BRIGHT_SUN)
constexpr float SUN_SHARE=.6f, AREA_SHARE=.4f;
#else
constexpr float SUN_SHARE=1.f, AREA_SHARE=1.f;
#endif
FN float lightWeight(float a,float b){return sq(a)/(sq(a)+sq(b)+1e-30f);}

// The angular integral to the left of x, up to an additive constant.
// For endpoints a and b on the normalized vertical axis, the angular
// width is asin(b*s)-asin(a*s) where s=x/sqrt(d*d+x*x).
FN float angularPrimitive(float x,float d2,float a,float b) {
    float s=x*rsqrtf(d2+x*x);
    return asinf(s*b)-asinf(s*a);
}
FN float fitHalf(float x,float halfExtent) {
    return fmaxf(-halfExtent,fminf(x,halfExtent));
}
template<bool Draw>
FN LightPoint sphericalRectangle(Panel light,float3 relative,float2 u) {
    float cx=dot(light.x,relative),cy=dot(light.y,relative);
    float d=fabsf(dot(light.normal,relative)),d2=d*d;
    float w=light.width*.5f,h=light.height*.5f;
    // Extreme aspect, grazing cases and very small solid angles are
    // ill-conditioned for the inverse. The decision depends only on
    // the rectangle and the receiving point, never on a sample.
    float extent=fmaxf(fabsf(cx)+w,fabsf(cy)+h);
    if(d<.0625f*extent || d2>64.f*light.width*light.height)
        return panelWarp<Draw>(light,relative,u);
    float l=cy-h,r=cy+h;
    float a=l*rsqrtf(l*l+d2),b=r*rsqrtf(r*r+d2);
    float left=angularPrimitive(cx-w,d2,a,b);
    float omega=angularPrimitive(cx+w,d2,a,b)-left;
    if(omega<.016f)return panelWarp<Draw>(light,relative,u);
    float x=u.x,y=u.y;
    if(Draw) {
        float s,c;
        __sincosf(left+u.x*omega,&s,&c);
        // Solving the primitive for the abscissa gives
        // x = d sin(t) / sqrt((b-a cos(t))^2 - (1-a^2) sin(t)^2).
        float den=sq(b-a*c)-d2/(l*l+d2)*s*s;
        x=fitHalf(d*s*rsqrtf(fmaxf(den,1e-20f))-cx,w);
        float q=d2+sq(x+cx);
        float lo=l*rsqrtf(q+l*l),hi=r*rsqrtf(q+r*r);
        float v=lo+u.y*(hi-lo);
        y=fitHalf(v*sqrtf(q/fmaxf(1.f-v*v,1e-12f))-cy,h);
    }
    // Return area density so that both MIS branches keep their
    // existing cosine and inverse-square conversions.
    float rr=d2+sq(cx+x)+sq(cy+y);
    return {x,y,d*rsqrtf(rr)/(rr*omega)};
}


// A projected-area proxy from the known positions of the three rectangular
// emitters. The squared distance includes the panel's second moment.
// This is a proposal distribution only. Every lamp keeps at least one
// tenth of its prior probability. Use the fixed prior in the MIS weights
// to isolate variance from the choice of which panel to sample.
FN float importanceAt(const Panel &a,float3 pos){
    float3 r=pos-a.center;
    float r2=fmaxf(1e-10f,dot(r,r));
    float face=fmaxf(0.f,dot(a.normal,r))*rsqrtf(r2);
    float energy=lum(a.le)*(a.width*a.height);
    return energy*face/(r2+(sq(a.width)+sq(a.height))*(1.f/12.f));
}
FN float3 panelChances(float3 pos,bool room){
    float3 w=make_float3(importanceAt(panel(0,room),pos),
                        importanceAt(panel(1,room),pos),
                        importanceAt(panel(2,room),pos));
    float sum=w.x+w.y+w.z;
    float3 prior=make_float3(.55f,.20f,.25f);
    return sum<1e-10f?prior:w*(.90f/sum)+prior*.10f;
}
// Integrate the positive projected length over a uniform rectangle.
// The distribution of the sum of two independent offsets is a trapezoid.
// Its integrated tail is cubic by the corners and quadratic in the middle.
FN float positiveProjection(float center,float dx,float dy){
    float a=fmaxf(dx,dy),b=fminf(dx,dy);
    float h=fabsf(center),base=fmaxf(center,0.f);
    if(h>=a+b)return base;
    if(h<=a-b)return base+(sq(a-h)+b*b*(1.f/3.f))/(4.f*a);
    float edge=a+b-h;
    return base+edge*edge*edge/(24.f*a*b);
}

// Estimate the energy incident on a matte receiver. The emitter cosine
// numerator is constant across the rectangle. Integrate the receiver
// numerator exactly and use the panel mean squared range in the denominator.
// This approximation only selects a lamp. Actual distances, visibility,
// solid angle, draw probability and BSDF enter the lighting estimator.
FN float facingEnergy(const Panel& a,float3 pos,float3 n){
    float3 delta=a.center-pos;
    float facing=fmaxf(0.f,-dot(a.normal,delta));
    float range=dot(delta,delta)+(sq(a.width)+sq(a.height))*(1.f/12.f);
    float receiver=positiveProjection(dot(delta,n),
        .5f*a.width*fabsf(dot(a.x,n)),.5f*a.height*fabsf(dot(a.y,n)));
    return lum(a.le)*(a.width*a.height)*facing*receiver/sq(range);
}
FN float3 facingChances(float3 pos,float3 n,bool room){
    float3 w=make_float3(facingEnergy(panel(0,room),pos,n),
                        facingEnergy(panel(1,room),pos,n),
                        facingEnergy(panel(2,room),pos,n));
    float sum=w.x+w.y+w.z;
    float3 prior=make_float3(.55f,.20f,.25f);
    return sum<1e-10f?prior:w*(.90f/sum)+prior*.10f;
}

FN float panelChance(float3 p,int i){
    return i==0?p.x:i==1?p.y:1.f-p.x-p.y;
}
FN int choosePanel(float3 p,float &u) {
    float hi=p.x+p.y;
    int index=u<p.x?0:u<hi?1:2;
    float lo=index==0?0.f:index==1?p.x:hi;
    u=saturate((u-lo)/panelChance(p,index));
    return index;
}

template<bool Draw>
FN LightPoint panelPoint(Panel a,float3 relative,float2 u){
#ifdef RG_SPHERICAL
    return sphericalRectangle<Draw>(a,relative,u);
#else
    return panelWarp<Draw>(a,relative,u);
#endif
}
