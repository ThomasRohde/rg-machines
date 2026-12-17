import type { Eyelet, Part, V3 } from '../model.ts'
import { clapperEye,crossing,deckTip,tipEye,towRing } from './curtain-layout.ts'
import { lip,millEye } from './water-layout.ts'
import { stockRadius } from './rig.ts'
import { towStud } from './wind-layout.ts'
import { add, cross, diff, dot, times, unit } from './skin.ts'
import { blockShank, cordRadius, drumLead, returnHeight, wheel } from './wire-layout.ts'

/** Extend older named eyes from the inboard screw to the exposed
 * stud. Preserve custom coordinates, file data and recorded poses. */
export function mountedEye(owner:Part|undefined,e:Eyelet,parts:readonly Part[]=[]):V3{
  if(owner?.kind==='clapper')return clapperEye(owner,e,parts)??e.local
  const [x,y,z]=e.local
  if(owner?.kind==='waterwheel'&&e.body==='0'&&Math.hypot(x-owner.length*.339,y,z-owner.width*.55)<1e-6)
    return millEye(owner)
  if(owner?.kind==='trolley'&&e.body==='0'&&Math.hypot(x-owner.width*.615,y-owner.width*.236,z)<1e-6)
    return towRing(owner).eye
  if(owner&&(crossing(owner)||owner.kind==='stage')&&tipEye(owner,e))return deckTip(owner)
  return e.local
}

export const line=(p:Part)=>p.kind==='cord'||p.kind==='pulley'||p.kind==='tackle'||p.kind==='drum'
export const flexible=(p:Part)=>p.kind==='band'||p.kind==='cord'||p.kind==='lead'
type Span={length:number; a:V3; b:V3; via?:V3;run?:{points:V3[];free:number;wall:number;rear:boolean}}
/** Tangents from the two eyes to the pitch circle, in the axle frame.
 * Separating each side at twelve o'clock also gives the signed payout
 * for turning the wheel. The rope stays seated as either load swings. */
function tangent(p:Part,end:V3,s:number){
  const r=wheel(p),h=p.height
  const x=end[0],y=end[1]-h
  const angle=(s<0?Math.PI:0)+Math.atan2(x,-y)-s*Math.asin(Math.min(1,r/(Math.hypot(x,y)||r)))
  const contact:V3=[r*Math.cos(angle),h+r*Math.sin(angle),0]
  const axis=diff(end,contact)
  const plane=Math.hypot(axis[0],axis[1])
  const lip=Math.sqrt((p.width*.5+cordRadius(p))**2-r*r)
  // The entrance to the slot has finite play. Small displacements
  // inside it must not swap the normal from vertical to axial.
  const play=.32*cordRadius(p)
  const run=Math.min(plane*.95,lip)*Math.max(0,1-play/Math.max(1e-12,Math.abs(axis[2])))
  const along=unit([axis[0],axis[1],0])
  const exit=add(contact,along,run)
  const free=diff(end,exit)
  return {angle,contact,end,exit,run,length:run+Math.hypot(...free),gradient:
    !axis[2]?unit(axis):unit(free)}
}

export function pulleyRoute(p:Part,a:V3,b:V3){
  const r=wheel(p)
  const left=tangent(p,a,-1),right=tangent(p,b,1)
  const angle=left.angle-right.angle
  const arc=(angle<0?angle+2*Math.PI:angle)*r
  return {left,right,arc,length:arc+left.length+right.length}
}

/** The two equal wheels require an internal common tangent. The
 * returning leg goes to the peg, not to the centre of the upper wheel.
 * Both angles vary continuously with horizontal motion of the load. */
export function tackleRoute(p:Part,a:V3,b:V3,shank=0){
  const r=wheel(p),h=p.height
  const head:V3=[0,h,0],peg:V3=[3*r,h,0]
  const lower=add(b,[0,returnHeight(p)+shank,0])
  const [x,y]=diff(lower,head),[u,v]=diff(peg,lower)
  const angle=Math.atan2(x,-y)-Math.asin(Math.min(1,2*r/(Math.hypot(x,y)||r)))
  const out=Math.asin(Math.min(1,r/(Math.hypot(u,v)||r)))-Math.atan2(u,v)
  const turn=(theta:number):V3=>[r*Math.cos(theta),r*Math.sin(theta),0]
  const left=tangent(p,a,-1)
  const from=add(head,turn(angle)),to=diff(lower,turn(angle))
  const last=add(lower,turn(out))
  const down=diff(to,from),up=diff(last,peg)
  const topArc=r*(left.angle-angle),bottomArc=r*(Math.PI+out-angle)
  const fall=Math.hypot(...down),rise=Math.hypot(...up)
  return {left,lower,peg,from,to,last,angle,out,topArc,bottomArc,fall,rise,
    length:left.length+topArc+bottomArc+fall+rise,gradient:add(unit(down),unit(up))}
}

/** Signed wrap from the centre of a four-turn winding. A positive
 * shaft rotation pays out. The rope advances by one pitch per turn. */
export function drumRoute(p:Part,end:V3,spin=0){
  const left=tangent(p,end,-1),r=wheel(p)
  const angle=left.angle-Math.PI
  const z=drumLead(p,angle-spin)
  const start:V3=[left.contact[0],left.contact[1],z]
  const axis=diff(end,start)
  const free=Math.hypot(...axis)
  return {angle,start,free,gradient:unit(axis),length:free+r*angle}
}

/** The line from a rim stud can sweep right across the platter.
 * If its chord dips through the surface, slide its support along
 * the visible arc until both legs pull equally along the tangent. */
function overStage(p:Part,stage:Part,start:V3,end:V3){
  const pad=.58*p.width,r=stage.length*.5+pad
  const [x,y,z]=diff(start,stage.pos),[u,v,a]=diff(end,stage.pos),top=stage.height+pad
  const extent=Math.hypot(u,a)
  if(extent>r){
    // Retain a collinear station when lifting clear. A slack loop
    // must keep falling on the same side of the rim as it lifts.
    const dx=u-x,dz=a-z,k=dx*dx+dz*dz,b=dx*x+dz*z
    const f=(Math.sqrt(b*b+k*(r*r-x*x-z*z))-b)/k
    if(y+(v-y)*f>=top)return [add(start,diff(end,start),f)]
  }else if(v>=top)return []
  // Develop the cylindrical rim into a plane. Once the descending
  // leg loses sight of the load it follows a helix to its tangent.
  // Clamping the top contact at that tangent would make it jump
  // to the nearest radius as a weight tipped under the overhang.
  const angle=Math.atan2(a,u)
  const turn=Math.atan2(z*u-x*a,x*u+z*a)
  const sign=Math.sign(turn),sweep=Math.abs(turn),arm=Math.hypot(x,z)
  const outside=extent>=r,limit=Math.acos(Math.min(1,r/(extent||r)))
  const tangent=Math.sqrt(Math.max(0,extent*extent-r*r))
  const lower=stage.height*.654-pad
  const fall=top-(outside?v:Math.max(v,lower))
  const leg=(d:number,h:number)=>Math.hypot(extent-r*Math.cos(d),r*Math.sin(d),h)
  const contact=(d:number)=>{
    if(outside){
      if(d<=limit)return {arc:0,rise:0,slope:extent*Math.sin(d)/leg(d,fall)}
      const arc=d-limit,run=tangent+r*arc
      return {arc,rise:fall*r*arc/run,slope:run/Math.hypot(run,fall)}
    }
    // A weight under the lip bears on the lower arris too. Match
    // the two tangential pulls there before balancing the top one.
    let lo=0,hi=d
    for(let i=0;i<18;i++){
      const b=(hi+lo)*.5,run=r*(d-b)
      if(run/Math.hypot(run,fall)>extent*Math.sin(b)/leg(b,top-fall-v))lo=b
      else hi=b
    }
    const arc=d-(hi+lo)*.5
    return {arc,rise:fall,slope:r*arc/Math.hypot(r*arc,fall)}
  }
  let lo=0,hi=sweep
  for(let i=0;i<24;i++){
    const d=(lo+hi)*.5,b=sweep-d
    const pull=arm*Math.sin(b)/Math.hypot(arm-r*Math.cos(b),r*Math.sin(b),top-y)
    if(contact(d).slope<pull)lo=d
    else hi=d
  }
  const d=(lo+hi)*.5,{arc,rise}=contact(d)
  const pivot=(angleOffset:number,drop=0,radius=r):V3=>{
    const at=angle+sign*angleOffset
    return add(stage.pos,[radius*Math.cos(at),top-drop,radius*Math.sin(at)])
  }
  const path=[pivot(d)]
  // Intersect successive tangents so even the straight spans lie
  // outside the platter. The last tangent goes straight to the load.
  if(arc>1e-8){
    const steps=Math.ceil(arc/.16),radius=r/Math.cos(arc/(2*steps))
    for(let i=0;i<steps;i++){
      const f=(i+.5)/steps
      path.push(pivot(d-arc*f,rise*f,radius))
    }
  }
  if(!outside)path.push(pivot(d-arc,rise))
  return path
}

/** Which end is clipped to the forward stud? Accept eyes saved in
 * whole millimetres as well as today's exact mounting point. */
export function towIndex(p:Part,parts:readonly Part[]){
  if(p.kind!=='cord'||!p.ends?.[0]||!p.ends[1])return -1
  return p.ends.findIndex(e=>{
    if(!e||e.body!=='0')return false
    const owner=parts.find(v=>v.id===e.part)
    return owner?.kind==='sailcart'&&Math.hypot(...diff(towStud(owner),e.local))<.00075
  })
}

/** A tow line running down from a high ledge bears on its upper
 * edge. Unfold the two legs about the edge to find their shared point
 * of support. A free rope slides along it as either end moves. */
function ledge(p:Part,low:V3,high:V3,parts:readonly Part[]){
  const r=p.width*.5
  let via:V3|undefined,best=Infinity
  for(const s of parts){
    if(s.kind!=='support')continue
    const y=s.pos[1]+s.height+r
    if(low[1]>=y||high[1]<=y)continue
    const c=Math.cos(s.yaw),t=Math.sin(s.yaw)
    const flat=([x,,z]:V3)=>[x*c-z*t,x*t+z*c]
    const a=flat(diff(low,s.pos)),b=flat(diff(high,s.pos))
    const half=[s.length*.5+r,s.width*.5+r]
    if(Math.abs(b[0])>half[0]||Math.abs(b[1])>half[1])continue
    const f=(high[1]-y)/(high[1]-low[1])
    if(a.some((u,i)=>Math.abs(b[i]+(u-b[i])*f)>=half[i]))continue
    for(const i of [0,1]){
      if(Math.abs(a[i])<=half[i])continue
      // In the plane across the ledge, meet the two tangents to
      // the rounded lip plus the radius of the rope. A pair of
      // intersecting tangents keeps the strand outside the fillet.
      const sign=Math.sign(a[i]),j=1-i
      const bevel=stockRadius(s.length,s.height,s.width)
      const radius=bevel+r
      const x0=half[i]-radius,y0=y-radius
      const angle=(x:number,y:number,d:number)=>{
        const u=x*sign-x0,v=y-y0
        return Math.atan2(v,u)+d*Math.acos(Math.min(1,radius/Math.hypot(u,v)))
      }
      const start=Math.max(0,angle(a[i],low[1],1))
      const end=Math.min(Math.PI*.5,angle(b[i],high[1],-1))
      if(start>=end)continue
      const mid=(end+start)*.5,reach=radius/Math.cos((end-start)*.5)
      const u=sign*(x0+reach*Math.cos(mid)),h=y0+reach*Math.sin(mid)
      const m=Math.hypot(a[i]-u,low[1]-h),n=Math.hypot(b[i]-u,high[1]-h)
      const v=Math.max(-half[j],Math.min(half[j],(b[j]*m+a[j]*n)/(m+n)))
      const length=Math.hypot(m,a[j]-v)+Math.hypot(n,b[j]-v)
      if(length>=best)continue
      const [x,z]=i?[v,u]:[u,v]
      via=[s.pos[0]+x*c+z*t,h,s.pos[2]+z*c-x*t]
      best=length
    }
  }
  return via
}

export function routedEye(p:Part,parts:readonly Part[]){
  if(p.kind!=='cord'||!p.ends)return
  for(const [index,e] of p.ends.entries()){
    if(!e||e.body!=='0')continue
    const owner=parts.find(v=>v.id===e.part)
    if(!owner)continue
    const eye=mountedEye(owner,e,parts)
    if(owner.kind==='clapper'&&eye!==e.local){
      const other=p.ends[1-index]
      const load=other&&parts.find(q=>q.id===other.part)
      if(load&&(load.kind==='weight'||load.kind==='magnet')&&other?.body==='0'&&
        Math.hypot(other.local[0],other.local[1]-load.height*.5,other.local[2])<1e-6)
        return {owner,index}
    }
    if(owner.kind==='stage'&&tipEye(owner,e)||
       owner.kind==='cork'&&Math.hypot(...diff(eye,[0,owner.height*.5,0]))<.00075||
       owner.kind==='waterwheel'&&Math.hypot(...diff(eye,millEye(owner)))<.00075)
      return {owner,index}
  }
}

/** Unfold a taut cord over the two arrises of a glass wall. Use the
 * same sliding contacts for the displayed rope, measured length and
 * reaction at each eye. Skip a wall when the whole line clears it. */
function overTank(p:Part,eye:V3,end:V3,parts:readonly Part[]){
  for(const tank of parts){
    if(tank.kind!=='tank')continue
    const c=Math.cos(tank.yaw),s=Math.sin(tank.yaw)
    const flat=([x,,z]:V3)=>[x*c-z*s,x*s+z*c]
    const a=flat(diff(eye,tank.pos)),b=flat(diff(end,tank.pos))
    const half=[tank.length*.5,tank.width*.5],wall=lip(tank),pad=p.width*.5+.0001
    const y=tank.pos[1]+tank.height+pad
    if(eye[1]<tank.pos[1]||a.some((x,i)=>Math.abs(x)>half[i]-wall))continue
    const crossing=(i:number)=>Math.abs(b[i])<=half[i]?Infinity:
      (Math.sign(b[i])*half[i]-a[i])/(b[i]-a[i])
    const i=crossing(0)<crossing(1)?0:1,j=1-i
    if(!Number.isFinite(crossing(i)))continue
    const sign=Math.sign(b[i]),x=sign*a[i],u=sign*b[i]
    const inside=half[i]-wall-pad,outside=half[i]+pad
    const clear=(at:number)=>eye[1]+(end[1]-eye[1])*(at-x)/(u-x)>=y
    if(clear(inside)&&clear(outside))continue
    const lo=eye[1]<y?inside:outside,hi=end[1]<y?outside:inside
    const m=Math.hypot(lo-x,y-eye[1]),n=Math.hypot(u-hi,y-end[1])
    const limit=half[j]-wall-pad
    const point=(at:number):V3=>{
      const v=a[j]+(b[j]-a[j])*(m+at-lo)/(m+hi-lo+n)
      // Slide over the corner continuously when both adjacent
      // faces compete for the same strand. Meet the inside corner
      // on the way up and the outside one on the way down.
      const ratio=crossing(i)/crossing(j)
      const corner=Math.max(0,Math.min(1,(ratio-.65)/.35))
      const meet=Math.sign(b[j])*(at===inside?limit:half[j]+pad)
      const across=Math.max(-limit,Math.min(limit,v))*(1-corner)+meet*corner
      const [x,z]=i?[across,sign*at]:[sign*at,across]
      return [tank.pos[0]+x*c+z*s,y,tank.pos[2]+z*c-x*s]
    }
    return hi>lo?[point(lo),point(hi)]:[point(lo)]
  }
  return []
}

/** A load on the far side can swing underneath the wheel. In the
 * vertical plane through both eyes, take the upper hull of the axial
 * clearances. The line can leave the crank above the rim, then fall
 * against the shoe below it. A clear span needs no guides. */
function overMill(p:Part,mill:Part,start:V3,end:V3){
  const {length:d,width:w,height:h}=mill
  const c=Math.cos(mill.yaw),s=Math.sin(mill.yaw),pad=p.width*.58
  const local=(v:V3)=>{
    const [x,y,z]=diff(v,mill.pos)
    return [x*c-z*s,y-h,z*c+x*s]
  }
  const [x,y,z]=local(start),[u,v,a]=local(end)
  if(a>=w*.98+pad)return []
  // A line crossing to the back can finish inside the projected
  // swept volume. In that case the forward ray never exits the rim.
  // Unfold the two right angles around a common supporting plane
  // of the wheel, tray and stand, in the direction of the load.
  const rear=-.91*w-pad
  if(a<rear){
    const radius=Math.hypot(u,v)
    const nx=radius?u/radius:1,ny=radius?v/radius:0
    // The drum is round above the tray. Limit each sloping side
    // by the tangent where the tray corner meets the swept circle.
    const space=pad/d,side=(nx>0?.678:.486)+space,r=.5+space
    const theta=Math.acos(r/Math.hypot(side,.52-space))-Math.atan2(.52-space,side)
    const angle=Math.atan2(ny,Math.abs(nx))
    const lower=Math.max(.646,h/d)+space
    const limit=d*(angle>=theta?r:Math.min(side/Math.abs(nx),ny<0?-lower/ny:Infinity,
      r/Math.max(1e-8,Math.cos(angle-theta))))
    const front=.98*w+pad
    const at=(x:number,y:number,z:number):V3=>add(mill.pos,[c*x+s*z,h+y,c*z-s*x])
    if(radius<limit)return [at(nx*limit,ny*limit,front),at(nx*limit,ny*limit,rear)]
    const proj=x*nx+y*ny,t=(limit-proj)/(radius-proj)
    if(z+(a-z)*t>=front)return []
    const q=at(x+(u-x)*t,y+(v-y)*t,front)
    // Keep a collinear sample on the back plane as the load pulls
    // clear. This gives slack a continuous departure on the far side.
    return [q,add(q,diff(end,q),(front-rear)/(front-a))]
  }
  const dx=u-x,dy=v-y
  const edges:[number,number][]=[]
  const edge=(t:number,depth:number)=>{
    const height=depth*w+pad
    if(t>0&&t<1&&z+(a-z)*t<height)edges.push([t,height])
  }
  const disc=(r:number,depth:number)=>{
    const span=dx*dx+dy*dy,m=x*dx+y*dy
    const q=m*m-span*(x*x+y*y-(d*r+pad)**2)
    if(q>0)edge((Math.sqrt(q)-m)/span,depth)
  }
  const box=(lo:number,hi:number,bottom:number,top:number,depth:number)=>{
    const clip=(x:number,run:number,l:number,r:number)=>{
      if(!run)return x>=l-pad&&x<=r+pad?[-Infinity,Infinity]:[Infinity,-Infinity]
      const a=(l-pad-x)/run,b=(r+pad-x)/run
      return [Math.min(a,b),Math.max(a,b)]
    }
    const [l,r]=clip(x,dx,lo*d,hi*d),[b,t]=clip(y,dy,bottom,top)
    if(Math.max(l,b)<Math.min(r,t))edge(Math.min(r,t),depth)
  }
  disc(.386,.98)
  disc(.498,.55)
  box(-.042,.042,-h,0,.833)
  box(-.228,.228,-h,-.952*h,.905)
  box(-.486,.664,-.609*d,-.52*d,.58)
  box(.582,.678,-.646*d,-.578*d,.214)
  if(!edges.length)return []
  const path:[number,number][]=[[0,z]]
  edges.sort(([i],[j])=>i-j)
  edges.push([1,a])
  for(const [t,h] of edges){
    while(path.length>=2){
      const [i,b]=path.at(-2)!,[j,e]=path.at(-1)!
      if((t-i)*(e-b)>(h-b)*(j-i))break
      path.pop()
    }
    path.push([t,h])
  }
  return path.slice(1,-1).map(([t,q])=>add(add(start,diff(end,start),t),[s,0,c],q-z-(a-z)*t))
}

/** Bend over the edge of a tilted float or turned weight. Unfold
 * the axial section and remove contacts when they lift clear. */
function shoulders(eye:V3,sleeve:V3,axis:V3,towards:V3,owner:Part,pad:number){
  const v=diff(towards,eye),h=dot(v,axis),rise=dot(diff(sleeve,eye),axis)
  if(h>=pad)return []
  const across=add(v,axis,-h),reach=Math.hypot(...across)
  const span=reach>1e-8?times(across,1/reach):
    unit(cross(axis,Math.abs(axis[1])<.9?[0,1,0]:[1,0,0]))
  const d=owner.length
  const path=[[0,rise]]
  const arris=(x:number,y:number)=>{
    while(path.length>=2){
      const [a,b]=path.at(-2)!,[c,e]=path.at(-1)!
      if((x-a)*(e-b)>(y-b)*(c-a))break
      path.pop()
    }
    path.push([x,y])
  }
  if(owner.kind==='weight'){
    arris(.179*d+pad,pad)
    arris(.5*d+pad,pad-.18*owner.height)
    // When the next fitting is already against the side of the
    // barrel, wrapping right around the foot invents a second leg.
    if(reach>=.5*d+pad||h<=-owner.height-pad)arris(.5*d+pad,-owner.height-pad)
  }else arris(.5*d+pad,pad)
  arris(reach,h)
  return path.slice(1,-1).map(([x,y])=>add(add(eye,span,x),axis,y))
}

/** Gradients of the routed path with respect to the two body-local eyelets.
 * The travelling block contributes two legs, both with the velocity of B. */
export function cable(p:Part,a:V3,b:V3,spin=0,parts?:readonly Part[],up?:V3,back?:V3):Span {
  const section=(u:V3,v:V3)=>{const axis=diff(u,v);return {length:Math.hypot(...axis),gradient:unit(axis)}}
  if(flexible(p)){
    const tie=parts&&routedEye(p,parts)
    if(tie){
      const {owner,index}=tie,eye=index?b:a,end=index?a:b
      const crank=owner.kind==='waterwheel',stage=owner.kind==='stage'
      const slate=owner.kind==='clapper'
      const face=slate?Math.sign(mountedEye(owner,p.ends![index]!,parts)[2]):1
      const normal:V3=crank||slate?[Math.sin(owner.yaw)*face,0,Math.cos(owner.yaw)*face]:up??[0,1,0]
      const cap=Math.min(p.width*1.76,p.length*.201),pad=p.width*.58
      const ferrule=add(eye,normal,cap)
      const other=p.ends![1-index],load=other&&parts!.find(q=>q.id===other.part)
      const knot=(load?.kind==='weight'||slate&&load?.kind==='magnet')&&other?.body==='0'&&Math.abs(other.local[1]-load.height*.5)<1e-6
      const vertical=back??[0,1,0]
      const tip=knot?add(end,vertical,cap):end
      const guides=slate?[]:crank?overMill(p,owner,ferrule,tip):stage?overStage(p,owner,ferrule,tip):overTank(p,ferrule,tip,parts!)
      // A load travelling across the top may cover the place where
      // the free line crosses the rim. It bears directly on the turned
      // shoulder until it descends or clears the edge by a body length.
      if(stage&&knot&&guides.length===1&&tip[1]>=owner.pos[1]+owner.height+pad){
        const [x,y,z]=diff(add(end,vertical,-load!.height*.5),owner.pos)
        if(y>=owner.height&&Math.hypot(x,z)<owner.length*.5+Math.hypot(load!.height,load!.length))guides.pop()
      }
      // On contact, the turned load itself can cover a sliding point
      // on the tray. Slide along that edge to meet the exposed side.
      if(crank&&knot)while(guides.length){
        const delta=diff(guides.at(-1)!,end),y=dot(delta,vertical)
        const r=Math.hypot(...add(delta,vertical,-y))
        if(r>load!.length*.5+pad||y>pad||y<-load!.height-pad)break
        const corner=guides.at(-1)!
        if(Math.abs(dot(diff(corner,owner.pos),normal)-owner.width*.58-pad)<1e-6){
          const along:V3=[normal[2],0,-normal[0]]
          const dir=dot(vertical,along)<0?-1:1
          // Clear the envelope of the turned shoulder in the direction
          // of the head, keeping the strand under the tray on exit.
          const centre=add(end,vertical,-load!.height*.5)
          const shift=dir*(load!.length*.5+Math.abs(dot(vertical,along))*load!.height*.5+pad)-dot(diff(corner,centre),along)
          guides[guides.length-1]=add(corner,along,shift)
          break
        }
        guides.pop()
      }
      const head=crank||stage||slate?[]:shoulders(eye,ferrule,normal,guides[0]??tip,owner,pad)
      const tail=knot?shoulders(end,tip,vertical,guides.at(-1)??head[0]??ferrule,load!,p.width*.73):[]
      const points=[eye,ferrule,...head,...guides,...tail.slice().reverse(),tip]
      if(knot)points.push(end)
      const length=points.slice(1).reduce((sum,v,i)=>sum+section(v,points[i]).length,0)
      const first=section(head.at(-1)??ferrule,points[2+head.length]).gradient
      const last=section(tail.at(-1)??tip,points.at(-2-tail.length-Number(knot))!).gradient
      const rear=crank&&guides.length===2&&dot(diff(guides[1],owner.pos),normal)<-.91*owner.width
      const run={points,free:1+head.length+guides.length,wall:crank?0:guides.length,rear}
      return {length,a:index?last:first,b:index?first:last,run}
    }
    if(parts&&towIndex(p,parts)>=0){
      const via=a[1]<b[1]?ledge(p,a,b,parts):ledge(p,b,a,parts)
      if(via){
        const left=section(a,via),right=section(b,via)
        return {via,length:left.length+right.length,a:left.gradient,b:right.gradient}
      }
    }
    const c=section(a,b)
    return {length:c.length,a:c.gradient,b:times(c.gradient,-1)}
  }
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const local=([x,y,z]:V3):V3=>[c*x-s*z,y,s*x+c*z]
  const world=([x,y,z]:V3):V3=>[c*x+s*z,y,c*z-s*x]
  const u=local(diff(a,p.pos)),v=local(diff(b,p.pos))
  if(p.kind==='drum'){
    const {length,gradient}=drumRoute(p,u,spin)
    return {length,a:world(gradient),b:[0,0,0]}
  }
  if(p.kind==='tackle'){
    const load=p.ends?.[1]?.part
    const {length,left,gradient}=tackleRoute(p,u,v,blockShank(p,parts?.find(q=>q.id===load)))
    return {length,a:world(left.gradient),b:world(gradient)}
  }
  const {length,left,right}=pulleyRoute(p,u,v)
  return {length,a:world(left.gradient),b:world(right.gradient)}
}
