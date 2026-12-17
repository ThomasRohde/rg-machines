import type { Eyelet,Part,V3 } from '../model.ts'
import { tableBoard } from '../physics/surfaces.ts'
import { pin,reach,validPin } from './power-layout.ts'
import { localPoint } from './rig.ts'
import { baseplate } from './spotlight.ts'
import { add,between,diff,dot,times,unit } from './skin.ts'

export const plugPitch=.0126,plugRadius=.00545
export const leadSteps=(p:Part)=>Math.max(112,Math.min(2400,Math.ceil(p.length/.002)))
const magnitude=(v:V3)=>Math.sqrt(dot(v,v))
const pi=Math.PI
// First service winding. Keep equal-length jumpers on the same side of
// the threshold even after transforming both endpoints into room space.
const coilSlack=.62-1e-9

function socket(target:Part,e:Eyelet,level:number){
  const pos=localPoint(target,e.local)
  pos[1]+=plugPitch*(level+.5)
  return pos
}

const driveBoard=(p:Part)=>p.kind==='motor'||p.kind==='solenoid'||p.kind==='buzzer'
const normal=(p:Part):V3=>[Math.sin(p.yaw),0,Math.cos(p.yaw)]
type Adapter={levels:number,offset:V3,lay?:V3}
type CoilTails={left:V3[],right:V3[],entry:V3,front:V3,side:V3,depth:number,turn?:number}

// Preserve both clear tails from a short run. Lay the surplus between
// the boards, on opposing sides, away from moving loads and clamps.
function coilTails(p:Part,a:V3,b:V3,boards:(Part|undefined)[],yaw:number,lay?:V3):CoilTails|undefined{
  const i=boards.findIndex(p=>p?.kind==='battery')
  if(i<0)return
  const load=boards[1-i],cell=boards[i]!
  if(!load||!driveBoard(load)&&load.kind!=='spotlight')return
  const axis=diff(load.pos,cell.pos)
  const length=Math.hypot(axis[0],axis[2])
  if(length<(load.kind==='spotlight'?.17:.21))return
  const side:V3=[axis[0]/length,0,axis[2]/length]
  const out:V3=[-side[2],0,side[0]]
  const face=normal(load),across=dot(side,face)>.57
  const arm:V3=[face[2],0,-face[0]]
  const spot=load.kind==='spotlight'
  const rear=dot(arm,side)>0
  const forward=(pin(p.ends![i]!)===0)===rear
  const sign=spot?(forward?-1:1):across?(pin(p.ends![1-i]!)?1:-1):p.material==='red'?-1:1
  const front=times(out,sign*(dot(out,across?arm:face)>0?1:-1))
  // This short reserve is below the winding threshold. It supplies the
  // plug tangents without winding up a second length of cable.
  const shape=route({...p,length:magnitude(diff(a,b))+.037},[a,b],yaw,boards,lay).points
  if(i)shape.reverse()
  const at=(d:number)=>shape.findIndex(x=>dot(side,diff(x,cell.pos))>=d)
  // Leave enough straight cable to get past a large crank. Otherwise
  // bring the tails apart earlier to give a tall winding a smooth exit.
  const toe=spot?baseplate(load.length)[rear?'rear':'front']:0
  const mid=spot?(length+cell.length*.5-toe)*.5:length*.412
  // Start the lamp's two bends far enough apart to turn a full
  // 8 mm jacket through the gap without pinching the inner wall.
  const half=spot?(forward?.035:.042):load.kind==='motor'&&!across?.029:.053
  const start=at(mid-half),end=at(mid+half)
  if(start<4||end-start<3||end>shape.length-5)return
  // A full coil may be as tall as the yoke itself. Reserve space
  // outside its elbow even at the last layer of the winding.
  const slack=p.length-magnitude(diff(a,b))
  const clearance=spot?Math.max(Math.min(load.length*.675+.026,.124+.23*(slack-coilSlack)),forward?.124:.18):.124
  const room=Math.max(clearance,dot(front,diff(shape[start-1],cell.pos))+.046,
    dot(front,diff(shape[end],cell.pos))+.046)
  const entry=add(add(cell.pos,side,mid),front,room)
  entry[1]=Math.min(cell.pos[1],load.pos[1])+p.width*.5
  // Keep a long loop on the upper board. Reserve the rounded edge
  // and a cable radius. Use the long dimension for any extra length.
  const depth=Math.max(.032,(tableBoard.size[2]*.5-Math.max(room,dot(entry,front))-.011)*.5)
  return {left:shape.slice(0,start),right:shape.slice(end),front,entry,side,depth,turn:spot?.038:undefined}
}

/** Extra cable is laid in a service coil. Each level rests on the
 * previous one. The two tails leave tangent to the winding, never
 * radially across it. Solve the radius against the actual polygon. */
function serviceCoil(p:Part,a:V3,b:V3,depth:V3,flat:boolean,count:number,run?:CoilTails){
  const v=diff(b,a),d=p.length,r=p.width*.5
  const side=run?.side??unit([v[0],0,v[2]]),span=Math.abs(dot(v,side))
  if(d-magnitude(v)<coilSlack||d-span-Math.abs(v[1])<.49||span<.022)return
  let front:V3=[-side[2],0,side[0]]
  if(dot(front,depth)<0)front=times(front,-1)
  if(run)front=run.front
  const red=p.material==='red'
  // Widen a long service loop before it can form an unstable tower.
  const diameter=flat?.181:.119+(run?Math.max(0,Math.min(.08,(d-2)*.02)):0)
  const turns=Math.max(1,Math.ceil((d-span-(run ? .302 : 0))/(pi*diameter)))
  const middle=flat||span<.115?.5:red?.19:.81
  const floor=Math.min(a[1],b[1])-(flat?plugRadius:.028+.5*plugPitch)
  const foot=add(between(a,b,middle),front,span<.115?.076:flat?.048:red?.072:.054)
  foot[1]=Math.max(0,floor)+r
  const entry=run?.entry??foot
  // On a tight winding the nearest points on adjacent turns are
  // offset in angle. Leave room for both the incline and the tails.
  const pitch=p.width*(run?.turn&&d-span<1.17?1.091:1.035)
  const exit=add(entry,[0,pitch*turns,0])
  const path:V3[]=run?[...run.left]:[a]
  // Both insulating boots leave their posts horizontally and clear
  // the edge of the wooden base before the cable can bend down.
  const start=run?.left.at(-1)??(flat?a:add(a,front,.018)),end=run?.right[0]??(flat?b:add(b,front,.018))
  const leadIn=run?add(start,unit(diff(start,run.left.at(-3)!)),run.turn??.026):add(start,front,.011)
  const leadOut=run?add(end,unit(diff(end,run.right[2])),run.turn??.026):add(end,front,.011)
  const arc=(start:V3,c:V3,e:V3,end:V3)=>{
    for(let i=1;i<=48;i++){
      const u=i/48,l=between(start,c,u),m=between(c,e,u),n=between(e,end,u)
      path.push(between(between(l,m,u),between(m,n,u),u))
    }
  }
  const pre=add(add(entry,side,run?.turn?-.016:run?-.024:-.018),front,run?-.019:-.008)
  const post=add(add(exit,side,.024),front,run?-.019:-.013)
  arc(start,leadIn,add(pre,front,run?-.029:-.012),pre)
  arc(pre,add(pre,front,run?.012:.005),add(entry,side,-.011),entry)
  const steps=Math.max(200,turns*144)
  const countIn=path.length
  const winding=(radius:number)=>{
    const depth=run?Math.min(radius,run.depth):radius
    path.length=countIn
    for(let i=1;i<=steps;i++){
      const t=turns*i/steps,angle=t*2*pi
      const pt=add(add(entry,side,radius*Math.sin(angle)),front,depth*(1-Math.cos(angle)))
      pt[1]+=pitch*t
      path.push(pt)
    }
    arc(exit,add(exit,side,.015),add(post,front,run?.012:.008),post)
    if(run?.turn){
      // Drop the tail to the height of its socket before turning
      // back towards the lamp. Even the top of a long winding has
      // to pass below the crossbar and the other supply cable.
      const offset=dot(diff(post,leadOut),front)
      const elbow=add(leadOut,front,Math.min(offset*.42,.056))
      const neck=Math.min(.023,offset*.202)
      arc(post,add(post,front,-neck),add(elbow,front,neck),elbow)
      arc(elbow,add(elbow,front,-neck),leadOut,end)
    }else arc(post,add(post,front,run?-.029:-.013),leadOut,end)
    if(run)path.push(...run.right.slice(1))
    else if(!flat)path.push(b)
    return spacePoints(path,count)
  }
  let lo=0,hi=run?.18:.11
  for(let n=0;n<19;n++){
    const mid=(lo+hi)*.5
    if(lengthOf(winding(mid))<d)lo=mid
    else hi=mid
  }
  return winding(lo)
}

function lengthOf(path:V3[]){
  let distance=0
  for(let i=1;i<path.length;i++)distance+=magnitude(diff(path[i],path[i-1]))
  return distance
}

function spacePoints(path:V3[],n:number){
  const count=path.length-1,distance=[0]
  for(let i=1;i<=count;i++)distance[i]=distance[i-1]+magnitude(diff(path[i],path[i-1]))
  let j=0
  return Array.from({length:n+1},(_,i)=>{
    if(!i)return path[0]
    if(i===n)return path[count]
    const l=distance[count]*i/n
    while(j<count-1&&distance[j+1]<l)j++
    return between(path[j],path[j+1],(l-distance[j])/(distance[j+1]-distance[j]||1))
  })
}

export interface LeadRoute {
  points:V3[]
  pinned:boolean[]
  adapter?:Adapter
}

/** One transport path for the insulation, both strain reliefs and the
 * current tracer. Solve the length in metres, then sample at equal distance.
 * Short service loops lie on the bench. Mounted loops have an intentional
 * lay set by the lead's yaw, so the builder can dress them around the work. */
function route(p:Part,ends:(V3|undefined)[],yaw:number,boards:(Part|undefined)[],lay?:V3):LeadRoute {
  const pinned=ends.map(Boolean)
  const {length:d}=p,n=leadSteps(p),red=p.material==='red'
  const flat=!pinned.some(Boolean)
  if(flat){
    const span=Math.min(.46,d*(1-Math.min(.156,Math.max(0,d-.023)*2)))
    ends=[-.5,.5].map(s=>localPoint(p,[span*s,plugRadius,0]))
  }else if(!pinned.every(Boolean)){
    const i=+pinned[0],start=ends[1-i]!
    // Keep the correct plug on its post even when only B was attached.
    // Aim the dangling end out over the edge rather than through the box.
    const dest=localPoint(p,[(i-.5)*d,plugRadius,0])
    const delta=diff(dest,start)
    // Leave room for both elbows when the plug cannot reach the floor.
    const range=Math.max(.005,Math.min(d*.576,d-.023))
    const drop=Math.max(-range,Math.min(range,-delta[1]))
    const cap=.853+.057*Math.min(1,Math.max(0,(d-.052)/.032))
    const target=Math.min(Math.max(.45,Math.abs(drop)),cap*d,Math.max(.718*d,magnitude(delta)))
    const room=Math.sqrt(Math.max(0,target**2-drop**2))
    const axis:V3=[Math.cos(yaw),0,-Math.sin(yaw)],out:V3=[-axis[2],0,axis[0]]
    const x=dot(delta,axis)
    const z=Math.max(.041,Math.abs(dot(delta,out)),Math.abs(x)*.336)
    const v=unit(add(times(axis,x),out,z))
    ends[i]=add(start,[room*v[0],-drop,room*v[2]])
  }
  const [a,b]=ends as V3[],v=diff(b,a),span=magnitude(v)
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const depth:V3=[s,0,c],right:V3=[c,0,-s]
  const run=pinned.every(Boolean)&&d-span>=coilSlack?coilTails(p,a,b,boards,yaw,lay):undefined
  const coil=serviceCoil(p,a,b,depth,flat,n,run)
  if(run&&boards[1]?.kind==='battery')coil?.reverse()
  if(coil)return {points:coil,pinned}
  // Lay short parallel jumpers in separate planes. Wind up a steep
  // ascent vertically so the cable doesn't double back over its plug.
  const across=Math.abs(dot(v,right))
  const level=Math.abs(v[1])<.093*span&&d<span*1.022
  const height=red?(level?.86:.67):(level?.16:.287)
  const offset=red?(level?.512:.726):(level?.986:.955)
  let rise:V3=add(times(depth,offset),[0,height,0])
  if(flat)rise=times(depth,.393)
  else if(Math.abs(v[1])>.582*span&&across>.68*span)rise=[0,1,0]
  else if(Math.abs(dot(v,depth))>span*.67)rise=add(times(right,.403),[0,.912,0])
  // A pair of plugs directly below a low crank (or its hoist) has
  // a narrow open lane behind the swept disk. Carry the reserve up in
  // two vertical loops. A transverse winding needs a higher elbow
  // when the other post is behind it.
  const motor=pinned.every(Boolean)&&boards.find(b=>b?.kind==='motor')
  const peak=Math.max(.012,.5*Math.sqrt(Math.max(0,d*d-span*span)))
  const arch=motor&&span>.022&&Math.abs(dot(v,normal(motor)))<.009&&
    (peak>.036||Math.max(a[1],b[1])+peak+.008>motor.pos[1]+motor.height-motor.length*.5)
  // Tilt a medium bow towards the vertical before it hangs over
  // the edge of the worktop. Leave the short plug elbows alone.
  const spare=d-span,supply=boards.find(b=>b?.kind==='battery')
  if(!arch&&!lay&&spare>.138&&supply&&pinned.every(Boolean)&&boards.some(b=>b&&driveBoard(b)))
    rise[1]+=(spare-.138)*(red?8:4.7)
  if(lay&&lay[1]<.5&&spare>.16)lay=add(lay,[0,Math.min(2.45,(spare-.16)*6.06),0])
  // Only fold up at the motor end if both legs can clear the axle.
  // Change routing by spare length so matched cables change together.
  const gap=arch&&supply?magnitude(diff(motor.pos,supply.pos)):span
  const fold=arch?Math.max(.29*gap,2*(motor.height-.0425)):Infinity
  const long=arch&&spare>fold+1e-7&&span>=.06
  const over=boards.map((board,i)=>pinned.every(Boolean)&&
    (board?.kind==='solenoid'||board?.kind==='buzzer')&&dot(v,normal(board))*(i?1:-1)>.57*span)
  if(arch)rise=add([0,1,0],normal(motor),(red?-.0118:.0014)/peak)
  // A lead coming around the outside of a wing needs its full
  // outward bow at the post. An S bend can put it through the
  // gathered hem before turning back towards the socket.
  const wing=pinned.every(Boolean)&&boards.some((b,i)=>{
    if(b?.kind!=='curtains')return false
    const front=normal(b),other=diff(ends[1-i]!,b.pos)
    return dot(other,front)<0&&Math.abs(other[0]*front[2]-other[2]*front[0])>b.length*.5
  })
  // Lay paired jumpers low across a marquee. With a turned sign
  // a world-Z bow can run behind the first leaf as it swings down.
  // Choose the audience side in the sign frame, separating the two
  // plugs with shallow, opposing rises. Keep vertical feeders free.
  const marquee=pinned.every(Boolean)&&boards.find(b=>b?.kind==='sign')
  if(marquee&&!arch&&!lay&&Math.abs(v[1])<span*.22){
    const out=normal(marquee)
    const lift=Math.min(1,.125/peak)
    const feed=supply?pin(p.ends![boards.indexOf(supply)]!)===0:red
    if(Math.abs(dot(v,out))<span*.75)
      lay=add(out,[0,lift*(feed?.062:-.119),0])
    else{
      // When the boards face each other the positive lead can
      // cross the return. Pass above it with a separate elbow.
      const along:V3=[out[2],0,-out[0]]
      lay=add(along,[0,feed?.396:-Math.min(.267,.014/peak),0])
    }
  }
  // Jumpers to a lamp beside its supply need the front of the base
  // in the lamp's own frame. Lift the lead from the far plug over the
  // battery switch, then keep both lanes under the yoke.
  const lamp=supply&&pinned.every(Boolean)&&boards.find(b=>b?.kind==='spotlight')
  if(lamp&&supply&&!lay&&Math.abs(v[1])<.001&&Math.abs(dot(v,normal(lamp)))<span*.5){
    const feed=pin(p.ends![boards.indexOf(supply)]!)===0
    const front=normal(lamp)
    const right=dot(diff(lamp.pos,supply.pos),[front[2],0,-front[0]])>0
    lay=add(front,[0,(feed===right?.012:-.008)/peak,0])
  }
  const twist=times(depth,arch||wing?0:flat?.456:v[1]<-.086*span&&across>.94*span?-.114:.092)
  const count=n*2
  const bow=Array.from({length:count+1},(_,i)=>{
    const u=i/count
    if(lay)return times(lay,Math.sin(pi*u))
    if(over[0]||over[1]){
      const x=over[0]?u:1-u
      const head=boards[over[0]?0:1]!,c=Math.cos(head.yaw),s=Math.sin(head.yaw)
      const bow=(1-(1-x)**13)*(1-x)*(1+.36*x)
      const side=(pin(p.ends![over[0]?0:1]!)?1:-1)*.008/peak
      const bank=red?.14:0
      return times([c*side,1+bank*x,-s*side],bow)
    }
    return add(times(rise,Math.sin(pi*u)),twist,Math.sin(2*pi*u))
  })
  const line=bow.map((_,i)=>{
    const u=i/count
    if(!long)return between(a,b,u)
    // Keep the first vertical run on its own side of the hub.
    const x=boards[0]===motor?u:1-u
    const elbow=.0069/span
    const l=elbow*(1-(1-x)**38)+(1-elbow)*x**4*(4-3*x)
    return between(a,b,boards[0]===motor?l:1-l)
  })
  const path=Array<V3>(count+1)
  path[0]=a
  path[count]=b
  function measure(curve:number){
    for(let i=1;i<count;i++){
      path[i]=add(line[i],bow[i],curve)
    }
    if(!flat){
      // A plug leaves its socket sideways. Turn through a broad elbow
      // before rising to the next terminal or dropping to a lower board.
      for(const i of [0,1]){
        const k=Math.min(Math.floor(count*.33),Math.ceil(count*(over[i]?.012:long?.017:.036)/d))
        const end=i?b:a,at=(j:number)=>i?count-j:j
        const delta=diff(path[at(1)],end)
        const steep=Math.max(0,Math.min(1,(Math.abs(delta[1])/(magnitude(delta)||1)-.78)/.107))
        const cant=pinned[i]?Math.max(0,Math.min(.202,delta[1]/(magnitude(delta)||1))):0
        delta[1]=0
        const outlet=arch?times(v,(i?-1:1)/span):unit(add(unit(delta),depth,over[i]?0:1.63*steep))
        const tangent=unit(add(outlet,[0,cant,0]))
        for(let j=1;j<k;j++){
          const u=Math.max(0,(j/k-.255)/.745)
          path[at(j)]=between(add(end,tangent,d*j/count),path[at(j)],u*u*(3-2*u))
        }
      }
    }
    return lengthOf(path)
  }
  let lo=0,hi=d
  if(span<d)for(let i=0;i<24;i++){
    const mid=(lo+hi)*.5
    if(measure(mid)<d)lo=mid
    else hi=mid
  }
  measure(lo)
  return {points:spacePoints(path,n),pinned}
}

// A taut lead cannot go through a winding or a second plug.
// Stack matching socket extensions under both right-angle plugs,
// preserving their separation and the cable's measured length.
function adapters(p:Part,length:number|undefined,boards:(Part|undefined)[]):Adapter|undefined{
  if(length===undefined||length>p.length+.0001||length<.075)return
  const i=boards.findIndex(b=>b?.kind==='battery')
  if(i<0)return
  const load=boards[1-i]!,supply=boards[i]!
  if(load.kind==='spotlight'&&Math.abs(supply.pos[1]-load.pos[1])<.001&&p.length-length<.011-1e-8){
    const out=normal(load)
    if(Math.abs(dot(diff(load.pos,supply.pos),out))<length*.5){
      const far=pin(p.ends![i]!)
      const offset=times(out,far?.044:.018)
      const peak=Math.max(.012,.5*Math.sqrt(Math.max(0,p.length**2-length**2)))
      return {levels:1,offset,lay:add(out,[0,far?0:-.023/peak,0])}
    }
  }
  if(!driveBoard(load))return
  const v=diff(load.pos,supply.pos),front=normal(load)
  const across=dot(v,front)>.57*length
  if(across&&load.kind==='motor'){
    // Leave the two opposite sides of the motor stand.
    const s=pin(p.ends![1-i]!)?1:-1
    const out:V3=[s*front[2],0,-s*front[0]]
    return {levels:1,offset:times(out,.021),lay:add(out,[0,.31,0])}
  }
  const slack=p.length-length
  if(slack>=.0209||!across&&slack>=.004&&
    (p.width<.006||load.kind==='motor'||slack>=.011))return
  const x=dot(v,[Math.cos(supply.yaw),0,-Math.sin(supply.yaw)])
  const far=(x>0)===(pin(p.ends![i]!)===0)
  if(across)return {levels:far?4:3,offset:[0,0,0]}
  // Two parallel jumpers on the same centre line need separate lanes.
  const offset:V3=far?[0,0,0]:times(front,load.kind==='motor'?-.014:.014)
  return {levels:far?2:1,offset,lay:[0,1,0]}
}

/** Terminals on electrical devices are all fixed. Allocate the sockets in
 * document order, skipping a disconnected far plug, once per design edit. */
export function dressLeads(parts:Part[]){
  const routes=new Map<string,LeadRoute>()
  if(!parts.some(p=>p.kind==='lead'))return routes
  const devices=new Map(parts.map(p=>[p.id,p]))
  const used=new Map<string,{level:number,offset:V3}>()
  for(const p of parts){
    if(p.kind!=='lead')continue
    const length=reach(p,parts)
    const boards=p.ends!.map(e=>e?devices.get(e.part):undefined)
    const adapter=adapters(p,length,boards)
    let yaw=0
    const ends=p.ends!.map((e,i)=>{
      if(!e||i&&length!==undefined&&length>p.length+.0001)return
      const board=boards[i]
      if(!board||!validPin(board,e))return
      const id=e.part+':'+pin(e),base=used.get(id)
      const level=(base?.level??0)+(adapter?.levels??0)
      const offset=add(base?.offset??[0,0,0],adapter?.offset??[0,0,0])
      used.set(id,{level:level+1,offset})
      yaw=board.yaw
      return add(socket(board,e,level),offset)
    })
    // For a battery feeding a load, assign lanes by the actual supply
    // post. Two jumpers of the same colour must still have distinct
    // paths. Keep point order for the caller's current direction.
    const supply=boards.findIndex(p=>p?.kind==='battery')
    const drive=supply>=0&&ends.every(Boolean)&&
      driveBoard(boards[1-supply]!)&&
      parts.some(q=>q!==p&&q.kind==='lead'&&q.ends!.some(e=>e?.part===boards[supply]!.id)&&
        q.ends!.some(e=>e?.part===boards[1-supply]!.id))
    const reverse=drive&&supply===1
    const cable:Part=drive?{...p,material:pin(p.ends![supply]!)?'rubber':'red',
      ends:reverse?[p.ends![1],p.ends![0]]:p.ends}:p
    const path=route(cable,reverse?ends.reverse():ends,yaw,reverse?boards.reverse():boards,adapter?.lay)
    if(reverse)path.points.reverse()
    routes.set(p.id,{...path,adapter})
  }
  return routes
}
