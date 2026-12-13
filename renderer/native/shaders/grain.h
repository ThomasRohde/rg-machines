#pragma once
// The same physical texture frequencies as the Blender material graph.
// Improved gradient noise using the public-domain lookup3 finalizer.
// A planar specialization at z=0 visits just four corners for end grain
// and brushed metal. See ARCHITECTURE.md for parameters and sources.
FN u32 scrambleWord(u32 a,u32 b,int shift) {
    return (a^b)-((b<<shift)|(b>>(32-shift)));
}
FN u32 lattice(u32 i,u32 j,u32 k) {
    constexpr u32 origin=0xdeadbf08u; // lookup3 base + 12 bytes + seed 13
    u32 a=origin+i,b=origin+j,c=origin+k;
    c=scrambleWord(c,b,14); a=scrambleWord(a,c,11); b=scrambleWord(b,a,25);
    c=scrambleWord(c,b,16); a=scrambleWord(a,c,4); b=scrambleWord(b,a,14);
    return scrambleWord(c,b,24);
}
FN float3 direction16(u32 hash){
    // Twelve edge directions on the cube, padded to sixteen slots.
    u32 h=hash&15u;
    float a=(h&1u)?-1.f:1.f,b=(h&2u)?-1.f:1.f;
    if(h<4u)return make_float3(a,b,0);
    if(h<8u)return make_float3(a,0,b);
    if((h&13u)==12u)return make_float3(b,a,0);
    return make_float3(0,a,b);
}
FN float ease5(float f){return (f*f*f)*(10.f+f*(6.f*f-15.f));}
template<bool planar>
FN float octave(float3 p) {
    int i=int(floorf(p.x)),j=int(floorf(p.y)),k=planar?0:int(floorf(p.z));
    float x=p.x-i,y=p.y-j,z=planar?0.f:p.z-k;
    float u=ease5(x),v=ease5(y),w=ease5(z);
    float sum=0.f;
    #ifdef __CUDACC__
    #pragma unroll
    #endif
    for(int q=0;q<(planar?4:8);++q){
        int a=q&1,b=(q>>1)&1,c=q>>2;
        float3 g=direction16(lattice(i+a,j+b,k+c));
        float r=dot(g,make_float3(x-a,y-b,z-c));
        float wx=a?u:1.f-u, wy=b?v:1.f-v, wz=c?w:1.f-w;
        float weight=wx*wy*wz;
        sum+=weight*r;
    }
    return sum;
}
template<bool planar, int levels>
FN float relief(float3 p) {
    float sum=0.f;
    float amplitude=1.f;
    #ifdef __CUDACC__
    #pragma unroll 1
    #endif
    for(int band=0;band<levels;band++){
        sum+=octave<planar>(p)*amplitude;
        p=p*2.f;
        amplitude*=.5f;
    }
    constexpr float scale=.491f/(2.f-2.f/(1u<<levels));
    return .5f+scale*sum;
}
FN float endRings(float2 st){
    float3 p=make_float3(st.x,st.y,0.f)*38.f;
    p=(p+rgb(.000001f))*.999999f;
    float radial=20.f*sqrtf(p.x*p.x+p.y*p.y);
    float warp=8.f*relief<true,4>(p)-4.f;
    return .855f-.145f*cosf(radial+warp);
}
FN float polish(float2 st) {
    return relief<true,3>(make_float3(st.x*39.f,st.y*2250.f,0.f));
}
FN float pores(float3 position,u32 id){
    return relief<false,4>(position*(id==Plaster?478.f:1204.f));
}

// A forward height difference over one tenth of the compact ray
// differential. Reconstruct the slope in the two surface directions, then
// apply physical depth before blending the perturbed and smooth normals.
FN float3 heightNormal(float3 normal,float3 a,float3 b,float spacing,float c,
                       float ca,float cb,float depth,float strength) {
    float3 x=cross(b,normal),y=cross(normal,a);
    float det=dot(a,x);
    if(fabsf(det)<1e-6f)return normal;
    float3 slope=x*(ca-c)+y*(cb-c);
    float3 changed=unit(normal-slope*(depth/(det*spacing)));
    return unit(lerp3(normal,changed,strength));
}
