// Host-only angular response for the GPU balanced model.
#include <cmath>
#include "../shaders/net.h"

namespace test_balanced {
#define RG_VIEW 1
#define RG_BALANCE 1
#include "chart.h"

extern "C" void rg_balanced_response(const float* data,int metalCase,int worldCase,double* output){
    measure_response(data,metalCase,worldCase,output,false);
}
}
