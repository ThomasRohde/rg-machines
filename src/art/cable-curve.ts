import * as T from 'three/webgpu'

const vec=()=>new T.Vector3(),pi=Math.PI

/** Fit the sampled centreline to the paid length. The previous sine bow
 * shortened a slack cord and snapped sideways near vertical. Open the two
 * legs of a deep loop, and let excess cord spread across the bench. No
 * dependence on the previous frame, even when starting halfway through. */
export const divisions=48
export function cableCurve(){
  const path=Array.from({length:divisions+1},()=>vec())
  const across=vec(),along=vec()
  return (a:T.Vector3,b:T.Vector3,extra:number,sign:number,floor:number,guide?:T.Vector3)=>{
    const d=a.distanceTo(b),total=d+extra
    const horizontal=Math.hypot(b.x-a.x,b.z-a.z)
    along.set(b.x-a.x,0,b.z-a.z)
    if(horizontal<1e-8)along.set(1,0,0)
    else along.divideScalar(horizontal)
    if(guide)along.copy(guide)
    across.set(-along.z*sign,0,along.x*sign)
    const deep=guide?0:Math.max(0,1-3*horizontal/Math.max(1e-7,total))
    const sample=(height:number)=>{
      let length=0
      for(let i=0;i<=divisions;i++){
        const u=i/divisions,v=path[i].lerpVectors(a,b,u)
        if(i && i<divisions){
          const sag=height*Math.sin(pi*u)
          const drop=Math.min(sag,Math.max(0,v.y-floor))
          v.y-=drop
          // The floor is local to this part. Keep all remaining length
          // in the plane of the table instead of clipping it off.
          v.addScaledVector(across,sag-drop)
          v.addScaledVector(along,-deep*sag*.35*Math.cos(pi*u))
        }
        if(i)length+=v.distanceTo(path[i-1])
      }
      return length
    }
    let lo=0,hi=total
    if(extra>1e-8)for(let i=0;i<19;i++){
      const mid=(lo+hi)/2
      if(sample(mid)<total)lo=mid
      else hi=mid
    }
    sample(extra>1e-8?(lo+hi)/2:0)
    return path
  }
}
