import { drawMeasure,playMeasure } from './measure.ts'
import { drawScale,playScale } from './gauge.ts'
import { drawMat,drawSpring,drawStop,playMat,playSpring,playStop } from './rebound.ts'
import { crimp,playDrum,playTackle } from './winch.ts'
import { drawBasket,drawStand,faces,machined,playPulley } from './hoist.ts'
import { cable,routedEye,towIndex } from '../props/cables.ts'
import { boltStock } from '../props/wish-layout.ts'
import { cableCurve,cordSides,divisions,routedDrape,tieCurve,towLine,haulLine } from './cable-curve.ts'
import * as T from 'three/webgpu'
import type { BodySpec, Part } from '../model.ts'
import { swivelRadius } from '../props/wire-layout.ts'
import { lip } from '../props/water-layout.ts'
import { sides } from '../props/rig.ts'
import type { Build } from './craft.ts'
import { drive,layer,strand } from './detail.ts'
import { ribbonEnds } from './wish.ts'

const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

// A crank can drop its weight into the receiving tank. Constrain
// the free loop on the side of the glass occupied by its end. Fade
// the constraint above the rim, where the line lifts clear.
function receivers(parts:Part[],g:T.Group,end:T.Vector3,pad:number){
  const inv=g.quaternion.clone().invert()
  const guards:((q:T.Vector3)=>void)[]=[]
  for(const p of parts){
    if(p.kind!=='tank')continue
    const origin=vec(...p.pos).sub(g.position).applyQuaternion(inv)
    const top=origin.y+p.height+pad
    if(end.y<origin.y||end.y>top+p.width)continue
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    const l=vec(c,0,-s).applyQuaternion(inv),w=vec(s,0,c).applyQuaternion(inv)
    const v=end.clone().sub(origin)
    const x=v.dot(l),z=v.dot(w),a=p.length*.5,b=p.width*.5
    if(Math.abs(x)>a+p.width||Math.abs(z)>b+p.length)continue
    const wall=lip(p)+pad
    if(Math.abs(x)<a&&Math.abs(z)<b){
      guards.push(q=>{
        const above=Math.max(0,q.y-top)+Math.max(0,end.y-top)*2
        v.subVectors(q,origin)
        const i=v.dot(l),j=v.dot(w)
        q.addScaledVector(l,-Math.sign(i)*Math.max(0,Math.abs(i)-a+wall-above))
        q.addScaledVector(w,-Math.sign(j)*Math.max(0,Math.abs(j)-b+wall-above))
      })
    }else{
      const across=Math.abs(x)-a>Math.abs(z)-b
      const axis=across?l:w,other=across?w:l
      axis.multiplyScalar(Math.sign(across?x:z))
      guards.push(q=>{
        v.subVectors(q,origin)
        if(Math.abs(v.dot(other))>(across?b:a)+pad)return
        const reach=(across?a:b)+pad-Math.max(0,q.y-top)
        if(v.dot(axis)>0)q.addScaledVector(axis,Math.max(0,reach-v.dot(axis)))
      })
    }
  }
  return (q:T.Vector3)=>{for(const guard of guards)guard(q)}
}

// Sample the board and any guide strips under a curtain tie. The
// width of a station covers half a step on each side in the stock's
// local axes, so even a narrow strip between two samples bears load.
function bearings(g:T.Group,parts:Part[],groups:Map<string,T.Group>,low:number,pad:number){
  const inv=g.quaternion.clone().invert(),floor=pad-g.position.y
  const stock=parts.filter(p=>p.kind==='support'&&p.pos[1]+p.height<=low+g.position.y).map(p=>{
    const a=vec(...p.pos).sub(g.position).applyQuaternion(inv),c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    return {a,top:a.y+p.height+pad,l:p.length*.5+pad,w:p.width*.5+pad,
      x:vec(c,0,-s).applyQuaternion(inv),z:vec(s,0,c).applyQuaternion(inv)}
  })
  // A sliding load can intercept the running line while the board is
  // paying it out. Include the tilted extent of the falling cube.
  for(const p of parts){
    if(p.kind!=='ice')continue
    const load=groups.get(p.id+':0')
    if(!load)continue
    const a=load.position.clone().sub(g.position).applyQuaternion(inv)
    const spin=inv.clone().multiply(load.quaternion)
    const size=vec()
    for(const axis of [vec(1),vec(0,1),vec(0,0,1)]){
      const {x,y,z}=axis.applyQuaternion(spin)
      size.add(vec(Math.abs(x),Math.abs(y),Math.abs(z)))
    }
    size.multiplyScalar(p.length*.39).addScalar(p.length*.11+pad)
    if(a.y<low)stock.push({a,top:a.y+size.y,l:size.x,w:size.z,x:vec(1),z:vec(0,0,1)})
  }
  const v=vec()
  return (q:T.Vector3,step:T.Vector3)=>{
    let y=floor
    for(const {a,top,l,w,x,z} of stock){
      if(top<=y)continue
      v.subVectors(q,a)
      const dx=Math.abs(v.dot(x))-l-.51*Math.abs(step.dot(x))
      const dz=Math.abs(v.dot(z))-w-.51*Math.abs(step.dot(z))
      y=Math.max(y,top-.89*Math.max(0,dx,dz))
    }
    return y
  }
}

export function drawWire(b:Build,p:Part,body:BodySpec) {
  const fixed=body.motion==='fixed'
  switch(p.kind){
    case 'cord':break
    case 'pulley':case 'tackle':return drawStand(b,p,body)
    case 'drum':
      if(fixed)return drawStand(b,p,body)
      machined(b,p)
      crimp(b,p)
      return faces(b,p)
    case 'basket':return drawBasket(b,p,body)
    case 'measure':return drawMeasure(b,p,body)
    case 'trampoline':return drawMat(b,p,body)
    case 'spring':return drawSpring(b,p,body)
    case 'doorstop':return drawStop(b,p,body)
    case 'springscale':return drawScale(b,p,body)
  }
}

function rigLines(g:T.Group,p:Part) {
  const {width:w,material:m}=p
  const r=w*.5,update=strand(g,m==='red'?'scarlet':'cord',divisions,cordSides)
  const curve=cableCurve(),swag=tieCurve(),drape=routedDrape(),tow=towLine(),haul=haulLine()
  const swivels:T.Group[]=[]
  const cap=Math.min(1.82*w,p.length*.208)
  const ends=sides.map(()=>layer(g,b=>{
    b.cylinder(w*.694,cap,[0,cap*.345,0],'brass',28)
    for(const f of [.06,.65])b.cylinder(w*.737,cap*.106,[0,cap*f,0],'bronze',28)
    b.cylinder(w*.61,cap*.145,[0,cap*.871,0],'brassRim',28)
  }))
  const up=vec(0,1,0)
  drive(g,p,(part,groups)=>{
    const [a,b]=ribbonEnds(g,groups,part)
    if(!part.ends?.[0])a.y=w*.745
    if(!part.ends?.[1])b.y=w*.745
    const hosts=part.ends?.map(e=>e&&e.body==='0'?groups.get(e.part+':0'):undefined)
    const tab=hosts?.findIndex(host=>host?.userData.tow?.kind==='measure')??-1
    const weight=hosts?.[1-tab]
    const stock=weight?.userData.tow
    const extra=Math.max(0,p.length-a.distanceTo(b)),floor=r-g.position.y
    const guide=hosts?.[tab]
    const parts:Part[]=g.userData.routing??[]
    const cart=towIndex(part,parts),deck=hosts?.[cart]
    const tie=routedEye(part,parts)
    const curtain=part.ends?.findIndex(e=>e&&e.body!=='base'&&parts.some(q=>q.id===e.part&&q.kind==='curtains'))??-1
    let path:T.Vector3[],socket=-1,hasCap=false
    if(tie&&hosts?.[tie.index]){
      const {index,owner}=tie
      const inv=g.quaternion.clone().invert()
      const world=(v:T.Vector3)=>v.clone().applyQuaternion(g.quaternion).add(g.position).toArray()
      const normal=up.clone().applyQuaternion(hosts[index]!.quaternion)
      const other=hosts[1-index],load=parts.find(q=>q.id===part.ends![1-index]?.part)
      const slate=owner.kind==='clapper'
      const axis=other&&up.clone().applyQuaternion(other.quaternion)
      const route=cable(part,world(a),world(b),0,parts,normal.toArray(),axis?.toArray())
      const {points,free,wall,rear}=route.run!
      const run=points.map(x=>vec(...x).sub(g.position).applyQuaternion(inv))
      const end=part.ends![1-index]
      const tip=other&&end&&(load?.kind==='weight'||slate&&load?.kind==='magnet')&&Math.abs(end.local[1]-load.height*.5)<1e-6?
        {axis:axis!.applyQuaternion(inv),radius:Math.hypot(load.length,load.height)*.5+w,half:load.height*.5,head:.173*load.length}:undefined
      const mill=owner.kind==='waterwheel'?{
        origin:hosts[index]!.position.clone().sub(g.position).applyQuaternion(inv),
        d:owner.length,w:owner.width,h:owner.height,pad:w*.58,
        glass:receivers(parts,g,run.at(-1)!,w*.58)}:undefined
      const stage=owner.kind==='stage'?{
        centre:vec(...owner.pos).sub(g.position).applyQuaternion(inv),
        width:w,radius:owner.length*.5,direction:owner.tune!.speed<0?-1:1,height:owner.height+w*.58}:undefined
      if(stage||slate){socket=index;hasCap=!!tip}
      path=drape(run,free,wall,Math.max(0,p.length-route.length),floor,mill,rear,tip,stage,slate?w:undefined)
      if(index)path.reverse()
    }else if(curtain>=0&&parts.length&&part.ends!.every(Boolean)){
      const owner=parts.find(q=>q.id===part.ends![curtain]!.part)!
      const normal=vec(Math.sin(owner.yaw),0,Math.cos(owner.yaw)).applyQuaternion(g.quaternion.clone().invert())
      const side=vec(a.z-b.z,0,b.x-a.x)
      if(!side.lengthSq())side.copy(normal)
      side.normalize()
      // Keep excess on the same side of the cloth as the load.
      if(side.dot(normal)*vec().subVectors(curtain?a:b,curtain?b:a).dot(normal)<0)side.negate()
      path=swag(a,b,p.length,side,bearings(g,parts,groups,Math.min(a.y,b.y),r*1.17))
    }else if(deck){
      const world=(v:T.Vector3)=>v.clone().applyQuaternion(g.quaternion).add(g.position).toArray()
      const route=cable(part,world(a),world(b),0,parts)
      const inv=g.quaternion.clone().invert()
      const corner=route.via&&vec(...route.via).sub(g.position).applyQuaternion(inv)
      const facing=vec(1).applyQuaternion(deck.quaternion).applyQuaternion(inv)
      path=haul(cart?b:a,cart?a:b,Math.max(0,p.length-route.length),floor,facing,corner)
      if(cart)path.reverse()
    }else if(guide&&weight&&stock?.kind==='weight'&&Math.abs(part.ends![1-tab]!.local[1]-stock.height*.5)<1e-6){
      const inv=g.quaternion.clone().invert()
      const axis=vec(1).applyQuaternion(guide.quaternion).applyQuaternion(inv)
      const normal=up.clone().applyQuaternion(weight.quaternion).applyQuaternion(inv)
      path=tow(tab?b:a,tab?a:b,extra,floor,axis,normal,stock.height,stock.length,r)
      if(tab)path.reverse()
    }else path=curve(a,b,extra,1,floor)
    update(r,(v,u)=>v.copy(path[Math.round(u*divisions)]))
    ends.forEach((sleeve,i)=>{
      sleeve.scale.y=(socket===i||socket>=0&&hasCap) ? .426 : 1
      sleeve.position.copy(tie?path[i?divisions:0]:i?b:a)
      const swivel=tab>=0&&!!hosts?.[i]?.userData.tow
      if(swivel&&!swivels[i])swivels[i]=layer(g,b=>b.ball(swivelRadius(p),[0,0,0],'brass',24))
      if(swivels[i]){
        swivels[i].visible=swivel
        swivels[i].position.copy(sleeve.position)
      }
      sleeve.visible=!swivel
      const tangent=vec().subVectors(path[i?divisions-1:1],sleeve.position)
      const dir=tangent.lengthSq()?tangent.normalize():up
      sleeve.quaternion.setFromUnitVectors(up,dir)
      if(deck){
        const end=part.ends![i]!,host=parts.find(v=>v.id===end.part)!
        // The eye is on the centreline. Let the ferrule emerge from
        // the stud or the sliding rod, including on an oblique pull.
        const inset=i===cart?host.length*.021:
          host.kind==='bolt'&&Math.abs(end.local[0]-.475*host.length)<.001?boltStock(host).r:0
        sleeve.position.addScaledVector(dir,Math.min(cap*1.65,inset*.93))
      }
    })
  })
}

export function playWire(g:T.Group,p:Part,body:BodySpec) {
  if(p.kind==='doorstop'&&body.motion==='hinge')return playStop(g,p)
  if(body.motion!=='fixed')return
  if(p.kind==='pulley')return playPulley(g,p)
  if(p.kind==='drum')return playDrum(g,p)
  if(p.kind==='tackle')return playTackle(g,p)
  if(p.kind==='cord')return rigLines(g,p)
  if(p.kind==='spring')return playSpring(g,p)
  if(p.kind==='trampoline')return playMat(g,p)
  if(p.kind==='springscale')return playScale(g,p)
  if(p.kind==='measure')return playMeasure(g,p)

}
