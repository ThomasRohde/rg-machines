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

/** As the spring reels in, a tipped weight can roll straight across
 * the line. Feed the slack sideways past the foot, down to the table
 * and back over the turned shoulder. Reserve the ends for the swivels. */
export function towLine(){
  const path=Array.from({length:divisions+1},()=>new T.Vector3())
  const across=new T.Vector3(),v=new T.Vector3()
  return (a:T.Vector3,b:T.Vector3,extra:number,floor:number,axis:T.Vector3,up:T.Vector3,h:number,d:number,r:number)=>{
    const total=a.distanceTo(b)+extra
    across.set(-axis.z,0,axis.x)
    const lift=Math.max(0,Math.min(3*r,-v.subVectors(a,b).dot(up)+1.8*r)-extra)
    const sample=(bow:number)=>{
      let length=0
      for(let i=0;i<=divisions;i++){
        const u=i/divisions,q=path[i].lerpVectors(a,b,u)
        if(i&&i<divisions){
          const arc=Math.sin(pi*u),sag=bow*arc
          const drop=Math.min(sag*(.16+.63*arc*arc),Math.max(0,q.y-floor))
          q.y-=drop
          q.addScaledVector(up,lift*u*Math.min(1,(1-u)*7))
          q.addScaledVector(across,sag-drop)
          // Project in the moving tab and barrel frames. A horizontal
          // load can put its entire foot between the two swivels.
          for(let j=0;j<3;j++){
            v.subVectors(q,a)
            const f=v.dot(axis)
            if(v.length()<.065)q.addScaledVector(axis,Math.max(0,Math.min(r*1.47,v.length()*.779)-f))
            v.subVectors(q,b)
            const y=v.dot(up)
            const radial=Math.sqrt(Math.max(0,v.lengthSq()-y*y))
            const edge=Math.min(0,Math.max(-.185*h,(d*.23+2.7*r-radial)*.79))
            if(radial<.5*d+2.5*r && y<edge+1.68*r && y>-h-1.12*r){
              if(y<-.95*h)q.addScaledVector(up,-h-1.12*r-y)
              else if(y>edge-.28*h||radial<.18*d){
                q.addScaledVector(up,edge+1.68*r-y)
              }else{
                v.addScaledVector(up,-y).normalize()
                q.addScaledVector(v,.5*d+2.5*r-radial)
              }
            }
            q.y=Math.max(q.y,floor)
          }
        }
        if(i)length+=q.distanceTo(path[i-1])
      }
      return length
    }
    let lo=0,hi=total
    if(sample(0)>=total-1e-8)return path
    for(let i=0;i<20;i++){
      const mid=(lo+hi)*.5
      if(sample(mid)<total)lo=mid
      else hi=mid
    }
    sample((lo+hi)*.5)
    return path
  }
}

/** A slack tow leaves the stud on the outside of the deck. Bow it
 * towards the clear side of the wheel before it drops. If it bears on
 * a shelf the short run from the edge to the latch stays straight. */
export function haulLine(){
  const path=Array.from({length:divisions+1},vec),side=vec()
  return (a:T.Vector3,b:T.Vector3,extra:number,floor:number,forward:T.Vector3,via?:T.Vector3)=>{
    const end=via??b,n=via?divisions-4:divisions,total=a.distanceTo(end)+extra
    side.set(a.z-end.z,0,end.x-a.x)
    if(side.lengthSq()<1e-12)side.copy(forward)
    else side.normalize()
    if(side.dot(forward)<0)side.negate()
    const sample=(height:number)=>{
      let length=0
      for(let i=0;i<=n;i++){
        const u=i/n,v=path[i].lerpVectors(a,end,u)
        if(i<n&&i){
          const h=height*Math.sin(Math.PI*u),drop=Math.min(h,Math.max(0,v.y-floor))
          v.y-=drop
          v.addScaledVector(side,h*.694+(h-drop))
        }
        if(i)length+=v.distanceTo(path[i-1])
      }
      return length
    }
    let lo=0,hi=total
    if(extra>1e-9)for(let i=0;i<20;i++){
      const mid=(lo+hi)*.5
      if(sample(mid)<total)lo=mid
      else hi=mid
    }
    sample(extra>1e-9?(lo+hi)*.5:0)
    for(let i=n+1;i<=divisions;i++)path[i].lerpVectors(end,b,(i-n)/(divisions-n))
    return path
  }
}
