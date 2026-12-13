#pragma once
#include "grain.h"

FN float linear(float s){return s<=.04045f?s/12.92f:__powf((s+.055f)/1.055f,2.4f);}
FN float hashNoise(int x,int y){return uniform(hash32(u32(x)*0x41c64e6du+u32(y)*0x9e3779b9u));}
FN float noise(float u,float v){
    int i=int(floorf(u)),j=int(floorf(v));
    u-=i;v-=j;u=u*u*(3.f-2.f*u);v=v*v*(3.f-2.f*v);
    return mix(mix(hashNoise(i,j),hashNoise(i+1,j),u),mix(hashNoise(i,j+1),hashNoise(i+1,j+1),u),v);
}
FN float3 tint(u32 id,float &rough){
    switch(id){
        case Brass:return make_float3(.87f,.505f,.158f);
        case BrassRim:return make_float3(.94f,.618f,.248f);
        case Bronze:return make_float3(.48f,.23f,.09f);
        case Steel:return make_float3(.63f,.66f,.68f);
        case Glass:rough=.016f;return make_float3(.94f,.986f,1);
        case Ivory:rough=.295f;return make_float3(.86f,.79f,.60f);
        case Red:rough=.35f;return make_float3(.54f,.034f,.018f);
        case Rubber:rough=.64f;return make_float3(.019f,.015f,.013f);
        case Pip:rough=.42f;return make_float3(.009f,.008f,.006f);
        case Cobalt:rough=.21f;return make_float3(.002f,.028f,.44f);
        case Aqua:rough=.18f;return make_float3(.019f,.54f,.88f);
        case Milk:rough=.19f;return make_float3(.64f,.86f,1);
        case Plaster:rough=.82f;return make_float3(.46f,.444f,.38f);
        case Paint:rough=.57f;return make_float3(.036f,.104f,.092f);
        case Linen:rough=.46f;return make_float3(.73f,.65f,.49f);
        case Leaf:rough=.48f;return make_float3(.051f,.15f,.043f);
        case Soil:rough=.86f;return make_float3(.046f,.029f,.012f);
        case Blue:rough=.59f;return make_float3(.021f,.067f,.088f);
        case Ochre:rough=.57f;return make_float3(.44f,.2f,.043f);
        case Wine:rough=.61f;return make_float3(.18f,.032f,.019f);
        case Terracotta:rough=.75f;return make_float3(.35f,.094f,.035f);
        default:rough=.5f;return make_float3(.77f,.88f,1);
    }
}
template<bool precise>
FN float3 stain(u32 id,float2 uv,float3 raw) {
    if(id==Maple)return pow3(raw,2.55f)*make_float3(1.43f,1.14f,.86f);
    if(id==End){
        float r=sqrtf(uv.x*uv.x+uv.y*uv.y);
        float rings=precise?endRings(uv):.855f+.145f*sinf(760.f*r+4.f*noise(uv.x*90.f,uv.y*90.f));
        return pow3(raw,2.55f)*make_float3(.92f,.72f,.56f)*rings;
    }
    if(id==Walnut)return pow3(raw,1.53f)*make_float3(2.18f,1.15f,.608f);
    if(id==Ebony)return raw*make_float3(.14f,.104f,.082f);
    if(id==Parquet)return raw*make_float3(1.88f,1.62f,1.45f);
    return raw*make_float3(1.45f,1.14f,.91f);
}
