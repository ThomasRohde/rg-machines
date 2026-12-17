#pragma once
// Shot-independent sample allocation. The centre ray is deliberately
// separate from all samples contributing to the estimate. In particular,
// a lucky reflection on the first path cannot request extra samples.
FN u32 focusBudget(u32 id,u32 limit){
    if(id==Glass || id==Acrylic || id==Ice || id==Water || id==Aqua || id==Cobalt)return limit;
#ifdef RG_PIGMENT_IMPACT
    // Close-ups of a lacquered pip or a painted block have high contrast
    // across the aperture. Allocate extra samples independently of colour.
    if(id==Ivory || id==Red || id==Pip || id==Milk)return (limit+1u)/2u;
#endif
    if(metal(id))return (limit+1u)/2u;
    return (limit+3u)/4u;
}
