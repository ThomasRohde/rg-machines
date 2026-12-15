import { drawMeasure,playMeasure } from './measure.ts'
import { drawScale,playScale } from './gauge.ts'
import { drawMat,drawSpring,drawStop,playMat,playSpring,playStop } from './rebound.ts'
import { crimp,playDrum,playTackle } from './winch.ts'
import { drawBasket,drawStand,faces,machined,playPulley } from './hoist.ts'
import { cableCurve,divisions,towLine } from './cable-curve.ts'
import * as T from 'three/webgpu'
import type { BodySpec, Part } from '../model.ts'
import { swivelRadius } from '../props/wire-layout.ts'
import { sides } from '../props/rig.ts'
import type { Build } from './craft.ts'
import { drive,layer,strand } from './detail.ts'
import { ribbonEnds } from './wish.ts'

const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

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
  const r=w*.5,update=strand(g,m==='red'?'scarlet':'cord',divisions,12)
  const curve=cableCurve(),tow=towLine()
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
    let path:T.Vector3[]
    if(guide&&weight&&stock?.kind==='weight'&&Math.abs(part.ends![1-tab]!.local[1]-stock.height*.5)<1e-6){
      const inv=g.quaternion.clone().invert()
      const axis=vec(1).applyQuaternion(guide.quaternion).applyQuaternion(inv)
      const normal=up.clone().applyQuaternion(weight.quaternion).applyQuaternion(inv)
      path=tow(tab?b:a,tab?a:b,extra,floor,axis,normal,stock.height,stock.length,r)
      if(tab)path.reverse()
    }else path=curve(a,b,extra,1,floor)
    update(r,(v,u)=>v.copy(path[Math.round(u*divisions)]))
    ends.forEach((sleeve,i)=>{
      sleeve.position.copy(i?b:a)
      const swivel=tab>=0&&!!hosts?.[i]?.userData.tow
      if(swivel&&!swivels[i])swivels[i]=layer(g,b=>b.ball(swivelRadius(p),[0,0,0],'brass',24))
      if(swivels[i]){
        swivels[i].visible=swivel
        swivels[i].position.copy(sleeve.position)
      }
      sleeve.visible=!swivel
      const tangent=vec().subVectors(path[i?divisions-1:1],sleeve.position)
      sleeve.quaternion.setFromUnitVectors(up,tangent.lengthSq()?tangent.normalize():up)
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
