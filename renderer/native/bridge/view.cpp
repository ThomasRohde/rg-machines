// Host-only angular response for the GPU view model.
#include <cmath>
#include "../shaders/net.h"

namespace test_view {
#define RG_VIEW 1
#include "chart.h"

extern "C" void rg_view_response(const float* data,int metalCase,int worldCase,double* output){
    measure_response(data,metalCase,worldCase,output,false);
}
}
