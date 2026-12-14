// Angular chart and tests for the conservative, view-weighted base.
#include <cmath>
#include "../shaders/net.h"

namespace test_closed {
#define RG_VIEW 1
#define RG_BALANCE 1
#define RG_CLOSED 1
#include "chart.h"

extern "C" void rg_closed_response(const float* data,int metalCase,int worldCase,double* output){
    measure_response(data,metalCase,worldCase,output,false);
}

// Cross-check both the construction at interpolated table entries and
// the actual Monte Carlo continuation in a uniform neutral environment.
extern "C" void rg_closed_furnace(double* stats){
    double algebra=0.,draw=0.,minimum=1.,maximum=0.;
    const float coats[]={0.f,.085f,.16f};
    for(float coat:coats)for(int y=0;y<=120;y++)for(int x=0;x<=256;x++){
        float r=.15f+.85f*y/120.f,mu=sq(x/256.f);
        Loss reflected=losses(r,mu),escape=losses(r,mu,true);
        Coating w=balancedLayers(reflected,escape,coat);
        double total=w.pass+w.under*reflected.body+w.top*(coat>.12f?reflected.paint:reflected.wood);
        algebra=std::fmax(algebra,std::fabs(total-1.));
        minimum=std::fmin(minimum,w.pass);
        maximum=std::fmax(maximum,w.pass);
    }
    const float angles[]={.1f,.33f,.71f,1.f},roughness[]={.18f,.41f,.68f,.95f};
    for(float coat:coats)for(float rough:roughness)for(float mu:angles){
        float data[]={1,1,1,rough,coat,sqrtf(1.f-sq(mu)),0,mu,0,0,1};
        double white[3];
        measure_response(data,0,1,white,false);
        draw=std::fmax(draw,std::fabs(white[0]-1.));
    }
    stats[0]=algebra;
    stats[1]=draw;
    stats[2]=minimum;
    stats[3]=maximum;
}
}
