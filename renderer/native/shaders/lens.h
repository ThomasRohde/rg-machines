#pragma once
// Shared between OptiX and the host optical controls. A null table selects
// the box reconstruction kernel. Table entries store the left tail of the
// inverse Blackman-Harris CDF at squared-probability knots (256 intervals).
FN float pixelSample(float u, const float* table) {
    if (!table) return u;
    float t=256.f*sqrtf(2.f*fminf(u,1.f-u));
    int index=int(t)<256?int(t):255;
    float a=mix(table[index],table[index+1],t-index);
    return .5f+(u<.5f?a:-a);
}
FN float2 aperture(float2 u){
    // Nine equal-area sectors. The first blade faces the positive X axis
    // at zero rotation. Reuse the fractional part for a uniform triangle.
    float blade=u.x*9.f, i=floorf(blade), r=sqrtf(u.y);
    float sn,cs;
    __sincosf(i*2.f*PI/9.f,&sn,&cs);
    float x=r*.93969262f,y=(2.f*(blade-i)-1.f)*r*.34202014f;
    return make_float2(cs*x-sn*y,sn*x+cs*y);
}
