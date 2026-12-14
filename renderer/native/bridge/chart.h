// Include in a private namespace per material variant. The chart and
// furnace use the exact same C++ shader bodies as the OptiX programs.
#define FN static inline
struct float3 { float x,y,z; };
FN float3 make_float3(float x,float y,float z){return {x,y,z};}
FN float rsqrtf(float x){return 1.f/std::sqrt(x);}
FN void sincosPair(float t,float* s,float* c){*s=std::sin(t);*c=std::cos(t);}
#define __sincosf sincosPair
#define __powf std::pow
#define __expf std::exp
#include "../shaders/bsdf.h"

FN Surface patch(u32 id,float rough) {
    const float3 n=make_float3(0,0,1);
    Surface s{};
    s.ng=n;
    s.axis=basis(n);
    s.color=rgb(1);
    s.rough=rough;
    s.id=id;
    s.front=true;
    return s;
}

// Direct f * cos(theta_i) or importance integration of the same shader
// under unit incident radiance, using a fixed net for repeatable tests.
static void measure_response(const float* data,int metalCase,int worldCase,double* output,bool pigment){
    const float3 v=make_float3(data[5],data[6],data[7]);
    const float3 l=make_float3(data[8],data[9],data[10]);
    Surface s=patch(metalCase?Brass:Maple,data[3]);
    s.color=make_float3(data[0],data[1],data[2]);
    s.coat=data[4];
    Material m=material(s,v);
    if(pigment && !metalCase) {
        Loss e=losses(s.rough,v.z);
        m.diffuse=pigmentReturn(s.color,transmission(e,s.coat),(1.f-e.average)*coatingPass(s.coat));
    }
    float3 wo=world(s.axis,v);
    unsigned n=worldCase?65536u:1u;
    double x=0.,y=0.,z=0.;
    for(unsigned i=0;i<n;++i){
        float3 c;
        if(worldCase){
            Sampler sam{315749u,i,0};
            float r=sam.one();
            c=bounce(s,m,wo,r,sam.pair()).weight;
        }else{
            c=evaluate(m,v,l).value;
        }
        x+=c.x; y+=c.y; z+=c.z;
    }
    output[0]=x/n; output[1]=y/n; output[2]=z/n;
}
