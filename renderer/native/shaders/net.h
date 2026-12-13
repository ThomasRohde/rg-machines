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

#undef NET_METHOD
#ifndef __CUDACC__
#undef FN
#endif
