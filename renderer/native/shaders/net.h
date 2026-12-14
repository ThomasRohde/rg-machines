#pragma once
// Compile exactly the same net for the ray generator and CPU property tests.
#ifdef __CUDACC__
#define NET_METHOD __device__ __forceinline__
FN u32 netReverse(u32 x){return __brev(x);}
#else
#define FN static inline
#define NET_METHOD inline
using u32=unsigned int;
struct float2 {float x,y;};
FN float2 make_float2(float x,float y){return {x,y};}
FN u32 netReverse(u32 x){
    u32 result=0;
    for(int i=0;i<32;i++) {result=(result<<1)|(x&1u);x>>=1;}
    return result;
}
#endif

FN u32 hash32(u32 x){
    x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; return x^(x>>16);
}
FN float uniform(u32 x){return float(x>>9)*0x1p-23f+0x1p-24f;}

// Progressively stratified two-dimensional Sobol nets. Scramble the sample
// index and each component with independent prefix-preserving permutations.
FN u32 permute(u32 x,u32 seed){
    x^=x*0x3d20adeau;
    x+=seed;
    x*=(seed>>16)|1u;
    x^=x*0x05526c56u;
    x^=x*0x53a22864u;
    return x;
}
FN u32 sobolY(u32 i) {
    // Multiplication by the binary Pascal matrix, in reversed bit order.
    i^=i>>16;
    i^=(i&0xff00ff00u)>>8;
    i^=(i&0xf0f0f0f0u)>>4;
    i^=(i&0xccccccccu)>>2;
    i^=(i&0xaaaaaaaau)>>1;
    return i;
}
// Permute within each power-of-two prefix before projecting a new pair.
// A simple XOR shift makes x, aperture radius and bounce choice share the
// sample's low bit. Increasing the sample count cannot remove that bias.
FN u32 shuffleIndex(u32 sample,u32 seed){
    return netReverse(permute(netReverse(sample),hash32(seed)));
}
struct Sampler {
    u32 pixel, sample, dim;
    NET_METHOD float2 pair(){
        u32 seed=hash32(pixel+(dim++)*0x9e3779b9u);
        u32 i=shuffleIndex(sample,seed);
        u32 a=permute(i,seed^0x832a37cbu);
        u32 b=permute(sobolY(i),seed^0x5b3277edu);
        return make_float2(uniform(netReverse(a)),uniform(netReverse(b)));
    }
    NET_METHOD float one(){
        u32 seed=hash32(pixel+(dim++)*0x9e3779b9u);
        return uniform(netReverse(permute(shuffleIndex(sample,seed),seed)));
    }
};


// For an aligned 2^k by 2^k pixel block, reserve a disjoint dyadic interval
// of one Sobol sequence per pixel. The aperture and all downstream estimates
// still use only this pixel's own rays. Swapping the checkerboard bit prevents
// the first spatial split from aligning with every horizontal or vertical edge.
FN u32 spread4(u32 n){
    n=(n|(n<<2))&0x33u;
    return (n|(n<<1))&0x55u;
}
struct PixelNet {
    u32 seed,offset;
    NET_METHOD Sampler draw(u32 n) const {return {seed,offset|n,0};}
};
FN PixelNet pixels(u32 x,u32 y,u32 index,u32 salt,u32 bits,u32 shift) {
    if(!bits)return {hash32(index^hash32(salt)),0};
    u32 mask=(1u<<bits)-1;
    u32 tile=(x>>bits)|((y>>bits)<<16);
    u32 rank=spread4((x^y)&mask)|(spread4(y&mask)<<1);
    return {hash32(tile^hash32(salt)),rank<<shift};
}

// Orthogonal projection for the shutter dimension of the 3D lens trial.
// Direction numbers for x^2+x+1 with initial m=(1,3) in reversed bit order.
// Higher bits are constant over the pixel, so the component scramble can
// supply them. This draw shares the index of the aperture pair.
FN float coupledTime(Sampler &s){
    ++s.dim;
    u32 seed=hash32(s.pixel+2u*0x9e3779b9u);
    u32 j=shuffleIndex(s.sample,seed);
    u32 a=1,b=3,z=0;
#ifdef __CUDACC__
    #pragma unroll
#endif
    for(u32 n=0;n<20;n++){
        if(j&(1u<<n))z^=a;
        u32 next=a^(a<<2)^b;
        a=b;
        b=next;
    }
    return uniform(netReverse(permute(z,seed^0x39ca7b21u)));
}

#undef NET_METHOD
#ifndef __CUDACC__
#undef FN
#endif
