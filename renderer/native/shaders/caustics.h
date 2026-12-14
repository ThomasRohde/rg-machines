#pragma once
#include "ball_optics.h"

FN bool receivesFocus(bool primary) {
#ifdef RG_REFOCUS
    // Include a wood receiver seen through glass or in a reflection.
    return true;
#else
    return primary;
#endif
}

FN bool followFocus(bool covered,int depth,const Surface& s,bool inside,
                    const Scatter& next,bool sampledSun) {
    if(!covered)return false;
#ifdef RG_REFOCUS
#ifndef RG_PANEL_GLASS
#error Refracted receivers require a disjoint emitter strategy on glass.
#endif
    // focusSun resets the state at each wood receiver. Having just
    // exited one sphere, sampledSun is false. A second sphere is outside
    // the two-interface solution and keeps its continuation estimate.
    if(s.id<=End) {
#ifdef RG_FOCUS_GLOSS
        return !next.transmit;
#else
        return next.diffuse;
#endif
    }
    if(s.id==Glass && s.front)return sampledSun && next.transmit;
#else
    if(depth==0)return next.diffuse;
    if(depth==1)return s.id==Glass && s.front && next.transmit;
#endif
    return inside && next.transmit && ((s.id==Glass && !s.front) || s.id==Aqua || s.id==Cobalt);
}

// Finite sun, sampled at the current shutter time. The secondary visibility
// queries test the actual set and the fused strip within the rolling sphere.
FN float3 focusedRay(const Surface &s, Material m, float3 v, float3 sunDir, float time,
                     float3 center, float radius, float3 axis, BallRay r, float z, float radial){
    float3 l=sunDir*r.cosDelta+axis*r.sinDelta;
    float cosR=dot(s.axis.n,l);
    if(cosR<=0.f || dot(l,s.ng)<=0.f)return rgb(0);
    float3 entry=center+radius*(sunDir*r.c+axis*r.b);
    float3 exit=center+radius*(axis*(r.b*r.cosDelta-r.c*r.sinDelta)
             -sunDir*(r.c*r.cosDelta+r.b*r.sinDelta));
    float eps=fmaxf(.000012f,.002f*radius);
    float toExit=dot(exit-s.pos,l)-eps;
    if(toExit<=0.f||!unblocked(offsetPoint(s,l),l,toExit,time)||
        !unblocked(entry+sunDir*eps,sunDir,200.f,time))return rgb(0);
    float3 chord=exit-entry;
    float3 path=unit(chord);
    float length=sqrtf(dot(chord,chord));
    // The solidified ribbon can present two or more tinted interfaces.
    // Test the whole chord and reject an opaque band or a near-tangent
    // path with more than six internal crossings. The analytic shadow
    // connection has its own budget, independent of the camera path.
    float3 pass=rgb(1);
    float cursor=eps;
    for(int k=0;k<=6;k++){
        Hit inside=trace({entry+path*cursor,path},time,BOUNCE);
        if(inside.instance==MISS || inside.t>=length-cursor-eps)break;
#ifdef RG_FOCUS_SOLID
        // Every band blocks this straight segment. A direction change
        // at a band would require solving a different manifold.
        return rgb(0);
#else
        u32 id=params.meshes[inside.instance].tri[inside.primitive].w&255u;
        if(k==6 || (id!=Aqua && id!=Cobalt))return rgb(0);
        float rough=0.f;
        pass=pass*interfaceTint(tint(id,rough))*.21f;
        cursor+=inside.t+eps;
#endif
    }
#ifdef RG_FOCUS_BOUND
    constexpr float maxGain=2.f;
#else
    constexpr float maxGain=60.f;
#endif
    float gain=fminf(maxGain,ballJacobian(r,z,radial));
    float rough=0.f;
#ifdef RG_FOCUS_SURFACE
    // A reference-response test only. Skip absorption inside this
    // analytic shadow segment. All paths into the camera still absorb.
    float3 buffer=rgb(1.f);
#else
    float3 buffer=absorption(length);
#endif
    float3 light=sunlight()*buffer*tint(Glass,rough)*pass*(gain*r.transmittance);
#ifdef RG_FOCUS_GLOSS
    return light*evaluate(m,v,local(s.axis,l)).value;
#else
    return light*matte(m,cosR);
#endif
}

FN float3 focusSun(const Surface &s,Material m,float3 view,float3 sunDir,float time,bool &covered,bool primary){
    if(s.id>End)return rgb(0);
    covered=false;
    float3 sum=rgb(0);
    float f=time*(KEYS-1);
    int key=min(KEYS-2,int(f)); f-=key;
    for(u32 i=0;i<params.ballCount;i++){
        const float4 *keys=params.balls+KEYS*i+key;
        float4 a=keys[0],b=keys[1];
        float3 center=make_float3(mix(a.x,b.x,f),mix(a.y,b.y,f),mix(a.z,b.z,f));
        float3 v=(s.pos-center)/a.w;
        float z=-dot(v,sunDir);
        if(z<=1.f || z>=6.f)continue;
        float3 transverse=v+sunDir*z;
        float d2=dot(transverse,transverse);
#ifdef RG_FOCUS_CENTRAL
        // The cone from a straight shadow ray only contains this sphere
        // when the transverse distance is less than the radius.
        if(d2>=1.f || d2<1.e-14f)continue;
#else
        if(d2>=2.25f || d2<1.e-14f)continue;
#endif
        float d=sqrtf(d2);
        covered=true;
        float3 axis=transverse/d;
        float peak=turningPoint(z);
        float maxR=ballPlane(ballRay(peak),z),minR=ballPlane(ballRay(RIM),z);
        float3 energy=rgb(0);
        for(int branch=0;branch<3;branch++) {
            bool invert=branch==2;
#ifdef RG_FOCUS_CENTRAL
            // Select the root that approaches the axis with the receiver.
            // Avoid summing additional solutions at a fold of the caustic.
            if(branch!=(peak>0.f && d<=maxR?0:2))continue;
#endif
            if(invert? -d<minR : (d>maxR || (branch==1&&d<minR)))continue;
            float radial=invert?-d:d;
            BallRay r=solveRay(z,radial,branch==0?0.f:peak,branch==0?peak:RIM,branch==0);
            energy=energy+focusedRay(s,m,view,sunDir,time,center,a.w,invert?-axis:axis,r,z,radial);
        }
        // Keep the specialization local and fade before clipping its domain.
        sum=sum+energy*(saturate((z-1.f)*25.f)*saturate(6.f-z)*saturate(4.f*(1.5f-d)));
    }
#ifdef RG_FOCUS_REDUCED
    // Empirical, deliberately biased response for indirect receivers.
    // Measured separately from the physical film transport. Never scale
    // the camera path, direct surface shading or any other emitter.
    if(!primary)sum=sum*.125f;
#endif
    return sum;
}
