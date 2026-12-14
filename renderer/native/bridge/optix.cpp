// OptiX's public host API is a C++ function table. Keep its versioned structs
// here. Allocation, ownership, scheduling, motion records and scene data are Rust.
#include <cuda.h>
#include <optix.h>
#include <optix_function_table_definition.h>
#include <optix_stubs.h>
#include <optix_stack_size.h>
#include <algorithm>
#include <cstddef>
#include <cstdio>
static_assert(OPTIX_VERSION == 90000 && sizeof(CUdeviceptr) == 8);
static_assert(sizeof(OptixInstance)==80 && offsetof(OptixInstance,traversableHandle)==64);
static_assert(sizeof(OptixSRTData)==64 && offsetof(OptixSRTMotionTransform,srtData)==32);
static_assert(OPTIX_TRANSFORM_BYTE_ALIGNMENT==64 && OPTIX_SBT_RECORD_HEADER_SIZE==32);

namespace net {
#include "../shaders/net.h"
}
// CPU-only statistical tests of shader sampling. Does not initialize a GPU.
extern "C" void rg_sample(unsigned int pixel,unsigned int index,float* out) {
    net::Sampler sampler{pixel,index,0};
    auto pair=sampler.pair();
    out[0]=pair.x;out[1]=pair.y;out[2]=sampler.one();
}

namespace {
using Error = const char*;
thread_local char failure[8192];
Error error(const char* operation, OptixResult code, const char* log="") {
    std::snprintf(failure,sizeof(failure),"%s: %s (%d) %.7200s", operation,
        optixGetErrorName(code),int(code),log);
    return failure;
}
void logMessage(unsigned int level, const char* tag, const char* msg, void*) {
    if(level<=2) std::fprintf(stderr,"OptiX [%s] %s\n",tag,msg);
}
#define CHECK(x) do { auto code=(x); if(code!=OPTIX_SUCCESS) return error(#x,code); } while(0)
#define COMPILE(x) do { len=sizeof(log); log[0]=0; auto code=(x); if(code!=OPTIX_SUCCESS) return error(#x,code,log); } while(0)
struct Modules {
    OptixModule module{};
    OptixProgramGroup groups[3]{};
    ~Modules() {
        for(auto g:groups) if(g) optixProgramGroupDestroy(g);
        if(module) optixModuleDestroy(module);
    }
};
}

extern "C" {
Error rg_context(OptixDeviceContext* ctx, unsigned int* ser) {
    auto rc=optixInit();
    if(rc!=OPTIX_SUCCESS) {
        std::snprintf(failure,sizeof(failure),"OptiX 9.0 initialization failed (%d). Check NVIDIA driver R570 or later.",int(rc));
        return failure;
    }
    OptixDeviceContextOptions opts{};
    opts.logCallbackFunction=logMessage;
    opts.logCallbackLevel=2;
    CHECK(optixDeviceContextCreate(nullptr,&opts,ctx));
    unsigned int flags=0;
    rc=optixDeviceContextGetProperty(*ctx,OPTIX_DEVICE_PROPERTY_SHADER_EXECUTION_REORDERING,
                                     &flags,sizeof(flags));
    if(rc!=OPTIX_SUCCESS){
        optixDeviceContextDestroy(*ctx);
        return error("querying OptiX reordering support",rc);
    }
    *ser=(flags&OPTIX_DEVICE_PROPERTY_SHADER_EXECUTION_REORDERING_FLAG_STANDARD)!=0;
    return nullptr;
}
void rg_close(OptixDeviceContext ctx) { optixDeviceContextDestroy(ctx); }

Error rg_pipeline(OptixDeviceContext ctx, const char* ptx, size_t length, int motion, unsigned int registerLimit,
                  unsigned int* stackStats, char* summary, void* headers, OptixPipeline* result) {
    char log[7168]{}; size_t len=0;
    Modules m;
    OptixModuleCompileOptions mc{};
    mc.maxRegisterCount=int(registerLimit);
    mc.optLevel=OPTIX_COMPILE_OPTIMIZATION_LEVEL_3;
    mc.debugLevel=OPTIX_COMPILE_DEBUG_LEVEL_NONE;
    OptixPipelineCompileOptions pc{};
    pc.usesMotionBlur=motion;
    pc.traversableGraphFlags=motion ? OPTIX_TRAVERSABLE_GRAPH_FLAG_ALLOW_ANY :
                                      OPTIX_TRAVERSABLE_GRAPH_FLAG_ALLOW_SINGLE_LEVEL_INSTANCING;
    pc.numPayloadValues=5;
    pc.numAttributeValues=2;
    pc.pipelineLaunchParamsVariableName="params";
    pc.usesPrimitiveTypeFlags=static_cast<unsigned>(OPTIX_PRIMITIVE_TYPE_FLAGS_TRIANGLE);
    COMPILE(optixModuleCreate(ctx,&mc,&pc,ptx,length,log,&len,&m.module));
    OptixProgramGroupDesc g[3]{};
    g[0].kind=OPTIX_PROGRAM_GROUP_KIND_RAYGEN;
    g[0].raygen.module=m.module;
    g[0].raygen.entryFunctionName="__raygen__path";
    g[1].kind=OPTIX_PROGRAM_GROUP_KIND_MISS;
    g[1].miss.module=m.module;
    g[1].miss.entryFunctionName="__miss__open";
    g[2].kind=OPTIX_PROGRAM_GROUP_KIND_HITGROUP;
    g[2].hitgroup.moduleCH=m.module;
    g[2].hitgroup.entryFunctionNameCH="__closesthit__triangle";
    OptixProgramGroupOptions go{};
    COMPILE(optixProgramGroupCreate(ctx,g,3,&go,log,&len,m.groups));
    OptixPipelineLinkOptions link{};
    link.maxTraceDepth=1; // iterative paths with no nested trace calls
    COMPILE(optixPipelineCreate(ctx,&pc,&link,m.groups,3,log,&len,result));
    // Fixed 4 KiB diagnostic span in the Rust bridge. Some driver versions
    // return no additional text for a successful pipeline compilation.
    std::snprintf(summary,4096,"%.4095s",log);
    OptixStackSizes stack{};
    for(int i=0;i<3;i++) {
        CHECK(optixSbtRecordPackHeader(m.groups[i],static_cast<char*>(headers)+32*i));
        CHECK(optixUtilAccumulateStackSizes(m.groups[i],&stack,*result));
    }
    unsigned int trav,state,cont;
    CHECK(optixUtilComputeStackSizes(&stack,1,0,0,&trav,&state,&cont));
    CHECK(optixPipelineSetStackSize(*result,trav,state,cont,motion?3:2));
    stackStats[0]=stack.cssRG; stackStats[1]=stack.cssCH; stackStats[2]=stack.cssMS;
    stackStats[3]=trav; stackStats[4]=state; stackStats[5]=cont;
    return nullptr;
}
void rg_destroy_pipeline(OptixPipeline p) {optixPipelineDestroy(p);}

Error rg_launch(OptixPipeline p, CUdeviceptr records, CUdeviceptr params, size_t bytes,
                unsigned int w, unsigned int h) {
    OptixShaderBindingTable sbt{};
    sbt.raygenRecord=records;
    sbt.missRecordBase=records+32;
    sbt.missRecordCount=1;
    sbt.missRecordStrideInBytes=32;
    sbt.hitgroupRecordBase=records+64;
    sbt.hitgroupRecordCount=1;
    sbt.hitgroupRecordStrideInBytes=32;
    CHECK(optixLaunch(p,nullptr,params,bytes,&sbt,w,h,1));
    return nullptr;
}

Error rg_texture(CUdeviceptr data, unsigned int w, unsigned int h, unsigned int wide, CUtexObject* handle) {
    CUDA_RESOURCE_DESC res{};
    res.resType=CU_RESOURCE_TYPE_PITCH2D;
    auto& img=res.res.pitch2D;
    img.devPtr=data;
    img.format=wide?CU_AD_FORMAT_FLOAT:CU_AD_FORMAT_UNSIGNED_INT8;
    img.numChannels=4;
    img.width=w; img.height=h; img.pitchInBytes=w*(wide?16:4);
    CUDA_TEXTURE_DESC tex{};
    tex.addressMode[0]=tex.addressMode[1]=wide?CU_TR_ADDRESS_MODE_CLAMP:CU_TR_ADDRESS_MODE_WRAP;
    tex.filterMode=CU_TR_FILTER_MODE_LINEAR;
    tex.flags=CU_TRSF_NORMALIZED_COORDINATES;
    auto code=cuTexObjectCreate(handle,&res,&tex,nullptr);
    if(code!=CUDA_SUCCESS) {
        std::snprintf(failure,sizeof(failure),"Cannot create CUDA texture %ux%u (%d)",w,h,int(code));
        return failure;
    }
    return nullptr;
}
void rg_destroy_texture(CUtexObject h){cuTexObjectDestroy(h);}

Error rg_motion(OptixDeviceContext ctx, CUdeviceptr ptr, OptixTraversableHandle* out) {
    CHECK(optixConvertPointerToTraversableHandle(ctx,ptr,OPTIX_TRAVERSABLE_TYPE_SRT_MOTION_TRANSFORM,out));
    return nullptr;
}

// A null destination asks for [persistent, scratch, refit scratch] sizes.
// Triangles are indexed with a fourth word of material data per triplet.
Error rg_accel(OptixDeviceContext ctx, CUdeviceptr data, unsigned int count,
               CUdeviceptr triangles, unsigned int numTriangles, int update, size_t* sizes,
               CUdeviceptr output, CUdeviceptr scratch, OptixTraversableHandle* handle) {
    OptixBuildInput input{};
    unsigned int flags=OPTIX_GEOMETRY_FLAG_DISABLE_ANYHIT;
    OptixAccelBuildOptions opts{};
    opts.buildFlags=OPTIX_BUILD_FLAG_PREFER_FAST_TRACE;
    opts.operation=update ? OPTIX_BUILD_OPERATION_UPDATE : OPTIX_BUILD_OPERATION_BUILD;
    if(triangles) {
        input.type=OPTIX_BUILD_INPUT_TYPE_TRIANGLES;
        auto& t=input.triangleArray;
        t.vertexBuffers=&data; t.numVertices=count;
        t.vertexFormat=OPTIX_VERTEX_FORMAT_FLOAT3; t.vertexStrideInBytes=32;
        t.indexBuffer=triangles; t.numIndexTriplets=numTriangles;
        t.indexFormat=OPTIX_INDICES_FORMAT_UNSIGNED_INT3; t.indexStrideInBytes=16;
        t.flags=&flags; t.numSbtRecords=1;
    } else {
        input.type=OPTIX_BUILD_INPUT_TYPE_INSTANCES;
        input.instanceArray.instances=data; input.instanceArray.numInstances=count;
        opts.buildFlags|=OPTIX_BUILD_FLAG_ALLOW_UPDATE;
    }
    if(!output) {
        OptixAccelBufferSizes s{};
        CHECK(optixAccelComputeMemoryUsage(ctx,&opts,&input,1,&s));
        sizes[0]=s.outputSizeInBytes; sizes[1]=s.tempSizeInBytes; sizes[2]=s.tempUpdateSizeInBytes;
    } else {
        CHECK(optixAccelBuild(ctx,nullptr,&opts,&input,1,scratch,sizes[update?2:1],output,sizes[0],handle,nullptr,0));
    }
    return nullptr;
}

Error rg_denoiser(OptixDeviceContext ctx, unsigned int w, unsigned int h, size_t* sizes, OptixDenoiser* out) {
    OptixDenoiserOptions opts{};
    opts.guideAlbedo=opts.guideNormal=1;
    CHECK(optixDenoiserCreate(ctx,OPTIX_DENOISER_MODEL_KIND_HDR,&opts,out));
    OptixDenoiserSizes s{};
    CHECK(optixDenoiserComputeMemoryResources(*out,w,h,&s));
    sizes[0]=s.stateSizeInBytes;
    sizes[1]=std::max(s.withoutOverlapScratchSizeInBytes,s.computeIntensitySizeInBytes);
    return nullptr;
}
void rg_destroy_denoiser(OptixDenoiser d) {optixDenoiserDestroy(d);}
Error rg_setup(OptixDenoiser d, unsigned int w, unsigned int h, const size_t* sizes,
               CUdeviceptr state, CUdeviceptr scratch) {
    CHECK(optixDenoiserSetup(d,nullptr,w,h,state,sizes[0],scratch,sizes[1]));
    return nullptr;
}
Error rg_denoise(OptixDenoiser d, unsigned int w, unsigned int h, const size_t* sizes,
                 CUdeviceptr state, CUdeviceptr scratch, CUdeviceptr intensity,
                 CUdeviceptr color, CUdeviceptr albedo, CUdeviceptr normal, CUdeviceptr out) {
    auto image=[=](CUdeviceptr ptr) {
        OptixImage2D img{};
        img.width=w;img.height=h;img.data=ptr;img.pixelStrideInBytes=12;
        img.rowStrideInBytes=w*12;img.format=OPTIX_PIXEL_FORMAT_FLOAT3;
        return img;
    };
    OptixDenoiserGuideLayer guide{};
    guide.albedo=image(albedo);
    guide.normal=image(normal);
    OptixDenoiserLayer layer{};
    layer.input=image(color);layer.output=image(out);
    OptixDenoiserParams params{};
    params.hdrIntensity=intensity;
    CHECK(optixDenoiserComputeIntensity(d,nullptr,&layer.input,intensity,scratch,sizes[1]));
    CHECK(optixDenoiserInvoke(d,nullptr,&params,state,sizes[0],&guide,&layer,1,0,0,scratch,sizes[1]));
    return nullptr;
}
} // extern "C"
