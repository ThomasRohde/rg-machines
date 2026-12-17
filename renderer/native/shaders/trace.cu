#ifdef RG_FLOW
#include "flow.h"
#elif defined(RG_SOLAR)
#include "solar.h"
#elif defined(RG_SPATIAL)
#include "surface.h"
#include "spatial.h"
#else
#ifdef RG_CLOSED
#define RG_BALANCE 1
#endif
#ifdef RG_BALANCE_GLASS
#define RG_BALANCE 1
#define RG_CONNECT 1
#endif
#if defined(RG_VIEW_ALL) || defined(RG_VIEW_GLASS)
#define RG_VIEW 1
#endif
#if defined(RG_VIEW_ALL) || defined(RG_RECIPROCAL_ALL)
#define RG_CONNECT_ALL 1
#endif
#if defined(RG_VIEW_GLASS) || defined(RG_RECIPROCAL_GLASS)
#define RG_CONNECT 1
#endif
// The glass controls retain the original independent emitter split,
// except for the explicit unsplit variance measurement.
#ifdef RG_BALANCE_ALL
#define RG_BALANCE 1
#define RG_CONNECT_ALL 1
#endif
#ifdef RG_CONNECT_ALL
#define RG_CONNECT 1
#define RG_WIDEN 1
#endif
#ifdef RG_CONNECT
#define RG_CONNECTION 1
#define RG_GLASS_FILTER 1
#endif
#if defined(RG_UNSPLIT) || defined(RG_BALANCE) || defined(RG_MIXED)
#define RG_MICROGLASS 1
#endif
#ifdef RG_BALANCE
#define RG_VIEW 1
#endif
// Compile-cost variants for the second performance screen. Specialize
// rather than carrying all transport options through every bounce.
// The physical shell and two regularization trials share the same
// continuous dielectric. Only the continuation roughness rule changes.
#if defined(RG_FINISH_QUEUE) || defined(RG_STUDIO_QUEUE) || defined(RG_QUICK_QUEUE)
#define RG_PIGMENT_QUEUE 1
#endif
#if defined(RG_FINISH_QUEUE) || defined(RG_STUDIO_QUEUE)
#define RG_FINE 1
#endif
#if defined(RG_REGULARIZED) || defined(RG_STUDIO_QUEUE)
#define RG_WIDEN 1
#endif
#if defined(RG_GLASS_FILTER) || defined(RG_QUICK_QUEUE) || defined(RG_WIDEN)
#define RG_WIDEN_GLASS 1
#endif
#if defined(RG_MICROGLASS) || defined(RG_WIDEN_GLASS) || defined(RG_FINISH_QUEUE)
#define RG_SHELL 1
#if defined(RG_RECIPROCAL_ALL) || defined(RG_RECIPROCAL_GLASS)
#define RG_LAYERED 1
#elif !defined(RG_VIEW)
#define RG_PIGMENT 1
#endif
#endif
#if defined(RG_PIGMENT_FINE)
#define RG_PIGMENT 1
#define RG_FINE 1
#endif
#if defined(RG_PIGMENT_CACHE)
#define RG_PIGMENT 1
#define RG_IRRADIANCE 1
#endif
#if defined(RG_PIGMENT_PRIORITY) || defined(RG_PIGMENT_QUEUE) || defined(RG_PIGMENT_IMPACT) || defined(RG_PIGMENT_EARLY)
#define RG_PIGMENT 1
#define RG_PRIORITY 1
#endif
#ifdef RG_PIGMENT_QUEUE
#define RG_COMPACT 1
#endif
#if defined(RG_SHADOW) || defined(RG_PIGMENT) || defined(RG_VIEW)
#define RG_LAYERED 1
#endif
#if defined(RG_LAYERED) || defined(RG_PRIORITY) || defined(RG_FINE) || defined(RG_LEAN)
#define RG_INLAY 1
#define RG_LIMITS 1
#define RG_METAL 1
#define RG_REFLECT 1
#define RG_ROULETTE 1
#endif
#ifdef RG_FINE
#define RG_DETAIL 1
#define RG_PACKED 1
#endif
#if defined(RG_PRIORITY) || defined(RG_LEAN)
#define RG_ALLOCATION 1
#endif
#ifdef RG_LEAN
#define RG_SINGLE 1
#endif
#ifdef RG_EARLY_SER
#define RG_ROULETTE 1
#endif
#ifdef RG_OPTICS
#define RG_INLAY 1
#define RG_GUIDES 1
#endif
#include "irradiance.h"
#ifdef RG_INLAY
#include "inclusion.h"
#endif
#ifdef RG_SHELL
#include "microglass.h"
#endif

#ifdef RG_ALLOCATION
#include "budget.h"
#ifdef RG_FOOTPRINT
#define RG_CACHED_BUDGET 1
#include "footprint.h"
#endif
// The footprint classification costs one pinhole query per pixel.
// Defocus, motion and reflection are sampled with the same physical
// camera and light transport for all material classes.
FN u32 primaryMaterial(u32 x,u32 y){
    const Lens &l=params.lens[KEYS/2];
    float u=((2.f*x+1.f)/params.width-1.f)*l.halfWidth;
    float v=(1.f-(2.f*y+1.f)/params.height)*l.halfHeight;
    Hit hit=trace({l.eye,unit(l.forward+l.right*u+l.up*v)},.5f,CAMERA);
    if(hit.instance==MISS)return Sky;
    return params.meshes[hit.instance].tri[hit.primitive].w&255u;
}
#endif

struct Sample { float3 radiance, albedo, normal; };

FN float3 materialID(u32 id) {
    u32 h=hash32(id+1);
    return make_float3(float(h&255),float((h>>8)&255),float((h>>16)&255))/255.f;
}
FN float3 limitEnergy(float3 color,float limit){
    // Luminance-preserving hue under a path-energy bound.
    return color*fminf(1.f,limit/fmaxf(1e-8f,lum(color)));
}
FN Sample integrate(u32 x,u32 y,Sampler sam,bool baking,const Record &site,bool &used,bool splitSolar,bool protect){
    float time=params.shutter?shutterTime(params.joint?coupledTime(sam):sam.one()):.5f;
    if(baking)time=.5f;
    Basis view={};
    Ray ray=baking?irradianceRay(site,sam):cameraRay(x,y,sam,time,view);
    float3 throughput=rgb(1),sum=rgb(0),albedo=rgb(0),normal=rgb(0);
    if(baking)throughput=rgb(diffuseEntry(site.rough,site.coat,dot(ray.dir,site.normal)));
    float previousPdf=0.f,distance=0.f;
    int diffuse=baking?1:0,glossy=0,crossings=0,transparent=0;
    bool interior=false,concentrated=false;
    bool sampleSun=true;
#ifdef RG_SHELL
    float floorAlpha=0.f;
#endif
#ifdef RG_REFLECT
    bool resolved=false;
#endif
#ifdef RG_GUIDES
    // A guide can follow a delta event until the first non-delta
    // material. Accumulate a Fresnel mixture across samples without
    // including eta^2, which transports radiance, not reflectance.
    bool follow=false;
#endif
    // Keep the entire walk at the same absolute shutter time.
#ifdef RG_DEEP
    constexpr bool shorter=false;
#else
    const bool shorter=params.production;
#endif
    for(int depth=baking?1:0;depth<=10;depth++){
        Hit hit=trace(ray,time,depth==0?CAMERA:BOUNCE);
        if(interior) {
            float3 attenuation=absorption(hit.t);
            throughput=throughput*attenuation;
#ifdef RG_GUIDES
            if(follow)albedo=albedo*attenuation;
#endif
        }
        if(depth>0){
            // The camera path evaluates all direct panel and sun illumination
            // afresh. A baked first segment contributes only bounced light
            // or ambient environment, even if it passes through a panel.
            float3 emission=baking && depth==1 ?
                (hit.instance==MISS?sky():rgb(0)):emitted(ray,hit,previousPdf,depth>2&&concentrated&&!interior,sampleSun);
            float3 e=throughput*emission;
#ifdef RG_REFLECT
            if(resolved && depth==1)e=rgb(0);
#endif
#ifdef RG_LIMITS
            sum=sum+(depth>1?indirectLimit(e):e);
#else
            sum=sum+limitEnergy(e,diffuse>0?4.f:128.f);
#endif
        }
        if(hit.instance==MISS) {
            if(depth==0){sum=sum+throughput*sky();albedo=albedo+throughput*sky();}
#ifdef RG_GUIDES
            if(follow)albedo=albedo*sky();
#endif
            break;
        }
#ifdef RG_REGROUP
        // Group the live paths by finish a second time before shading.
        if(depth>0) {
            u32 finish=params.meshes[hit.instance].tri[hit.primitive].w&255u;
            optixReorder(finish<=End?0u:metal(finish)?1u:finish==Glass?2u:3u,2u);
        }
#endif
#ifdef RG_RELIEF
        // Preserve the material field and its micro-roughness everywhere.
        // Test removing only the height derivative on diffuse continuations.
        Surface s=shade(ray,hit,time,distance,diffuse==0);
#else
        Surface s=shade(ray,hit,time,distance);
#endif
        distance+=hit.t;
        // Two thin luminous walls surround a hotter core. Integrate both
        // crossings directly so the core stays stable on small flames.
        if(s.id==Flame){
            if(++transparent>32)break;
            sum=sum+throughput*s.color*(.45f*1.75f);
            if(depth==0)albedo=albedo+throughput*s.color*.45f;
            throughput=throughput*.55f;
            ray.origin=offsetPoint(s,ray.dir);
            depth--;
            continue;
        }
        if(s.id==Smoke||s.id==Glow){
            const float alpha=s.id==Smoke?.32f:.169f;
            if(!s.front || sam.one()>=alpha){
                if(++transparent>32)break;
                ray.origin=offsetPoint(s,ray.dir);
                depth--;
                continue;
            }
        }
        if(depth==0) {
            normal=local(view,s.axis.n);
            albedo=saturate3(albedo+throughput*s.color);
            if(params.diagnostic>0 && params.diagnostic<Variance){
                float3 d=params.diagnostic==MaterialID?materialID(s.id):
                    params.diagnostic==Normal?normal*.5f+rgb(.5f):
                    params.diagnostic==Depth?rgb(1.f/(1.f+hit.t)):pow3(albedo,.45455f);
                return {d,albedo,normal};
            }
        }
#ifdef RG_GUIDES
        if(depth==0 && (s.id==Glass || s.id==Acrylic || s.id==Ice || s.id==Water)){follow=true;albedo=rgb(1);}
        if(follow && s.id!=Glass && s.id!=Acrylic && s.id!=Ice && s.id!=Water) {
            albedo=albedo*saturate3(s.color);
            follow=false;
        }
#endif
        if(s.id==Sky){sum=sum+throughput*s.color*5.f;break;}
        if(s.id==Filament || s.id==Reflector){
            u32 binding=params.meshes[hit.instance].tri[hit.primitive].w;
            float3 power=params.lamps[(binding>>8)&511u].power;
            if(max3(power)>0.f){
                float gain=float(binding>>17)*(s.id==Reflector?1.f/1024.f:1.f);
                sum=sum+throughput*power*gain;
                break;
            }
        }
        if(s.id==Core||s.id==Ember||s.id==Glow){
            float brightness=s.id==Core?4.f:s.id==Glow?2.f:1.75f;
            sum=sum+throughput*s.color*brightness;
            break;
        }
        float3 wo=-ray.dir;
        Scatter next;
#ifdef RG_CAUSTICS
        const bool insideBefore=interior;
#endif
        if(s.id==Acrylic || s.id==Ice || s.id==Water){
            // Closed dielectric shells have a reciprocal index on exit.
            // Inward-facing bubble walls enclose air in the clear ice.
            next=glass(s,wo,sam.one());
#ifdef RG_GUIDES
            if(follow && next.transmit)albedo=albedo*interfaceTint(s.color);
#endif
        }else if(s.id==Glass) {
#ifdef RG_REFLECT
            float reflectance;
#ifdef RG_SHELL
            // Do not change the sample dimensions of paths behind the glass.
            Sampler slope=sam;
            slope.dim+=96;
            float shellAlpha=glassLobe(floorAlpha);
            GlassEvent event=roughGlass(s,wo,sam.one(),slope.pair(),shellAlpha);
            next=event.path;
            reflectance=event.directWeight;
#ifdef RG_CONNECTION
            // After a diffuse encounter an indirect glass lobe can be
            // broad. Connect it to light explicitly. The unregularized
            // shell is much narrower than a pixel and stays BSDF-only.
            // Keep the sample sequence on the rest of the path intact.
            if(shellAlpha>.01f) {
                Sampler lamp=sam;
                lamp.dim+=160u+8u*depth;
                Material pane={};
                pane.ax=pane.ay=fmaxf(sq(s.rough),shellAlpha);
                float3 source=direct(s,pane,wo,time,lamp,false,false,concentrated,protect);
                sum=sum+indirectLimit(throughput*source);
                if(next.transmit!=s.front)
                    next.pdf=glassDensity(s,pane,local(s.axis,wo),local(s.axis,next.dir)).pdf;
            }
#endif
#else
            next=glassBranch(s,wo,sam.one(),reflectance);
#endif
            // Integrate the direct part of the reflected Fresnel branch
            // every time the primary ray hits the ball. Scene reflections
            // continue stochastically, with this segment's emitter estimate
            // disabled on reflection. Refraction still sees every emitter.
#ifndef RG_UNSPLIT
            if(depth==0 && s.front) {
#ifdef RG_SHELL
                float3 d=event.mirror;
#else
                float3 d=glass(s,wo,0.f).dir;
#endif
                Ray r={offsetPoint(s,d),d};
                Hit obstacle=trace(r,time,BOUNCE);
                float3 specular=emitted(r,obstacle,0.f,splitSolar);
#ifndef RG_LIMITS
                specular=limitEnergy(specular,128.f);
#endif
                sum=sum+specular*reflectance;
                resolved=!next.transmit;
            }
#else
            (void)reflectance;
#endif
#else
            next=glass(s,wo,sam.one());
#endif
            if(next.transmit) {
                interior=s.front;
#ifdef RG_GUIDES
                if(follow)albedo=albedo*interfaceTint(s.color);
#endif
            }
#ifdef RG_INLAY
        }else if(interior && (s.id==Cobalt || s.id==Aqua)){
            float choose=sam.one();
            float2 slope=sam.pair();
#ifdef RG_WIDEN_GLASS
            s.rough=fmaxf(s.rough,sqrtf(glassLobe(floorAlpha)));
#endif
            next=inclusion(s,wo,choose,slope,sam.pair());
#endif
        }else{
#if defined(RG_WIDEN) && !defined(RG_VIEW)
            if(!metal(s.id))s.rough=fmaxf(s.rough,sqrtf(floorAlpha));
#endif
            Material m=material(s,local(s.axis,wo));
#ifdef RG_WIDEN
            m.ax=fmaxf(m.ax,floorAlpha);
            m.ay=fmaxf(m.ay,floorAlpha);
            m.minimum=floorAlpha;
#endif
            bool cached=false;
#ifdef RG_IRRADIANCE
            float3 indirect;
            if(depth==0 && lookup(s,hit.instance,indirect)){
                cached=true;
                used=true;
                sum=sum+throughput*m.diffuse*indirect;
            }
#endif
            float3 lighting=throughput*direct(s,m,wo,time,sam,cached,depth==0,concentrated,protect);
            if(params.lampCount)lighting=lighting+throughput*practical(s,m,wo,time);
#ifdef RG_LIMITS
            sum=sum+(depth>0?indirectLimit(lighting):lighting);
#else
            sum=sum+(depth>0?limitEnergy(lighting,4.f):limitEnergy(lighting,128.f));
#endif
            float choose=sam.one();
            float2 uv=sam.pair();
            next=cached?glossyOnly(s,m,wo,choose,uv):bounce(s,m,wo,choose,uv);
        }
#ifdef RG_CAUSTICS
        // Suppress a second sun estimate only on the same path class as
        // the analytic solution. A reflection or a second ball cancels it.
        // On a refractive exit the next segment may hit the sun directly.
        // Keep a disjoint estimator for paths outside the lens model.
        concentrated=followFocus(concentrated,depth,s,insideBefore,
                                 next,sampleSun);
#endif
        throughput=throughput*next.weight;
        if(max3(throughput)<1e-6f)break;
        if(next.transmit){
            if(++crossings>8)break;
        }else if(next.diffuse){
            if(++diffuse>(shorter?2:3))break;
        }else if(++glossy>(shorter?3:4))break;
#ifdef RG_FIRST_RR
        // Use an independent variate to leave subsequent proposals and
        // the later roulette decisions on their original dimensions.
        if(depth==0 && !interior){
            Sampler first=sam;
            first.dim+=480u;
            float p=fminf(1.f,sqrtf(max3(throughput)));
            if(first.one()>p)break;
            throughput=throughput/p;
        }
#endif
#ifdef RG_PIGMENT_EARLY
        if(!interior){
            float p=fminf(1.f,sqrtf(max3(throughput)));
#elif defined(RG_LINEAR_RR)
        // Keep the first continuation and the entire interior path.
        // Test a lower survival probability with the same compensation.
        if(depth>=1 && !interior){
            float p=fminf(1.f,max3(throughput));
#elif defined(RG_ROULETTE)
        if(depth>=1 && !interior){
            float p=fminf(1.f,sqrtf(max3(throughput)));
#else
        if(depth>=3 && !interior){
            float p=fminf(.95f,fmaxf(.10f,sqrtf(max3(throughput))));
#endif
            if(sam.one()>p)break;
            throughput=throughput/p;
        }
#ifdef RG_WIDEN_GLASS
        floorAlpha=broaden(floorAlpha,next,dot(s.axis.n,next.dir));
#endif
        previousPdf=next.pdf;
#ifdef RG_PANEL_GLASS
        sampleSun=!(s.id==Glass && !s.front && next.transmit);
#endif
#ifdef RG_SINGLE
        if(depth>0)previousPdf*=2.f;
#endif
        ray={offsetPoint(s,next.dir),next.dir};
    }
    return {sum,albedo,normal};
}


// Independent visibility control against the CPU pinhole rasterizer.
// R is material + 1 and GB encode the one-based instance, little endian.
// Trace through the actual IAS at a known shutter key with no pixel jitter.
FN void identify(u32 index,u32 x,u32 y){
    int key=params.diagnostic==Early?1:params.diagnostic==Late?7:KEYS/2;
    const Lens &l=params.lens[key];
    float u=((2.f*x+1.f)/params.width-1.f)*l.halfWidth;
    float v=(1.f-(2.f*y+1.f)/params.height)*l.halfHeight;
    Hit hit=trace({l.eye,unit(l.forward+l.right*u+l.up*v)},float(key)/(KEYS-1),CAMERA);
    float3 data=rgb(0);
    if(hit.instance!=MISS){
        u32 mat=params.meshes[hit.instance].tri[hit.primitive].w&255u;
        u32 one=hit.instance+1;
        data=make_float3(float(mat+1),float(one&255),float(one>>8))/255.f;
    }
    params.color[index]=data;
    params.counts[index]=1;
}

extern "C" __global__ void __raygen__path(){
    uint3 coord=optixGetLaunchIndex();
    u32 x=coord.x,y=coord.y+params.firstY;
    u32 index=y*params.width+x;
#ifdef RG_COMPACT
    // A continuation launch is one-dimensional and contains only pixels
    // still estimating their integral. The list stores absolute indices.
    const Pass &pass=params.pass;
    if(pass.start!=0) {
        index=pass.active[coord.x];
        y=index/params.width;
        x=index-y*params.width;
    }
    const u32 offset=index-params.firstY*params.width;
#endif
    if(params.diagnostic>=Visibility){identify(index,x,y);return;}
    Record site={};
    bool baking=false,used=false;
#ifdef RG_IRRADIANCE
    baking=params.history.build!=0;
    if(baking) {
        index=y*params.history.width+x;
        site=locate(x,y);
        if(site.key==MISS) {
            params.history.grids[0].records[index]=site;
            return;
        }
    }
#endif
    PixelNet net=pixels(x,y,index,params.seed,params.tileShift?3u:0u,params.tileShift);
    float3 beauty=rgb(0),albedo=rgb(0),normal=rgb(0);
    float mean=0.f,m2=0.f;
    u32 n=0;
#ifdef RG_COMPACT
    if(pass.start!=0) {
        n=pass.start;
        beauty=params.color[index];
        albedo=params.albedo[index];
        normal=params.normal[index];
        float2 t=pass.moments[offset];
        mean=t.x; m2=t.y;
    }
#endif
    u32 minimum=params.production?8u:16u;
    u32 mark=0;
#ifdef RG_FOOTPRINT
    u32 budget=params.samples;
    if(params.adaptive==1u) {
        if(pass.start==0) {
            bool glass;
            budget=opticalBudget(x,y,params.samples,glass);
            if(glass && params.solar && params.diagnostic==Beauty)mark=SOLAR_PIXEL;
        }else{
            u32 cached=params.counts[index];
            mark=cached&SOLAR_PIXEL;
            budget=cached&~SOLAR_PIXEL;
        }
    }
#elif defined(RG_CACHED_BUDGET)
    // A compacted continuation uses the same pinhole classification as
    // the initial dispatch. Counts is otherwise untouched until completion.
    const u32 budget=params.adaptive!=1u?params.samples:
        pass.start==0?focusBudget(primaryMaterial(x,y),params.samples):params.counts[index];
#elif defined(RG_ALLOCATION)
    // A fixed-budget test must disable *both* adaptive stopping and
    // material allocation, even with a priority-aware delivery kernel.
    const u32 budget=params.adaptive==1u?focusBudget(primaryMaterial(x,y),params.samples):params.samples;
#else
    const u32 budget=params.samples;
#endif
#ifdef RG_OPTICAL_FLOOR
    // No early exit at mixed metal or glass. Allocation was determined
    // independently of the light estimates and does not exceed the cap.
    if(params.adaptive==1u && budget*4u>=params.samples*3u)
        minimum=budget;
#elif defined(RG_EDGE_FLOOR)
    // A pinhole or lens probe on glass or mixed metal is independent of
    // the path sequence. Keep at least half the assigned samples on these
    // high-variance paths, even when the first samples are dark.
    if(params.adaptive==1u && budget*4u>=params.samples*3u && (budget+1u)/2u>minimum)
        minimum=(budget+1u)/2u;
#endif
    // Spend two visibility rays on the entire path of each protected
    // pixel, including reflection and any transmission through the ball.
    // The classification uses the cap, independent of the path samples.
#ifdef RG_PROTECT
    bool protect=budget*2u>=params.samples;
#elif defined(RG_PROTECT_HARD)
    bool protect=budget==params.samples;
#else
    constexpr bool protect=false;
#endif
    while(n<budget) {
        bool reused=false;
        Sample sample=integrate(x,y,net.draw(n),baking,site,reused,mark!=0,protect);
        if(n==0)used=reused;
        beauty=beauty+sample.radiance;
        albedo=albedo+sample.albedo;
        normal=normal+sample.normal;
        ++n;
        float value=sqrtf(fmaxf(lum(sample.radiance),0.f));
        float delta=value-mean;
        mean+=delta/float(n);
        m2+=delta*(value-mean);
        if(!baking && params.adaptive && n>=minimum && (n&7u)==0){
            float tolerance=params.threshold*(.25f+mean);
            if(m2<=sq(tolerance)*float(n*(n-1)))break;
        }
#ifdef RG_COMPACT
        if(n==pass.end && n<budget) {
            // Save unnormalised accumulators without changing the order of
            // any pixel's samples. Each ray generator appends at most once.
            params.color[index]=beauty;
            params.albedo[index]=albedo;
            params.normal[index]=normal;
            pass.moments[offset]=make_float2(mean,m2);
#ifdef RG_CACHED_BUDGET
            params.counts[index]=static_cast<unsigned short>(budget|mark);
#endif
            pass.next[atomicAdd(pass.size,1u)]=index;
            return;
        }
#endif
    }
    float inv=1.f/n;
    if(baking) {
        site.irradiance=beauty*inv;
        params.history.grids[0].records[index]=site;
        return;
    }
    params.color[index]=params.diagnostic==Variance?rgb(float(n)/params.samples):beauty*inv;
    params.albedo[index]=albedo*inv;
#ifdef RG_GUIDES
    params.normal[index]=normal*inv;
#else
    params.normal[index]=unit(normal);
#endif
    params.counts[index]=static_cast<unsigned short>(n|mark|(used?0x8000:0));
}
#endif
