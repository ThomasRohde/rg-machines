#pragma once
// Device math shared with CPU quadrature and glass interface tests.
constexpr float PI=3.14159265358979323846f;
constexpr float INV_PI=1.f/PI;

enum Finish : unsigned {
    Maple, Walnut, Oak, Parquet, Ebony, End, Brass, BrassRim, Bronze, Steel,
    Glass, Ivory, Red, Rubber, Pip, Cobalt, Aqua, Milk, Plaster, Paint, Linen,
    Leaf, Soil, Blue, Ochre, Wine, Terracotta, Sky,
    Crumb=133, Fibre,
    Flame=245, Core, Ember, Smoke, Glow, Acrylic, Ice, Water, Filament, Reflector,
};

FN float3 rgb(float x){return make_float3(x,x,x);}
FN float3 operator+(float3 a,float3 b){return make_float3(a.x+b.x,a.y+b.y,a.z+b.z);}
FN float3 operator-(float3 a,float3 b){return make_float3(a.x-b.x,a.y-b.y,a.z-b.z);}
FN float3 operator-(float3 a){return make_float3(-a.x,-a.y,-a.z);}
FN float3 operator*(float3 a,float3 b){return make_float3(a.x*b.x,a.y*b.y,a.z*b.z);}
FN float3 operator*(float3 a,float b){return make_float3(a.x*b,a.y*b,a.z*b);}
FN float3 operator*(float a,float3 b){return b*a;}
FN float3 operator/(float3 a,float b){return a*(1.f/b);}
FN float dot(float3 a,float3 b){return a.x*b.x+a.y*b.y+a.z*b.z;}
FN float3 cross(float3 a,float3 b){return make_float3(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);}
FN float3 unit(float3 v){return v*rsqrtf(fmaxf(1e-30f,dot(v,v)));}
FN float max3(float3 v){return fmaxf(v.x,fmaxf(v.y,v.z));}
FN float lum(float3 c){return dot(c,make_float3(.2126f,.7152f,.0722f));}
FN float3 lerp3(float3 a,float3 b,float t){return a+(b-a)*t;}
FN float mix(float a,float b,float t){return a+(b-a)*t;}
FN float saturate(float t){return fminf(1.f,fmaxf(0.f,t));}
FN float3 saturate3(float3 t){return make_float3(saturate(t.x),saturate(t.y),saturate(t.z));}
FN float3 pow3(float3 v,float p){return make_float3(__powf(v.x,p),__powf(v.y,p),__powf(v.z,p));}
FN float sq(float x){return x*x;}
FN float pow5(float t){return t*sq(sq(t));}
FN float3 reflect3(float3 v,float3 n){return v-n*(2.f*dot(n,v));}
FN float3 tangent(float3 n){
    return unit(fabsf(n.z)>.9f ? make_float3(n.z,0,-n.x) : make_float3(n.y,-n.x,0));
}
struct Basis {
    float3 x,y,n;
};
FN Basis basis(float3 n){float3 x=tangent(n);return {x,cross(n,x),n};}
FN float3 local(const Basis &b,float3 v){return make_float3(dot(v,b.x),dot(v,b.y),dot(v,b.n));}
FN float3 world(const Basis &b,float3 v){return b.x*v.x+b.y*v.y+b.n*v.z;}

FN float2 disk(float2 u){
    float r=sqrtf(u.x),s,c;
    __sincosf(2.f*PI*u.y,&s,&c);
    return make_float2(r*c,r*s);
}
FN float3 hemisphere(float2 u){
    float2 d=disk(u);
    return make_float3(d.x,d.y,sqrtf(fmaxf(0.f,1.f-u.x)));
}

struct Surface {
    float3 pos,ng;
    Basis axis;
    float3 color;
    float rough,coat;
    u32 id;
    bool front;
};

FN bool metal(u32 id){return (id>=Brass && id<=Steel) || (id>=144u && id<=244u) || id==Filament || id==Reflector;}
