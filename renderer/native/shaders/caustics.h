#pragma once
#include "ball_optics.h"

// Finite sun, sampled at the current shutter time. The secondary visibility
// queries test the actual set and the fused strip within the rolling sphere.
FN float3 focusedRay(const Surface &s, Material m, float3 sunDir, float time,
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
    // path that exceeds the ordinary transmission budget.
    float3 pass=rgb(1);
    float cursor=eps;
    for(int k=0;k<=6;k++){
        Hit inside=trace({entry+path*cursor,path},time,BOUNCE);
        if(inside.instance==MISS || inside.t>=length-cursor-eps)break;
        u32 id=params.meshes[inside.instance].tri[inside.primitive].w&255u;
        if(k==6 || (id!=Aqua && id!=Cobalt))return rgb(0);
        float rough=0.f;
        pass=pass*interfaceTint(tint(id,rough))*.21f;
        cursor+=inside.t+eps;
    }
    float gain=fminf(60.f,ballJacobian(r,z,radial));
    float rough=0.f;
    float3 light=sunlight()*absorption(length)*tint(Glass,rough)*pass*(gain*r.transmittance);
    return light*matte(m,cosR);
}

FN float3 focusSun(const Surface &s,Material m,float3 sunDir,float time,bool &covered){
    if(s.id>End)return rgb(0);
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
        if(d2>=2.25f || d2<1.e-14f)continue;
        float d=sqrtf(d2);
        covered=true;
        float3 axis=transverse/d;
        float peak=turningPoint(z);
        float maxR=ballPlane(ballRay(peak),z),minR=ballPlane(ballRay(RIM),z);
        float3 energy=rgb(0);
        for(int branch=0;branch<3;branch++) {
            bool invert=branch==2;
            if(invert? -d<minR : (d>maxR || (branch==1&&d<minR)))continue;
            float radial=invert?-d:d;
            BallRay r=solveRay(z,radial,branch==0?0.f:peak,branch==0?peak:RIM,branch==0);
            energy=energy+focusedRay(s,m,sunDir,time,center,a.w,invert?-axis:axis,r,z,radial);
        }
        // Keep the specialization local and fade before clipping its domain.
        sum=sum+energy*(saturate((z-1.f)*25.f)*saturate(6.f-z)*saturate(4.f*(1.5f-d)));
    }
    return sum;
}
