import type { Eyelet,Part,V3 } from '../model.ts'
import { pin,reach,validPin } from './power-layout.ts'
import { localPoint } from './rig.ts'
import { add,between,diff,dot,times,unit } from './skin.ts'

export const plugPitch=.0126,plugRadius=.00545
export const leadSteps=(p:Part)=>Math.max(112,Math.min(2400,Math.ceil(p.length/.002)))
const magnitude=(v:V3)=>Math.sqrt(dot(v,v))
const pi=Math.PI

function socket(target:Part,e:Eyelet,level:number){
  const pos=localPoint(target,e.local)
  pos[1]+=plugPitch*(level+.5)
  return pos
}

/** Extra cable is laid in a service coil. Each level rests on the
 * previous one. The two tails leave tangent to the winding, never
 * radially across it. Solve the radius against the actual polygon. */
function serviceCoil(p:Part,a:V3,b:V3,depth:V3,flat:boolean,count:number){
  const v=diff(b,a),d=p.length,r=p.width*.5
  const side=unit([v[0],0,v[2]]),span=dot(v,side)
  if(d-magnitude(v)<.62||d-span-Math.abs(v[1])<.49||span<.022)return
  let front:V3=[-side[2],0,side[0]]
  if(dot(front,depth)<0)front=times(front,-1)
  const red=p.material==='red'
  const turns=Math.ceil((d-span)/(pi*(flat?.181:.119)))
  const middle=flat||span<.115?.5:red?.19:.81
  const floor=Math.min(a[1],b[1])-(flat?plugRadius:.028+.5*plugPitch)
  const entry=add(between(a,b,middle),front,span<.115?.076:flat?.048:red?.072:.054)
  entry[1]=Math.max(0,floor)+r
  const exit=add(entry,[0,p.width*1.035*turns,0])
  const path:V3[]=[a]
  // Both insulating boots leave their posts horizontally and clear
  // the edge of the wooden base before the cable can bend down.
  const start=flat?a:add(a,front,.018),end=flat?b:add(b,front,.018)
  const leadIn=add(start,front,.011),leadOut=add(end,front,.011)
  const arc=(start:V3,c:V3,e:V3,end:V3)=>{
    for(let i=1;i<=48;i++){
      const u=i/48,l=between(start,c,u),m=between(c,e,u),n=between(e,end,u)
      path.push(between(between(l,m,u),between(m,n,u),u))
    }
  }
  const pre=add(add(entry,side,-.018),front,-.008)
  const post=add(add(exit,side,.024),front,-.013)
  arc(start,leadIn,add(pre,front,-.012),pre)
  arc(pre,add(pre,front,.005),add(entry,side,-.011),entry)
  const steps=Math.max(200,turns*144),pitch=p.width*1.035
  const winding=(radius:number)=>{
    path.length=97
    for(let i=1;i<=steps;i++){
      const t=turns*i/steps,angle=t*2*pi
      const pt=add(add(entry,side,radius*Math.sin(angle)),front,radius*(1-Math.cos(angle)))
      pt[1]+=pitch*t
      path.push(pt)
    }
    arc(exit,add(exit,side,.015),add(post,front,.008),post)
    arc(post,add(post,front,-.013),leadOut,end)
    if(!flat)path.push(b)
    return spacePoints(path,count)
  }
  let lo=0,hi=.11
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
}

/** One transport path for the insulation, both strain reliefs and the
 * current tracer. Solve the length in metres, then sample at equal distance.
 * Short service loops lie on the bench. Mounted loops have an intentional
 * lay set by the lead's yaw, so the builder can dress them around the work. */
function route(p:Part,ends:(V3|undefined)[],yaw:number):LeadRoute {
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
  const coil=serviceCoil(p,a,b,depth,flat,n)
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
  const twist=times(depth,flat?.456:v[1]<-.086*span&&across>.94*span?-.114:.092)
  const count=n*2
  const bow=Array.from({length:count+1},(_,i)=>{
    const u=i/count
    return add(times(rise,Math.sin(pi*u)),twist,Math.sin(2*pi*u))
  })
  const line=bow.map((_,i)=>between(a,b,i/count))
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
      const k=Math.min(Math.floor(count*.33),Math.ceil(count*.036/d))
      for(const i of [0,1]){
        const end=i?b:a,at=(j:number)=>i?count-j:j
        const delta=diff(path[at(1)],end)
        const steep=Math.max(0,Math.min(1,(Math.abs(delta[1])/(magnitude(delta)||1)-.78)/.107))
        const cant=pinned[i]?Math.max(0,Math.min(.202,delta[1]/(magnitude(delta)||1))):0
        delta[1]=0
        const tangent=unit(add(unit(add(unit(delta),depth,1.63*steep)),[0,cant,0]))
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

/** Terminals on electrical devices are all fixed. Allocate the sockets in
 * document order, skipping a disconnected far plug, once per design edit. */
export function dressLeads(parts:Part[]){
  const routes=new Map<string,LeadRoute>()
  if(!parts.some(p=>p.kind==='lead'))return routes
  const devices=new Map(parts.map(p=>[p.id,p]))
  const used=new Map<string,number>()
  for(const p of parts){
    if(p.kind!=='lead')continue
    const length=reach(p,parts)
    let yaw=0
    const ends=p.ends!.map((e,i)=>{
      if(!e||i&&length!==undefined&&length>p.length+.0001)return
      const board=devices.get(e.part)
      if(!board||!validPin(board,e))return
      const id=e.part+':'+pin(e),level=used.get(id)??0
      used.set(id,level+1)
      yaw=board.yaw
      return socket(board,e,level)
    })
    routes.set(p.id,route(p,ends,yaw))
  }
  return routes
}
