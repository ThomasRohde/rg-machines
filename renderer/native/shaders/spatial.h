#pragma once
// Estimate the mean feature at the center of a 5x5 footprint. A linear
// gradient passes unchanged. The mixed first difference is zero for a
// step along either principal axis, even at subpixel phase. For independent
// noise, its expected squared length is four times the noise power.
FN float3 spatialEstimate(const float3 *feature,int x,int y,int width,int height) {
    float3 center=feature[y*width+x];
    float3 sum=rgb(0),upper[5];
    float energy=0.f,residual=0.f;
    #pragma unroll
    for(int j=0;j<5;++j) {
        int row=(y+j-2<0?0:y+j-2>=height?height-1:y+j-2)*width;
        float3 prev=rgb(0);
        float wy=j==2?6.f:(j==1||j==3)?4.f:1.f;
        #pragma unroll
        for(int i=0;i<5;++i){
            int col=x+i-2<0?0:x+i-2>=width?width-1:x+i-2;
            float3 a=feature[row+col]-center;
            float wx=i==2?6.f:(i==1||i==3)?4.f:1.f;
            float w=wx*wy*(1.f/256.f);
            sum=sum+a*w;
            energy+=w*dot(a,a);
            float3 slope=a-prev;
            if(j && i){
                float3 d=slope-upper[i];
                residual+=dot(d,d);
            }
            upper[i]=slope;
            prev=a;
        }
    }
    float variance=fmaxf(0.f,energy-dot(sum,sum));
    float alpha=fminf(1.f,(3.f/64.f)*residual/(variance+1.e-8f));
    return center+sum*alpha;
}
#ifdef __CUDACC__
extern "C" __global__ void __raygen__path(){
    uint3 coord=optixGetLaunchIndex();
    u32 x=coord.x,y=coord.y+params.firstY,idx=y*params.width+x;
    params.guideTint[idx]=spatialEstimate(params.albedo,x,y,params.width,params.height);
    params.guideAxis[idx]=spatialEstimate(params.normal,x,y,params.width,params.height);
}
#endif
