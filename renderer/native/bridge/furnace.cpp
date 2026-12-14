// Host-only physical checks use the same material, sampler and scattering
// functions as NVCC. This translation unit is unreferenced in release builds.
#include <cmath>
#include "../shaders/net.h"

namespace test_transport {
#include "chart.h"
#include "../shaders/inclusion.h"
#include "../shaders/microglass.h"


// Scan the exact angular tables read by the shader, including coated
// and uncoated dielectrics. Recombine the lobes in a white furnace.
extern "C" void rg_multiple(double *out){
    float error=0.f, deficit=0.f, excess=0.f, least=1.f;
    float coats[]={0.f,.085f,.16f};
    for(float coat:coats)for(int y=0;y<=120;y++)for(int x=0;x<=256;x++){
        float r=.15f+.85f*y/120.f,mu=sq(x/256.f);
        Loss reflected=losses(r,mu),escape=losses(r,mu,true);
        least=fminf(least,escape.body);
        float white=metalGain(rgb(1),escape).x*escape.body;
        error=fmaxf(error,fabsf(white-1.f));
        Coating w=balancedLayers(reflected,escape,coat);
        float response=w.pass+w.under*reflected.body+w.top*(coat>.12f?reflected.paint:reflected.wood);
        excess=fmaxf(excess,response-1.f);
        deficit=fmaxf(deficit,1.f-response);
    }
    out[0]=error;
    out[1]=excess;
    out[2]=deficit;
    out[3]=least;
}

// White glass under an isotropic constant field. Drop the transport
// conversion when testing flux. Also integrate the split emitter by
// sampling the same VNDF facets as the continuation path.
extern "C" void rg_microglass(float cosine,float alpha,int reverse,double* stats){
    Surface s={};
    s.axis=basis(make_float3(0,0,1));
    s.ng=s.axis.n;
    s.rough=.016f;
    s.front=!reverse;
    s.color=rgb(1);
    float3 v=make_float3(sqrtf(1.f-sq(cosine)),0,cosine);
    constexpr int n=65536;
    double direct=0,stochastic=0,energy=0,transmit=0;
    for(int i=0;i<n;++i){
        Sampler rng={27u,static_cast<u32>(i),0u};
        float u=rng.one();
        auto event=roughGlass(s,v,u,rng.pair(),alpha);
        auto p=event.path;
        if(p.transmit)transmit+=p.weight.x;
        else stochastic+=p.weight.x;
        direct+=event.directWeight;
        energy+=p.weight.x*(p.transmit?(s.front?sq(1.49f):1.f/sq(1.49f)):1.f);
    }
    stats[0]=energy/n;
    stats[1]=direct/n;
    stats[2]=stochastic/n;
    stats[3]=transmit/n;
    stats[4]=minimumLobe(cosine);
}

// Solid-angle integration is independent of the slope sampler. Include
// the lost facets crossing the wrong side of the macro surface, critical
// angles on exit and the transmitted squared index conversion.
extern "C" void rg_glass_density(float cosine,float alpha,int reverse,double* stats){
    Surface s={};
    s.axis=basis(make_float3(0,0,1));
    s.ng=s.axis.n;
    s.rough=.016f;
    s.front=!reverse;
    s.color=make_float3(.64f,.81f,1.f);
    Material m={}; m.ax=m.ay=alpha;
    float3 v=make_float3(sqrtf(1.f-sq(cosine)),0,cosine);
    constexpr int n=262144, rows=512, cols=1024;
    double count[2]={},density[2]={},draw[2]={},integral[2]={},residual=0;
    for(int i=0;i<n;++i){
        Sampler rng={37u,static_cast<u32>(i),0u};
        float u=rng.one();
        auto p=roughGlass(s,v,u,rng.pair(),alpha).path;
        if(p.weight.x<=0.f)continue;
        Eval e=glassDensity(s,m,v,p.dir);
        if(e.pdf<=0.f){residual+=max3(p.weight);continue;}
        float3 delta=e.value/e.pdf-p.weight;
        residual+=sqrtf(dot(delta,delta));
        ++count[p.transmit];
        draw[p.transmit]+=p.weight.x;
    }
    for(int y=0;y<rows;y++){
        // At normal incidence transmission can be quite narrow around
        // z=1. Use z=1-u^2 with dz=2u du, independent of the sampler.
        float u=(y+.5f)/rows;
        float z=1.f-u*u,r=sqrtf(1.f-sq(z));
        for(int x=0;x<cols;x++){
            float a=(x+.5f)*(2.f*PI/cols);
            for(int t=0;t<2;t++){
                Eval f=glassDensity(s,m,v,make_float3(r*cosf(a),r*sinf(a),t?-z:z));
                density[t]+=f.pdf*(2.*u);
                integral[t]+=f.value.x*(2.*u);
            }
        }
    }
    for(int i=0;i<2;++i){
        stats[i*4]=count[i]/n;
        stats[i*4+1]=density[i]*(2.*PI/(rows*cols));
        stats[i*4+2]=draw[i]/n;
        stats[i*4+3]=integral[i]*(2.*PI/(rows*cols));
    }
    stats[8]=residual/n;
}
#include "../shaders/ball_optics.h"
#include "../shaders/lens.h"
#include "../shaders/stock.h"

// Compare the analytic derivatives against symmetric differences of
// the independent, value-only path. Work in lattice coordinates so the
// tolerance applies equally to negative UVs, plaster and fine brush lines.
extern "C" void rg_grain_derivative(int which,double *out) {
    constexpr int n=32768;
    constexpr float h=1.f/2048.f;
    float heightError=0.f,maxSlope=0.f;
    double rms=0.,power=0.;
    const bool flat=which==0;
    const unsigned material=which==1?Plaster:Ivory;
    const float f=material==Plaster?478.f:1204.f;
    auto height=[&](float3 p) {
        return flat?polish(make_float2(p.x/39.f,p.y/2250.f)):pores(p/f,material);
    };
    for(int k=0;k<n;++k) {
        Sampler rng={73u,static_cast<u32>(k),0u};
        float2 uv=rng.pair();
        float3 p=make_float3(uv.x*16.f-8.f,uv.y*16.f-8.f,flat?0.f:rng.one()*16.f-8.f);
        if(k<128)p.x=float(k%15-7);
        float3 gradient;
        float c=flat?brushedSlope(make_float2(p.x/39.f,p.y/2250.f),gradient):
                     poreSlope(p/f,material,gradient);
        heightError=fmaxf(heightError,fabsf(c-height(p)));
        gradient=flat?make_float3(gradient.x/39.f,gradient.y/2250.f,gradient.z):gradient/f;
        float3 v=unit(make_float3(2.f*rng.one()-1.f,2.f*rng.one()-1.f,2.f*rng.one()-1.f));
        float actual=dot(v,gradient);
        float expected=(height(p+v*h)-height(p-v*h))*(.5f/h);
        float delta=actual-expected;
        if(!std::isfinite(c)||!std::isfinite(delta)){out[0]=out[1]=out[2]=-1.;return;}
        maxSlope=fmaxf(maxSlope,fabsf(delta));
        rms+=double(delta)*delta;
        power+=double(actual)*actual;
    }
    out[0]=heightError;
    out[1]=maxSlope;
    out[2]=std::sqrt(rms/power);
}

#include "../shaders/panel_strategy.h"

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

extern "C" float rg_project_rectangle(float z,float dx,float dy) {
    return positiveProjection(z,dx,dy);
}

// Host test of the actual light and surface partitions. The samples
// can use a different local proposal. Reconstruct the reference weight
// independently from the BSDF's panel coordinates, as on a path.
extern "C" void rg_light_partition(int room,const float *p,const float *n,double *out) {
    float3 pos=make_float3(p[0],p[1],p[2]);
    float3 chances=n?facingChances(pos,unit(make_float3(n[0],n[1],n[2])),room!=0):panelChances(pos,room!=0);
    out[0]=out[1]=out[2]=0.;
    out[3]=out[4]=0.;
    double sums[3]={};
    constexpr unsigned count=32768;
    for(unsigned i=0;i<count;++i) {
        float2 uv=make_float2((i+.5f)/count,(netReverse(i)+.5f)*0x1p-32f);
        int k=choosePanel(chances,uv.x);
        Panel a=panel(k,room!=0);
        float actual=panelChance(chances,k);
        out[k]+=1./count;
        sums[k]+=uv.x;
        float3 relative=a.center-pos;
        auto point=sphericalRectangle<true>(a,relative,uv);
        float3 d=relative+a.x*point.x+a.y*point.y;
        float r2=dot(d,d);
        float cosine=fmaxf(1e-10f,fabsf(dot(a.normal,d))*rsqrtf(r2));
        auto backwards=sphericalRectangle<false>(a,relative,make_float2(point.x,point.y));
        float competing=uv.y*5.f;
        float fractions[]={.4f,.5f,1.f};
        for(float fraction:fractions) {
            float balance=fraction*(a.probability/actual);
            float light=lightWeight(actual*point.pdf*r2/cosine*balance,competing);
            float bsdf=lightWeight(competing,fraction*a.probability*backwards.pdf*r2/cosine);
            if(!std::isfinite(light+bsdf) || !std::isfinite(point.pdf) ||
               point.pdf<=0.f || actual<.019999f || uv.x<0.f || uv.x>1.f) {
                out[3]=1.;
                return;
            }
            out[3]=fmax(out[3],fabs(double(light)+bsdf-1.));
        }
    }
    for(int k=0;k<3;++k) {
        out[4]=fmax(out[4],fabs(sums[k]/(count*out[k])-.5));
        out[k]-=panelChance(chances,k);
    }
}


// Cover the policy for small caps, non-power-of-two budgets, all
// workshop finishes and the maximum accepted sample setting.
#include "../shaders/footprint.h"
extern "C" unsigned rg_span_budget(unsigned first,unsigned other,unsigned span,float travel,
                                      unsigned cap,unsigned sparse) {
    FootprintHit center={12,first,1.f},test={12+span,other,1.f+travel};
    unsigned a=focusBudget(center.id,4u),b=focusBudget(test.id,4u);
    return footprintBudget(a>b?a:b,distinct(center,test),cap,sparse!=0);
}
extern "C" void rg_probe_sample(unsigned i,float *out){
    OpticalProbe p=extentProbe(i);
    out[0]=float(p.key);out[1]=p.x;out[2]=p.y;out[3]=p.r;out[4]=p.s;
}
#include "../shaders/selection.h"
extern "C" void rg_select_shadow(const float* proposals,float u,float* out){
    float3 a=make_float3(proposals[0],proposals[1],proposals[2]);
    float3 b=make_float3(proposals[3],proposals[4],proposals[5]);
    ShadowChoice draw=shadowChoice(a,b,u);
    out[0]=draw.first?1.f:0.f;
    out[1]=draw.probability;
}
extern "C" unsigned rg_budget(unsigned id,unsigned cap){
    return focusBudget(id,cap);
}

#include "../shaders/spatial.h"
extern "C" void rg_spatial(int test, double* output){
    constexpr int n=32;
    float3 frame[n*n];
    float sumIn=0.f,sumOut=0.f,peakError=0.f,highest=0.f;
    auto target=[&](int x,int y){
        if(test==0)return x<16?.02f:.98f;
        if(test==1)return y<11?-.7f:.6f;
        if(test==2)return (x+2*y)/96.f;
        if(test==3)return (x<18?.4f:.6f);
        return .5f;
    };
    for(int y=0;y<n;y++)for(int x=0;x<n;x++){
        int i=x+y*n;
        float noise=test>=3?.2f*(uniform(hash32(i+73422))-.5f):0.f;
        frame[i]=rgb(target(x,y)+noise);
    }
    for(int y=0;y<n;y++)for(int x=0;x<n;x++){
        int i=x+y*n;
        float3 value=spatialEstimate(frame,x,y,n,n);
        float val=target(x,y);
        sumIn+=sq(frame[i].x-val);
        sumOut+=sq(value.x-val);
        peakError=fmaxf(peakError,fabsf(value.x-val));
        highest=fmaxf(highest,max3(value));
    }
    output[0]=sumIn;output[1]=sumOut;output[2]=peakError;output[3]=highest;
}

// The geometric sum is compared against explicit diffuse return bounces.
extern "C" void rg_pigment(float cosine,float rough,float coat,double* output){
    Loss e=losses(rough,cosine);
    float t=transmission(e,coat);
    float average=(1.f-e.average)*coatingPass(coat);
    auto value=pigmentReturn(make_float3(0.f,.44f,1.f),t,average);
    double sum=0.,next=.44*t;
    for(int i=0;i<32;++i){sum+=next;next*=.44*(1.-average);}
    output[0]=value.x;output[1]=value.y;output[2]=value.z;
    output[3]=sum;output[4]=value.z*average+1.-t;
    output[5]=.44*t/average;
}


#include "../shaders/confidence.h"
extern "C" void rg_confidence(double* output){
    const u32 key=256u|Maple;
    FilmPixel tap={rgb(.2f),key,.7f};
    output[0]=reusable(key);
    output[1]=0;
    u32 rejected[]={u32(Glass),u32(Steel),u32(Brass),u32(BrassRim),u32(Aqua),u32(Cobalt),u32(Bronze),u32(Sky)};
    for(u32 id:rejected)
        output[1]+=reusable(256u|id);
    output[2]=consistent(tap,key,.701f,.001f);
    output[3]=consistent(tap,key+256u,.7f,.001f);
    output[4]=consistent(tap,key,.710f,.001f);
    output[5]=nearRest(1.e-6f,.001f);
    output[6]=nearRest(9.e-6f,.001f);
    output[7]=historyWeight(rgb(.2f),rgb(.205f));
    output[8]=historyWeight(rgb(.5f),rgb(.36f));
    output[9]=historyWeight(rgb(4.f),rgb(4.01f));
    output[10]=bounded(rgb(.4f),{rgb(.1f),rgb(.21f)},rgb(.2f)).x;
    output[11]=bounded(rgb(.04f),{rgb(.1f),rgb(.21f)},rgb(.2f)).x;
}

// Branch probabilities, energy and a matched pair of smooth interfaces.
// No optical guide or lighting data is involved in this check.
extern "C" void rg_inclusion(float cosine, float rough, double *out) {
    Surface s={};
    s.ng=make_float3(0,0,1);
    s.axis=basis(s.ng);
    s.color=rgb(1);
    s.id=Aqua;s.rough=rough;s.front=true;
    float3 v=make_float3(sqrtf(1.f-cosine*cosine),0.f,cosine);
    constexpr int n=65536;
    double reflect=0,transmit=0,diffuse=0,energy=0,flux=0;
    for(int i=0;i<n;++i){
        Sampler sam={842735u,(u32)i,0};
        float choose=sam.one();
        auto slope=sam.pair();
        Scatter b=inclusion(s,v,choose,slope,sam.pair());
        reflect+=!b.transmit && !b.diffuse; transmit+=b.transmit; diffuse+=b.diffuse;
        energy+=b.weight.x;flux+=b.weight.x*(b.transmit?1.08*1.08:1.);
    }
    out[0]=reflect/n;out[1]=transmit/n;out[2]=diffuse/n;
    out[3]=energy/n;out[4]=flux/n;
    auto straight=make_float2(0,0);
    Scatter a=inclusion(s,v,.1f,straight,straight);
    // The shader face-forwards both normals against the incoming ray.
    // Back-face orientation changes eta even though ng stays positive.
    s.front=false;
    Scatter b=inclusion(s,-a.dir,.1f,straight,straight);
    out[5]=sqrtf(dot(v+b.dir,v+b.dir));
    out[6]=a.weight.x*b.weight.x;
    Scatter total=inclusion(s,make_float3(.979795897f,0,.2f),.5f,straight,straight);
    out[7]=(!total.diffuse&&!total.transmit&&total.dir.z>0.f);
}


// Test the same hue limiter and the conditional expectation of the
// reflected emitter term at multiple angles, including a glancing view.
extern "C" void rg_light_control(float cosine,double* stats){
    Surface s={};
    s.ng=make_float3(0,0,1);s.axis=basis(s.ng);
    s.front=true;s.rough=.016f;s.color=rgb(1);s.id=Glass;
    float3 wo=make_float3(sqrtf(1.f-cosine*cosine),0.f,cosine);
    float3 input=make_float3(1.f,6.f,24.f);
    float3 result=indirectLimit(input);
    stats[0]=result.x+result.y+result.z;
    stats[1]=result.z/result.y;
    stats[2]=indirectLimit(rgb(3.9f)).y;
    double stochastic=0,split=0;
    constexpr int n=262144;
    for(int i=0;i<n;++i){
        float reflectance;
        auto scatter=glassBranch(s,wo,(i+.5f)/n,reflectance);
        // Distinct direct and indirect reflection, plus a transmitted signal.
        stochastic+=scatter.transmit?.2:1.75+.3;
        split+=1.75*reflectance+(scatter.transmit?.2:.3);
    }
    stats[3]=stochastic/n;stats[4]=split/n;
}

// Measured UVs from a flat Blender card. Return two generations of the
// shader, holding the scan input, coordinate system and pitch constant.
extern "C" void rg_stock_check(unsigned id,const float* measurements,float* out){
    float2 uv=make_float2(measurements[0],measurements[1]);
    float3 position=make_float3(measurements[2],measurements[3],0.f);
    float pitch=measurements[4];
    constexpr float step=.1f*.125f/128.f;
    float3 a=unit(make_float3(1,-1,0)),b=unit(make_float3(1,1,0));
    float3 raw=make_float3(linear(measurements[5]),linear(measurements[6]),linear(measurements[7]));
    for(int variant=0;variant<2;variant++){
        float rough=.5f;
        float3 n=make_float3(0,0,1);
        float3 c=tint(id,rough);
        if(id<=End){
            c=variant?stain<true>(id,uv,raw):stain<false>(id,uv,raw);
            float3 map=make_float3(measurements[8],measurements[9],measurements[10]);
            n=unit(lerp3(n,unit(map*2.f-rgb(1.f)),.87f));
            rough=.17f+.48f*measurements[11];
        } else if(metal(id)){
            float fine;
            if(variant){
                fine=polish(uv);
                float ca=polish(make_float2(uv.x+a.x*step*pitch,uv.y+a.y*step*pitch));
                float cb=polish(make_float2(uv.x+b.x*step*pitch,uv.y+b.y*step*pitch));
                n=heightNormal(n,a,b,step,fine,ca,cb,.000006f,.22f);
            } else {
                fine=.7f*noise(39.f*uv.x,2250.f*uv.y)+.3f*noise(78.f*uv.x,4500.f*uv.y);
                n=unit(n+make_float3(0,(fine-.5f)*.006f,0));
            }
            rough=(id==BrassRim?.031f:.055f)+.172f*fine;
        } else if(variant) {
            float field=pores(position,id);
            rough+=.24f*(field-.5f);
            float ca=pores(position+a*step,id),cb=pores(position+b*step,id);
            n=heightNormal(n,a,b,step,field,ca,cb,id==Plaster?.00026f:.000018f,.28f);
        } else {
            float3 p=position*(id==Plaster?478.f:1204.f);
            float px=noise(p.x+p.z,p.y),py=noise(p.y+p.z,p.x+117.f);
            rough+=.12f*(px+py-1.f);
            n=unit(n+make_float3(px-.5f,py-.5f,0)*(id==Plaster?.06f:.012f));
        }
        out[0]=c.x; out[1]=c.y; out[2]=c.z; out[3]=rough;
        out[4]=n.x; out[5]=n.y; out[6]=n.z;
        out+=7;
    }
}


extern "C" float rg_shutter(float u){return shutterTime(u);}
extern "C" float rg_pixel(float u,const float* table){return pixelSample(u,table);}
extern "C" void rg_aperture(unsigned seed, unsigned index,float* point){
    Sampler draw{seed,index,0};
    float2 uv=aperture(draw.pair());
    point[0]=uv.x;
    point[1]=uv.y;
}

// Separate the measured edge of a known plane from the rest of traversal.
// Camera and shutter sampling are identical to the device implementation.
// Six rows sample the flat part of the target, away from its top and bottom.
extern "C" void rg_sensor(const Lens* lenses,const float3* centers,const float* table,
                          u32 row,float width,float height,int original,double* values) {
    static_assert(sizeof(Lens)==64 && sizeof(float3)==12 && KEYS==9);
    constexpr u32 n=1024;
    for(u32 x=192;x<320;x++){
        u32 hits=0;
        for(u32 y=row-3;y<row+3;y++){
            u32 seed=hash32((512*y+x)^hash32(17));
            for(u32 k=0;k<n;k++){
                Sampler sam{seed,k,0};
                float time=original?sam.one():shutterTime(sam.one());
                Basis view{};
                Ray r=lensRay(lenses,512,288,table,x,y,sam,time,view);
                float t=time*(KEYS-1);
                int i=int(t);
                float3 p=lerp3(centers[i],centers[i+1],t-i);
                float3 delta=r.origin+r.dir*((p.z-r.origin.z)/r.dir.z)-p;
                hits+=2.f*std::fabs(delta.x)<width && 2.f*std::fabs(delta.y)<height;
            }
        }
        values[x-192]=double(hits)/(6*n);
    }
}


extern "C" void rg_sample_grid(const Lens* lenses,const float3* centers,const float* table,
                                u32 row,float width,float height,u32 bits,u32 shift,
                                u32 salt,u32 cap,u32 joint,float* result) {
    for(u32 y=row-3;y<row+3;y++)for(u32 x=192;x<320;x++){
        PixelNet net=pixels(x,y,512*y+x,salt,bits,shift);
        u32 hits=0;
        for(u32 n=0;n<cap;n++){
            Sampler sam=net.draw(n);
            float time=shutterTime(joint?coupledTime(sam):sam.one());
            Basis view{};
            Ray r=lensRay(lenses,512,288,table,x,y,sam,time,view);
            float t=time*(KEYS-1);
            int i=int(t);
            float3 p=lerp3(centers[i],centers[i+1],t-i);
            float3 delta=r.origin+r.dir*((p.z-r.origin.z)/r.dir.z)-p;
            hits+=2.f*std::fabs(delta.x)<width && 2.f*std::fabs(delta.y)<height;
        }
        *result++=float(hits)/cap;
    }
}
extern "C" void rg_grid_sample(unsigned x,unsigned y,unsigned bits,unsigned shift,
                               unsigned seed,unsigned index,float* out){
    Sampler s=pixels(x,y,512*y+x,seed,bits,shift).draw(index);
    Sampler c=s;
    out[5]=coupledTime(c);
    float t=s.one();
    float2 u=s.pair();
    float2 v=s.pair();
    out[0]=t;out[1]=u.x;out[2]=u.y;out[3]=v.x;out[4]=v.y;
}

#undef __sincosf
#undef __powf
#undef __expf
#undef FN

// Unit-radiance hemisphere. Compare importance sampling to independent,
// equi-solid-angle integration, and evaluate reciprocity off the normal.
extern "C" void rg_furnace(int metalCase,float cosine,double* stats) {
    Surface s=patch(metalCase?Brass:Ivory,.54f);
    float3 v=make_float3(std::sqrt(1.f-cosine*cosine),0.f,cosine);
    Material m=material(s,v);
    float3 wo=world(s.axis,v);
    constexpr int n=256,angles=512;
    double integrated=0.,estimated=0.,reciprocity=0.;
    for(int j=0;j<n;j++){
        float z=(j+.5f)/n, r=std::sqrt(1.f-z*z);
        for(int i=0;i<angles;i++){
            float t=2.f*PI*(i+.5f)/angles;
            float3 l=make_float3(r*std::cos(t),r*std::sin(t),z);
            float a=evaluate(m,v,l).value.x;
            float b=evaluate(material(s,l),l,v).value.x;
            integrated+=a;
            reciprocity=std::fmax(reciprocity,std::fabs(a/z-b/cosine));
            Sampler sam{31u,static_cast<u32>(j*angles+i),0u};
            float choose=sam.one();
            Scatter draw=bounce(s,m,wo,choose,sam.pair());
            estimated+=draw.weight.x;
        }
    }
    stats[0]=integrated*2.*PI/(n*angles);
    stats[1]=estimated/(n*angles);
    stats[2]=reciprocity;
}

extern "C" void rg_dielectric(double* stats){
    Surface s=patch(Glass,.016f);
    constexpr int n=65536;
    unsigned reflected=0;
    for(int i=0;i<n;i++)
        reflected+=!glass(s,s.ng,(i+.5f)/n).transmit;
    const float3 oblique=make_float3(.6f,0,.8f);
    auto entering=glass(s,oblique,.99f);
    s.front=false;
    auto leaving=glass(s,make_float3(-entering.dir.x,0.f,-entering.dir.z),.99f);
    auto tir=glass(s,make_float3(.8f,0,.6f),.999f);
    stats[0]=double(reflected)/n;
    stats[1]=std::abs(entering.dir.x);
    stats[2]=entering.weight.x*leaving.weight.x;
    stats[3]=tir.transmit?0.:1.;
    stats[4]=std::abs(leaving.dir.x);
}


// Direct transmittance of a parallel plate in front of a unit emitter.
// Obtain both branch probabilities by testing the real dielectric sampler.
// The numerator includes two reciprocal interface weights. A round trip
// adds two interior reflections, up to four allowed glossy events.
extern "C" void rg_pane(double angle,double mm,double* out) {
    Surface s=patch(Glass,.016f);
    s.color=tint(Glass,s.rough);
    float z=std::cos(float(angle)*PI/180.f);
    float3 v=make_float3(std::sqrt(1.f-z*z),0,z);
    auto reflectance=[](Surface face,float3 wo) {
        float a=0,b=1;
        for(int i=0;i<24;i++) {
            float u=(a+b)*.5f;
            if(glass(face,wo,u).transmit)b=u;
            else a=u;
        }
        return double(a+b)*.5;
    };
    double enterF=reflectance(s,v);
    auto entering=glass(s,v,.999f);
    s.front=false;
    double exitF=reflectance(s,-entering.dir);
    auto leaving=glass(s,-entering.dir,.999f);
    float3 both=entering.weight*leaving.weight;
    float3 volume=absorption(float(mm*.001)/(-entering.dir.z));
    auto signal=[=](double tint,double medium) {
        double g=exitF*medium;
        return tint*medium*(1.-enterF)*(1.-exitF)*(1.+g*g+g*g*g*g);
    };
    out[0]=signal(both.x,volume.x);
    out[1]=signal(both.y,volume.y);
    out[2]=signal(both.z,volume.z);
    out[3]=enterF;
    out[4]=exitF;
    out[5]=-entering.dir.z;
}

// Cross-check the lens solver against round trips through the dielectric,
// numerical differentiation and an incident-disc integral. Angular and
// Fresnel losses are counted at both interfaces.
extern "C" void rg_ball(double* stats){
    double miss=0.,angular=0.,derivative=0.,power=0.,routed=0.;
    Surface s=patch(Glass,.016f);
    constexpr int n=512;
    for(int plane=0;plane<5;plane++){
        float z=1.02f+plane*.5f;
        float turn=turningPoint(z);
        for(int i=0;i<n;++i){
            float b=.94f*(i+.5f)/n;
            BallRay r=ballRay(b);
            float radial=ballPlane(r,z);
            bool rising=b<turn;
            auto solved=solveRay(z,radial,rising?0.f:turn,rising?turn:RIM,rising);
            miss=std::fmax(miss,std::fabs(ballPlane(solved,z)-radial));
            const float3 from=make_float3(0,0,1);
            s.front=true;
            s.ng=make_float3(b,0,r.c);
            s.axis=basis(s.ng);
            auto first=glass(s,from,.99999f);
            float3 exit=s.ng+first.dir*2.f*r.cosInside;
            s.ng=-exit;
            s.axis=basis(s.ng);
            s.front=false;
            auto last=glass(s,-first.dir,.99999f);
            angular=std::fmax(angular,std::fabs(last.dir.x+r.sinDelta)+std::fabs(last.dir.z+r.cosDelta));
            // Independent double precision reference, especially near
            // the axial focus and the two merging radial solutions.
            auto planeAt=[z](double t){
                double delta=2.*(std::asin(t)-std::asin(t/1.49));
                return (t-z*std::sin(delta))/std::cos(delta);
            };
            constexpr double eps=1.e-6;
            float diff=static_cast<float>((planeAt(b+eps)-planeAt(b-eps))/(2*eps));
            float inv=1.f/ballJacobian(r,z,radial);
            float numeric=std::fabs(radial*diff*r.cosDelta/b);
            derivative=std::fmax(derivative,std::fabs(inv-numeric)/(1.+numeric));
            power+=r.transmittance*b;
            routed+=r.transmittance*ballJacobian(r,z,radial)*r.cosDelta*std::fabs(radial*diff);
        }
    }
    stats[0]=miss;
    stats[1]=angular;
    stats[2]=derivative;
    stats[3]=routed/power;
}

extern "C" void rg_response(const float* data,int metalCase,int worldCase,double* output){
    measure_response(data,metalCase,worldCase,output,false);
}
extern "C" void rg_pigment_response(const float* data,int metalCase,int worldCase,double* output){
    measure_response(data,metalCase,worldCase,output,true);
}

// Recreate the original 612e9b2 chart from a clean checkout. Only this
// host fixture can select the old single-lobe dielectric. The production
// PTX has no historical material branch. Reuse the current GGX math.
extern "C" void rg_original_response(const float* data,int conductor,int worldCase,double* output){
    const float3 v=make_float3(data[5],data[6],data[7]);
    const float3 incoming=make_float3(data[8],data[9],data[10]);
    const float3 color=make_float3(data[0],data[1],data[2]);
    float coat=data[4],spec=.04f+.038f*coat;
    float alpha=fmaxf(.001f,sq(data[3])),aspect=conductor?.81117f:1.f;
    float3 diffuse=conductor?rgb(0):color*(1.f-.04f*coat);
    float prob=conductor?1.f:fminf(.65f,fmaxf(.09f,spec/(spec+lum(diffuse))));
    Material m={alpha/aspect,alpha*aspect,prob,conductor?color:rgb(spec),diffuse,data[3],coat};
    float3 base=diffuse*(.96f*(1.f-pow5(1.f-saturate(v.z))));
    unsigned count=worldCase?65536u:1u;
    double x=0.,y=0.,z=0.;
    for(unsigned i=0;i<count;++i){
        float3 l=incoming;
        if(worldCase){
            Sampler sam{315749u,i,0};
            bool glossy=sam.one()<prob;
            float2 u=sam.pair();
            l=glossy?reflect3(-v,visibleNormal(m,v,u)):hemisphere(u);
        }
        if(l.z<=0.f || v.z<=0.f)continue;
        float3 h=unit(l+v);
        float2 specular=lobe(m,v,l,h);
        float3 f=lerp3(m.f0,rgb(1.f),pow5(1.f-saturate(.5f*dot(v+l,h))));
        float diff=l.z*INV_PI;
        float3 c=f*specular.x+base*(diff*(1.05f*(1.f-pow5(1.f-saturate(l.z)))));
        if(worldCase)c=c/fmaxf(mix(diff,specular.y,prob),1e-15f);
        x+=c.x; y+=c.y; z+=c.z;
    }
    output[0]=x/count; output[1]=y/count; output[2]=z/count;
}

// Controlled detector for area-light sampling. The same 3 panels are used
// in both rooms. Geometry is unobstructed, or one synthetic occluder. Each
// run reports a unit-albedo Lambertian response, excluding sky and sun.
static inline double panelResponse(Panel a,float3 relative,float3 n,float x,float y,bool blocked){
    float3 delta=relative+a.x*x+a.y*y;
    float d2=dot(delta,delta);
    if(blocked && delta.x>.22f*delta.y && delta.z>-.45f*delta.y)return 0.;
    return lum(a.le)*INV_PI*fmaxf(0.f,dot(delta,n))*fmaxf(0.f,-dot(delta,a.normal))/(d2*d2);
}
extern "C" double rg_panel_reference(int room,const float *p,int steps){
    float3 pos=make_float3(p[0],p[1],p[2]);
    float3 n=unit(make_float3(p[3],p[4],p[5]));
    double sum=0.;
    for(int k=0;k<3;k++){
        Panel a=panel(k,room!=0);
        double total=0.;
        for(int i=0;i<steps;i++){
            float x=((i+.5f)/steps-.5f)*a.width;
            for(int j=0;j<steps;j++){
                float y=((j+.5f)/steps-.5f)*a.height;
                total+=panelResponse(a,a.center-pos,n,x,y,p[6]!=0.f);
            }
        }
        sum+=total*a.width*a.height/(steps*steps);
    }
    return sum;
}
extern "C" double rg_panel_draw(int room,const float *p,unsigned seed,int count,
                                int mode,double *values){
    float3 pos=make_float3(p[0],p[1],p[2]);
    float3 n=unit(make_float3(p[3],p[4],p[5]));
    double worst=0.;
    for(int i=0;i<count;i++){
        Sampler sam={hash32(seed),unsigned(i),4};
        float choice=sam.one();
        float2 uv=sam.pair();
        float3 chances=mode&16?facingChances(pos,n,room!=0):panelChances(pos,room!=0);
        if(mode&32)chances=lerp3(chances,panelChances(pos,room!=0),.5f);
        int k=(mode&8)?choosePanel(chances,uv.x):
              (mode&1)?packedPanel(uv.x):choice<.55f?0:choice<.75f?1:2;
        Panel a=panel(k,room!=0);
        if(mode&8)a.probability=panelChance(chances,k);
        float3 relative=a.center-pos;
        LightPoint point={(uv.x-.5f)*a.width,(uv.y-.5f)*a.height,1.f/(a.width*a.height)};
        if(mode&6){
            point=(mode&4)?sphericalRectangle<true>(a,relative,uv):panelWarp<true>(a,relative,uv);
            float3 loc=a.x*point.x+a.y*point.y;
            float2 back=make_float2(dot(loc,a.x),dot(loc,a.y));
            float pdf=(mode&4)?sphericalRectangle<false>(a,relative,back).pdf:
                              panelWarp<false>(a,relative,back).pdf;
            worst=fmax(worst,fabs(double(pdf/point.pdf)-1.));
        }
        if(!(point.pdf>0.f && fabsf(point.x)<=a.width*.50001f && fabsf(point.y)<=a.height*.50001f))
            return 1.;
        values[i]=panelResponse(a,relative,n,point.x,point.y,p[6]!=0.f)/(a.probability*point.pdf);
    }
    return worst;
}
}
