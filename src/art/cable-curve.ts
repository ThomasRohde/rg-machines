import * as T from 'three/webgpu'

const vec=()=>new T.Vector3(),pi=Math.PI

/** Fit the sampled centreline to the paid length. The previous sine bow
 * shortened a slack cord and snapped sideways near vertical. Open the two
 * legs of a deep loop, and let excess cord spread across the bench. No
 * dependence on the previous frame, even when starting halfway through. */
export const divisions=48,cordSides=24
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

/** Drape a curtain tie over the stock below the pull. For fixed
 * horizontal stations the free hanging spans are parabolas. Subtract
 * that sag first, then stretch the upper hull over the bearing points.
 * This keeps the cord clear between stations as it pays off a rail. */
export function tieCurve(){
  const path=Array.from({length:divisions+1},vec),hull:number[]=[],levels:number[]=[]
  return (a:T.Vector3,b:T.Vector3,total:number,side:T.Vector3,bearing:(q:T.Vector3,step:T.Vector3)=>number)=>{
    const sag=(i:number)=>8*i*(divisions-i)/(divisions*divisions)
    const step=vec()
    const sample=(bow:number)=>{
      let top=0
      hull[0]=0
      levels[0]=a.y
      for(let i=0;i<=divisions;i++){
        const u=i/divisions
        path[i].lerpVectors(a,b,u).addScaledVector(side,bow*Math.sin(pi*u))
      }
      for(let i=1;i<=divisions;i++){
        const q=path[i]
        if(i===divisions)levels[i]=b.y
        else{
          step.subVectors(path[i+1],path[i-1]).multiplyScalar(.5)
          levels[i]=bearing(q,step)+bow*sag(i)
        }
        while(top){
          const l=hull[top-1],m=hull[top]
          if((levels[i]-levels[m])*(m-l)<(levels[m]-levels[l])*(i-m))break
          top--
        }
        hull[++top]=i
      }
      let length=0
      for(let j=1;j<=top;j++){
        const l=hull[j-1],m=hull[j]
        for(let i=l+1;i<=m;i++){
          path[i].y=levels[l]+(levels[m]-levels[l])*(i-l)/(m-l)-bow*sag(i)
          length+=path[i].distanceTo(path[i-1])
        }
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

// The strand has fixed topology for playback. Reserve seven intervals
// for a bend at either end. A line crossing the platter also has six
// deck stations followed by a bend at the rim.
const bend=7,edge=bend*2-1,over=edge+bend
type Stage={centre:T.Vector3;height:number;direction:number;width:number;radius:number}

function acrossDeck(stage:Stage,path:T.Vector3[],a:T.Vector3,b:T.Vector3,span:number,side:T.Vector3,out:T.Vector3){
  const w=stage.width,dx=b.x-a.x,dz=b.z-a.z
  const across=vec().set(dz,0,-dx).normalize().multiplyScalar(stage.direction)
  const deck=Math.hypot(dx,dz),leg=a.distanceTo(b),prefix=leg/(leg+span||1)
  // If the whole cord lifts clear, let it sag as one curve. The rim
  // bears only the part that would otherwise sink into the wood.
  const clearance=Math.max(0,b.y-Math.max(stage.height+stage.centre.y,a.y-.61*deck))
  const limit=clearance/(Math.sin(pi*prefix)||1)
  // Leave room for the line to turn at a tipping weight. If it is
  // too thick to double back, lay the excess across the platter.
  const unit=(x:number)=>Math.min(1,Math.max(0,x))
  const spill=unit(1.45-span/(13*w))*unit((deck/w-4)/6)
  const margin=Math.min(.39,Math.max(1/bend,1.3*w/(deck||.001)))
  const inward=Math.max(0,-side.dot(out)*.96)
  let hanging=0,flying=0
  return {
    lay(bow:number){
      hanging=bow*(1-spill)
      flying=Math.min(hanging,limit)
      for(let k=1;k<=bend;k++){
        const s=k===bend?1:margin+(1-2*margin)*(k-1)/(bend-2)
        const q=path[k===bend?over:bend+k].lerpVectors(a,b,s)
        const sag=flying*Math.sin(pi*s*prefix)
        q.addScaledVector(across,bow*spill*Math.sin(pi*s))
        q.addScaledVector(side,.96*sag)
        q.y-=sag
        q.addScaledVector(out,inward*sag)
      }
    },
    drop(u:number){
      return (hanging-flying)*Math.sin(pi*u)+flying*Math.sin(pi*(prefix+(1-prefix)*u))
    },
  }
}

// A tight bend at the shoulder can be shorter than the thickness of
// the cord. Spread the bend over adjacent rings before measuring it.
// A sweep stops as soon as the estimated radius at each corner
// exceeds the strand radius, with headroom for the swept normals.
function easeCord(){
  const v=vec(),u=vec(),step=vec()
  return (q:T.Vector3[],width:number)=>{
    for(let n=0;n<64;n++){
      let changed=false
      for(let j=1;j<divisions;j++){
        const a=q[j-1],b=q[j],c=q[j+1]
        const x=u.subVectors(b,a).length(),y=v.subVectors(c,b).length()
        const d=Math.min(x,y),turn=step.subVectors(u.normalize(),v.normalize()).length()
        const reach=width*.69*turn
        if(reach<=d+1e-8)continue
        const f=.38*Math.min(1,2*(reach-d)/reach)
        if(j===1||j===divisions-1){
          const inset=Math.min(.21*reach,Math.max(0,Math.max(x,y)-width*.38))
          b.lerp(j===1?a:c,f*2*inset/Math.max(x,y))
        }else b.lerp(step.lerpVectors(a,c,.5),f)
        changed=true
      }
      if(!changed)break
    }
  }
}

// Round the bend around the end of the sleeve. A single tilted
// cross-section at the nominal corner can turn a short span inside
// out. Keep the line straight inside the ferrule and include the
// length of the outside arc in the paid length.
function swivelExit(){
  const u=vec(),v=vec(),across=vec(),from=vec(),q=vec()
  return (path:T.Vector3[],out:T.Vector3[],i:number,sign:number,width:number,rim=false)=>{
    const at=i+sign*bend,eye=path[i],end=path[at],h=eye.distanceTo(end)
    u.subVectors(end,eye).normalize()
    const aim=width*(rim ? .63 : .86)
    // A contact can leave less than a millimetre between two
    // stations. Ease the tangent onto the next span as the first
    // becomes too short, also during the length solve.
    let remaining=1
    const limit=i===0?bend-1:9
    for(let n=1;n<=limit&&remaining>0;n++){
      const size=v.subVectors(path[at+sign*n],end).length()
      v.normalize()
      const cosine=Math.max(-1,Math.min(1,u.dot(v)))
      const angle=Math.acos(cosine),half=Math.tan(angle/2)
      const cut=Math.min(.57*h,aim*half)
      const blend=n===limit?1:Math.min(1,(size-1.11*cut)/Math.max(1e-8,.4*cut))
      if(blend<=0)continue
      const inset=Math.min(.8*size,Math.max(Math.min(.35*h,.6*width),cut))
      const radius=half>1e-6?inset/half:0
      across.copy(v).addScaledVector(u,-cosine).normalize()
      from.copy(end).addScaledVector(u,-inset)
      const steps=bend-2+n
      for(let j=0;j<=steps;j++){
        const a=angle*j/steps,k=i+sign*(1+j)
        if(radius)q.copy(from).addScaledVector(u,Math.sin(a)*radius)
          .addScaledVector(across,(1-Math.cos(a))*radius)
        else q.lerpVectors(eye,end,(j+1)/(steps+1))
        out[k].addScaledVector(q.sub(path[k]),remaining*blend)
      }
      remaining*=1-blend
    }
  }
}

/** Keep the ferrule and both glass edges as explicit samples. Slack
 * belongs to the free span outside the tank. The bisection measures
 * the actual polygon used by the swept strand, even on the bench. */
export function routedDrape(){
  const path=Array.from({length:divisions+1},vec)
  const fitted=path.map(vec),arc=swivelExit(),ease=easeCord()
  const side=vec(),v=vec(),rest=Array.from({length:divisions+1},vec),along:number[]=[]
  return (run:T.Vector3[],free:number,wall:number,extra:number,floor:number,mill:{origin:T.Vector3;d:number;w:number;h:number;pad:number;glass:(q:T.Vector3)=>void}|undefined,rear:boolean,
    weight?:{axis:T.Vector3;radius:number;half:number;head:number},
    stage?:Stage,slate?:number):T.Vector3[]=>{
    const rounded=stage?.width??slate
    // A front span can lift off one or several guides. Bow the whole
    // polygon on its outboard side, distributing the samples by arc
    // length so the loop cannot jump when a contact disappears.
    const crank=!!mill
    const stock=mill&&millClearance(mill.origin,vec().subVectors(run[1],run[0]).normalize(),
      mill.d,mill.w,mill.h,mill.pad)
    const clear=mill&&stock?(q:T.Vector3)=>{mill.glass(q);stock(q)}:undefined
    const length=()=>run.slice(1).reduce((sum,q,i)=>sum+q.distanceTo(run[i]),0)
    const paid=length()+extra
    // A thick line may already be clear of the rim before the
    // first bend can finish. Slide the intermediate station along
    // that straight tangent instead of bending twice at one point.
    if(stage&&wall===1){
      const a=run[1],b=run[2],d=a.distanceTo(b)
      const reach=Math.min(stage.width*3.4,.51*a.distanceTo(run[3]))
      const lift=Math.max(0,b.y-stage.centre.y-stage.height)
      const shift=Math.min(Math.max(0,reach-d),lift*2)
      if(shift)b.lerp(run[3],Math.min(.5,shift/(b.distanceTo(run[3])||1)))
    }
    const from=crank&&!rear?1:stage&&wall?2:free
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
    const head=rounded?bend:1,tail=rounded&&weight?bend-2:0
    const lip=wall?stage:undefined
    const base=lip?over:from*2-2+head,end=divisions-Math.max(0,run.length-free-2)*2-tail
    path[0].copy(run[0])
    path[head].copy(run[1])
    if(rounded){
      // These rings are recomputed by the bends on every length probe.
      // Keep the scratch coordinates independent of playback order.
      for(let j=1;j<head;j++)path[j].set(0,0,0)
      if(lip)for(let j=edge+1;j<over;j++)path[j].set(0,0,0)
    }else for(let i=2;i<=from;i++){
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
    if(rounded&&weight)for(let j=divisions-bend+1;j<=divisions;j++)path[j].copy(run.at(-1)!)
    const axis=vec().subVectors(b,a).normalize()
    const out=vec(),support=vec(),centre=vec()
    if(weight){
      const arrival=vec().subVectors(b,run[free]).normalize()
      centre.copy(run.at(-1)!).addScaledVector(weight.axis,-weight.half)
      support.copy(weight.axis)
      support.addScaledVector(arrival,-Math.max(0,arrival.dot(support)))
      support.normalize()
    }
    // When the load descends below the rim, let the free span
    // follow it over the edge rather than flip across the weight.
    const spill=stage&&weight?Math.max(0,Math.min(1,1-(centre.y-stage.centre.y-stage.height+stage.width*.58)/weight.half)):0
    if(crank||slate){
      side.subVectors(run[1],run[0]).normalize()
      // On the slate, bow away from the face and across the pull.
      // Do not change sides as a hanging knob passes the pivot.
      if(slate){
        const ground=v.copy(axis).setY(0).normalize()
        side.addScaledVector(ground,-.95*ground.dot(side)).normalize()
      }
      // Keep excess length on the back of a two-sided rim crossing.
      if(rear){
        // The leg behind the wheel often runs almost axially. Give
        // the loop space across the bench even in that alignment.
        side.negate()
        side.addScaledVector(v.set(-side.z,0,side.x),Math.max(0,axis.dot(side))).normalize()
      }
    }else if(stage&&weight&&!wall){
      const eye=run.at(-1)!
      const base=v.lerpVectors(eye,b,spill)
      side.set(a.z-base.z,0,base.x-a.x)
      if(!side.lengthSq())side.set(1,0,0)
      side.normalize().multiplyScalar(stage.direction)
    }else if(stage&&wall){
      // A slack loop descends off the outside of the circular lip.
      out.subVectors(run[2],stage.centre).setY(0).normalize()
      side.set(a.z-b.z,0,b.x-a.x)
      if(!side.lengthSq())side.copy(out)
      else side.normalize().multiplyScalar(stage.direction)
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
    const deck=lip&&acrossDeck(lip,path,run[1],run[2],span,side,out)
    const sample=(bow:number)=>{
      let length=0
      deck?.lay(bow)
      for(let i=base+1;i<=end;i++){
        const u=along[i],q=path[i].copy(rest[i])
        if(i!==end){
          const sag=deck?deck.drop(u):bow*Math.sin(pi*u),drop=Math.min(sag,Math.max(0,q.y-floor))
          if(slate&&weight){
            // Carry the loose span over the fitting in a continuous
            // arc. Let it sag progressively farther from the shoulder.
            const f=Math.min(1,(1-u)*span/(weight.radius*2.15))
            v.copy(side).multiplyScalar(sag*1.12)
            v.y-=.7*drop*f*f*(3-2*f)
          }else if(stage&&weight&&!wall){
            const go=Math.min(1,Math.max(0,span/weight.radius-2)*.5)
            v.copy(side).multiplyScalar(sag)
            v.y-=(.53*go+(1-.53*go)*spill)*drop
          }else{
            v.copy(side).multiplyScalar((stage?.96:crank?1.26:.472)*sag+sag-drop)
            v.y-=drop
          }
          // A loose end on the bench can drop all the way to it.
          if(crank||weight&&!rounded)v.addScaledVector(axis,-Math.max(0,v.dot(axis)))
          q.add(v)
          // The last tangent to a tilted weight is a separating plane.
          // Let slack spread across it instead of jumping between the
          // top and bottom faces as the barrel tips.
          if(weight){
            const depth=Math.max(0,-v.subVectors(q,b).dot(support))
            v.subVectors(q,centre)
            const away=v.addScaledVector(support,-v.dot(support)).length()
            const reach=weight.radius
            const f=Math.min(1,Math.max(0,1.26-.72*(1-u)*span/reach))
            const influence=stage?f*f*(3-2*f):Math.max(0,Math.min(1,2.85-(1-u)*span/reach,2.25-away/reach))
            q.addScaledVector(support,depth*influence)
            if(wall&&!stage)q.addScaledVector(out,Math.max(0,-v.subVectors(q,a).dot(out)))
          }
          if(stage){
            if(wall){
              // Slide round the circular edge with the taut strand.
              const away=v.subVectors(rest[i],stage.centre).setY(0).normalize()
              const depth=away.dot(rest[i])-away.dot(q)
              q.addScaledVector(away,Math.max(0,depth))
            }
            else{
              const beyond=Math.hypot(q.x-stage.centre.x,q.z-stage.centre.z)-stage.radius-.58*stage.width
              q.y=Math.max(q.y,stage.centre.y+stage.height-Math.max(0,beyond)*1.6*spill)
            }
          }
          if(clear)clear(q)
          q.y=Math.max(q.y,Math.min(floor,a.y,b.y))
        }
        length+=q.distanceTo(path[i-1])
      }
      if(!rounded)return length
      for(let j=0;j<=divisions;j++)fitted[j].copy(path[j])
      arc(path,fitted,0,1,rounded)
      if(lip)arc(path,fitted,edge,1,lip.width,true)
      if(weight)arc(path,fitted,divisions,-1,rounded)
      ease(fitted,rounded)
      let measured=0
      for(let j=1;j<=divisions;j++)measured+=fitted[j-1].distanceTo(fitted[j])
      return measured
    }
    const result=rounded?fitted:path
    if(rounded)total=paid
    let lo=0,hi=Math.max(.001,total)
    if(sample(0)>=total-1e-8)return result
    while(sample(hi)<total&&hi<total*4)hi*=2
    for(let i=0;i<20;i++){
      const mid=(lo+hi)*.5
      if(sample(mid)<total)lo=mid
      else hi=mid
    }
    sample((lo+hi)*.5)
    return result
  }
}
