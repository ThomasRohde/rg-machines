#pragma once
// Shot-independent sample allocation. The centre ray is deliberately
// separate from all samples contributing to the estimate. In particular,
// a lucky reflection on the first path cannot request extra samples.
FN u32 focusBudget(u32 id,u32 limit){
    if(id==Glass || id==Aqua || id==Cobalt)return limit;
    if(metal(id))return (limit+1u)/2u;
    return (limit+3u)/4u;
}
