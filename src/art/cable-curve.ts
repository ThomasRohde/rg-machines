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

/** The hanging part of a line can leave its load at a different
 * angle from the taut tangent, especially beneath the collecting tray.
 * Keep the swept strand outside the floor, lip and paired feet, in
 * the axle frame. The load's recorded transform is never moved. */
function millClearance(origin:T.Vector3,normal:T.Vector3,d:number,w:number,h:number,pad:number){
  const along=vec().set(normal.z,0,-normal.x),rel=vec()
  return (q:T.Vector3)=>{
    rel.subVectors(q,origin)
    const x=rel.dot(along),y=rel.y,z=rel.dot(normal)
    const box=(left:number,right:number,bottom:number,top:number,near:number,far:number)=>{
      const x0=x-left,x1=right-x,y0=y-bottom,y1=top-y,z0=Math.abs(z)-near,z1=far-Math.abs(z)
      const dist=Math.min(x0,x1,y0,y1,z0,z1)
      if(dist<=-pad)return
      if(near>0&&y<bottom+.03*h){q.y-=y0+pad;return}
      const slide=pad+dist
      if(dist===x0||dist===x1)q.addScaledVector(along,dist===x0?-slide:slide)
      else if(dist===y0||dist===y1)q.y+=dist===y0?-slide:slide
      else q.addScaledVector(normal,(dist===z0?-slide:slide)*(z<0?-1:1))
    }
    box(-d*.486,d*.664,-d*.609,-d*.52,-Infinity,w*.58)
    box(-d*.228,d*.228,-h,-.952*h,.621*w,.905*w)
  }
}

/** Keep the ferrule and both glass edges as explicit samples. Slack
 * belongs to the free span outside the tank. The bisection measures
 * the actual polygon used by the swept strand, even on the bench. */
export function millDrape(){
  const path=Array.from({length:divisions+1},vec)
  const side=vec(),v=vec(),rest=Array.from({length:divisions+1},vec),along:number[]=[]
  return (run:T.Vector3[],free:number,wall:number,extra:number,floor:number,mill:{origin:T.Vector3;d:number;w:number;h:number;pad:number;glass:(q:T.Vector3)=>void}|undefined,rear:boolean,
    weight?:{axis:T.Vector3;radius:number;half:number;head:number}):T.Vector3[]=>{
    // A front span can lift off one or several guides. Bow the whole
    // polygon on its outboard side, distributing the samples by arc
    // length so the loop cannot jump when a contact disappears.
    const crank=!!mill
    const stock=mill&&millClearance(mill.origin,vec().subVectors(run[1],run[0]).normalize(),
      mill.d,mill.w,mill.h,mill.pad)
    const clear=mill&&stock?(q:T.Vector3)=>{mill.glass(q);stock(q)}:undefined
    const from=crank&&!rear?1:free
    const length=()=>run.slice(1).reduce((sum,q,i)=>sum+q.distanceTo(run[i]),0)
    const paid=length()+extra
    if(clear){
      const last=run.length-1,eye=run[last],tip=run[last-1]
      const cap=tip.distanceTo(eye)
      for(let i=free+1;i<last;i++){
        const point=run[i],before=point.clone()
        clear(point)
        if(!weight||i===last-1||before.distanceToSquared(point)<1e-14)continue
        // At a pane, slide along the circumference of the shoulder
        // instead of shortening its radius or sinking into the barrel.
        const axis=weight.axis,normal=v.subVectors(point,before).normalize()
        const tangent=vec().crossVectors(normal,axis)
        const change=vec().subVectors(before,point).dot(axis)
        if(tangent.lengthSq()<.04)continue
        const rise=vec().crossVectors(tangent,normal)
        point.addScaledVector(rise,change/rise.lengthSq())
        tangent.normalize()
        const radius=before.sub(eye).lengthSq()
        const delta=vec().subVectors(point,eye)
        const side=tangent.dot(delta)
        const target=Math.sqrt(Math.max(0,side*side+radius-delta.lengthSq()))
        point.addScaledVector(tangent,(side<0?-1:1)*target-side)
        clear(point)
      }
      // A take predating the ferrule contact can put a weight's eye
      // directly against glass. Pivot the sleeve along the button in
      // the direction of the incoming cord instead of turning it back
      // into the weight or changing the recorded body pose.
      if(weight&&tip.distanceTo(eye)<cap*.98){
        const radial=vec().subVectors(run[last-2],eye)
        radial.addScaledVector(weight.axis,-weight.axis.dot(radial)).normalize()
        const compression=Math.min(1,1.3*(1-tip.distanceTo(eye)/cap))
        const s=Math.sin(compression*pi/2),c=Math.cos(compression*pi/2)
        eye.addScaledVector(radial,s*weight.head).addScaledVector(weight.axis,(c-1)*weight.half*.116)
        clear(eye)
        tip.copy(eye).addScaledVector(weight.axis,c*cap).addScaledVector(radial,s*cap)
        clear(tip)
      }
    }
    const a=run[from],b=run[free+1]
    const base=from*2-1,end=divisions-Math.max(0,run.length-free-2)*2
    path[0].copy(run[0])
    path[1].copy(run[1])
    for(let i=2;i<=from;i++){
      path[i*2-2].lerpVectors(run[i-1],run[i],.5)
      path[i*2-1].copy(run[i])
    }
    const distance=[0]
    for(let i=from;i<=free;i++)distance.push(distance.at(-1)!+run[i].distanceTo(run[i+1]))
    const span=distance.at(-1)!
    let total=span+paid-length()
    let cursor=base
    for(let i=from;i<=free;i++){
      const left=distance[i-from],right=distance[i+1-from]
      const last=i===free?end:Math.min(end-(free-i),
        Math.max(cursor+1,base+Math.round((end-base)*right/(span||1))))
      for(let j=cursor+1;j<=last;j++){
        const f=(j-cursor)/(last-cursor)
        rest[j].lerpVectors(run[i],run[i+1],f)
        along[j]=span?(left+f*(right-left))/span:(j-base)/(end-base)
      }
      cursor=last
    }
    for(let i=free+2;i<run.length;i++){
      const n=end+2*(i-free-1)
      path[n-1].lerpVectors(run[i-1],run[i],.5)
      path[n].copy(run[i])
      if(clear){
        clear(path[n-1])
        total+=run[i-1].distanceTo(run[i])-run[i-1].distanceTo(path[n-1])-run[i].distanceTo(path[n-1])
      }
    }
    const axis=vec().subVectors(b,a).normalize()
    const out=vec(),support=vec(),centre=vec()
    if(weight){
      const arrival=vec().subVectors(b,run[free]).normalize()
      centre.copy(run.at(-1)!).addScaledVector(weight.axis,-weight.half)
      support.copy(weight.axis)
      support.addScaledVector(arrival,-Math.max(0,arrival.dot(support)))
      support.normalize()
    }
    if(crank){
      side.subVectors(run[1],run[0]).normalize()
      // Keep excess length on the back of a two-sided rim crossing.
      if(rear){
        // The leg behind the wheel often runs almost axially. Give
        // the loop space across the bench even in that alignment.
        side.negate()
        side.addScaledVector(v.set(-side.z,0,side.x),Math.max(0,axis.dot(side))).normalize()
      }
    }else if(wall){
      // Stay outside the pane even when a high float lifts the line
      // clear of its first contact and leaves just one point of support.
      out.set(b.x-a.x,0,b.z-a.z).normalize()
      side.copy(out)
    }else{
      side.set(a.z-b.z,0,b.x-a.x)
      if(!side.lengthSq())side.set(1,0,0)
      else side.normalize()
    }
    const sample=(bow:number)=>{
      let length=0
      for(let i=base+1;i<=end;i++){
        const u=along[i],q=path[i].copy(rest[i])
        if(i!==end){
          const sag=bow*Math.sin(Math.PI*u),drop=Math.min(sag,Math.max(0,q.y-floor))
          v.copy(side).multiplyScalar((crank?1.26:.472)*sag+sag-drop)
          v.y-=drop
          // A loose end on the bench can drop all the way to it.
          if(crank||weight)v.addScaledVector(axis,-Math.max(0,v.dot(axis)))
          q.add(v)
          // The last tangent to a tilted weight is a separating plane.
          // Let slack spread across it instead of jumping between the
          // top and bottom faces as the barrel tips.
          if(weight){
            const depth=Math.max(0,-v.subVectors(q,b).dot(support))
            v.subVectors(q,centre)
            const away=v.addScaledVector(support,-v.dot(support)).length()
            const influence=Math.max(0,Math.min(1,2.85-(1-u)*span/weight.radius,2.25-away/weight.radius))
            q.addScaledVector(support,depth*influence)
            if(wall)q.addScaledVector(out,Math.max(0,-v.subVectors(q,a).dot(out)))
          }
          if(clear)clear(q)
          q.y=Math.max(q.y,Math.min(floor,a.y,b.y))
        }
        length+=q.distanceTo(path[i-1])
      }
      return length
    }
    let lo=0,hi=Math.max(.001,total)
    if(sample(0)>=total-1e-8)return path
    while(sample(hi)<total&&hi<total*4)hi*=2
    for(let i=0;i<20;i++){
      const mid=(lo+hi)*.5
      if(sample(mid)<total)lo=mid
      else hi=mid
    }
    sample((lo+hi)*.5)
    return path
  }
}
