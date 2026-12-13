#pragma once
#include "layout.h"

FN Ray cameraRay(u32 x,u32 y,Sampler &sam,float time,Basis &view){
    return lensRay(params.lens,params.width,params.height,params.pixelFilter,x,y,sam,time,view);
}
