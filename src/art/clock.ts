import * as T from 'three/webgpu'
import type { BodySpec, Part, Take, V3 } from '../model.ts'
import { face, rotateX, sides, turn } from '../props/rig.ts'
import { driveAxis, inputPort, tau } from '../props/gearing.ts'
import { journal, toothed } from '../props/teeth.ts'
import { springMotor, transmissionStock } from './gears.ts'
import { orbit } from '../props/clock-layout.ts'
import { Build, front } from './craft.ts'
import { drive, layer, ring, solid, stock, tube } from './detail.ts'
import { ribbonEnds } from './wish.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI,zero:V3=[0,0,0],up=rotateX(-pi/2)
const style=(p:Part)=>p.material==='red'?'scarlet':p.material
const other=(m:Surface)=>m==='brass'?'steel':'brass'

function relief(b:Build,shape:T.Shape,height:number,m:Surface,lip:number) {
  shape.closePath()
  b.add(new T.ExtrudeGeometry(shape,{depth:height-2*lip,bevelSize:lip,bevelThickness:lip,
    bevelSegments:1,curveSegments:26}).translate(0,0,-height*.5+lip),m)
}
function hub(b:Build,r:number,t:number,m:Surface){
  b.at(zero,front,()=>{
    b.cylinder(r,t,zero,m)
    b.cylinder(r*.7,t*1.12,zero,'bronze')
  })
  b.screw([0,0,t*.56],r*.433,front,'steel')
}
function cog(b:Build,r:number,t:number,m:Surface,n:number,offset:number){
  const pitch=tau/n
  const outline=new T.Shape()
  const profile=[[0,.84],[.81,1],[.914,1],[.938,.84]]
  const lip=Math.min(r*.013,t*.074)
  for(let j=0;j<n;j++)for(const [da,depth] of profile){
    const a=offset+(j+da)*pitch
    const x=(r*depth-lip)*Math.cos(a),y=(r*depth-lip)*Math.sin(a)
    if(!j&&da===profile[0][0])outline.moveTo(x,y)
    else outline.lineTo(x,y)
  }
  const hole=new T.Path()
  hole.absarc(0,0,r*.602,0,tau,true)
  outline.holes.push(hole)
  relief(b,outline,t,m,lip)
  const spokes=5
  for(let i=0;i<spokes;i++)b.at(zero,turn(tau*i/spokes),()=>{
    b.box([r*.116,r*.571,t*.75],[0,r*.391,0],m,lip)
    b.screw([0,r*.692,t*.5],r*.032,front,other(m))
  })
  ring(b,[0,0,t*.5],r*.629,r*.021,m)
  hub(b,r*.232,t*1.56,other(m))
}

/** The valleys are open slots. The driver pin runs between their flanks. */
function star(b:Build,d:number,n:number,m:Surface) {
  const shape=new T.Shape(),pitch=tau/n
  const r=d*.987*Math.cos(pitch*.5),start=d*(1-Math.sin(pitch*.5)-.044)
  const t=d*.034
  for(let i=0;i<n;i++){
    const a=pi+pitch*(i+.5)
    const point=(x:number,y:number,first=false)=>{
      const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a)
      if(first)shape.moveTo(u,v)
      else shape.lineTo(u,v)
    }
    point(start,-t,!i)
    point(start-t*.47,-t*.8)
    point(start-t*.47,t*.8)
    point(start,t)
    point(r,t)
    for(let j=0;j<=12;j++){
      const delta=.081+(pitch-.162)*j/12
      const rim=r*(1-.191*Math.sin(j*pi/12)**1.17)
      point(rim*Math.cos(delta),rim*Math.sin(delta))
    }
    point(r*Math.cos(pitch)+t*Math.sin(pitch),r*Math.sin(pitch)-t*Math.cos(pitch))
  }
  relief(b,shape,d*.056,m,d*.003)
  hub(b,d*.134,d*.103,'brass')
  for(let i=0;i<n;i++)b.at(zero,turn(pitch*i),()=>{
    b.screw([r*.61,0,d*.029],d*.028,front,other(m))
    b.box([r*.197,r*.031,d*.008],[r*.385,0,d*.028],'brassRim',d*.003)
  })
}
function meter(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height,k=p.tune!,n=k.slots
  const {feedX}=orbit(p)
  if(body.motion==='fixed'){
    stock(b,p,body,{pillar:'brass',foot:'walnut',crown:'walnut',shelf:'maple',rim:'brass',glass:'clear',guide:'clear',
      shoe:'maple',mast:'walnut',bridge:'walnut',bearing:'brass'})
    b.screw([-d*.5,h+.519*d,-d*1.23],d*.049)
    for(const y of [.137,.198])b.box([d*.142,d*.039,d*.14],[-d*.5,y*d,-d*1.231],'brass')
    for(const s of sides)for(const z of sides)
      b.cylinder(d*.019,d*1.1,[feedX+s*.135*d,h+.673*d,z*d*.135],'brass')
    for(const y of [.191,1.197])ring(b,[feedX,h+d*y,0],d*.172,d*.028,'bronze',face)
    for(const y of [.12,.164])ring(b,[d*.5,d*y,0],d*.116,d*.024,'bronze',face)
    b.cylinder(d*.17,h-d*.092,[d*.5,(h-d*.092)*.5,0],'brass')
    b.cylinder(d*.957,d*.032,[d*.5,h-d*.154,0],'walnut')
    return
  }
  if(body.key.endsWith(':0')){
    const r=d*Math.sin(pi/n)
    b.cylinder(r+d*.027,d*.073,zero,'walnut',56)
    ring(b,[0,d*.034,0],r*.863,d*.012,'brass',face)
    b.cylinder(d*.093,d*.251,[0,d*.061,0],'brass')
    if(k.engaged){
      b.cylinder(d*.023,d*.139,[-r,d*.094,0],'steel')
      b.cylinder(d*.033,d*.018,[-r,d*.168,0],'scarlet')
    }
    return
  }
  for(const s of body.shapes) {
    if(s.tag==='pocket')solid(b,s,'teal',.042)
    if(s.tag==='pan')solid(b,s,'forest')
  }
  b.cylinder(d*.104,d*.264,[0,d*.195,0],'bronze')
  b.at([0,.314*d,0],up,()=>star(b,d,n,style(p)))
}

function stands(b:Build,p:Part,body:BodySpec){
  const d=p.length
  stock(b,p,body,{pillar:'walnut',foot:'maple',hub:'brass',column:'brass',support:'brass',arm:'walnut',neck:'walnut',
    case:style(p),rail:'bronze',collar:'brass',bracket:'brass',pedestal:'walnut'})
  for(const s of body.shapes){
    const [x,y,z]=s.pos
    if(s.tag==='foot')for(const a of sides)b.screw([x+a*d*.201,y*2,z],d*.034)
    if(s.tag==='pillar'){
      b.box([d*.149,d*.062,d*.131],[x,d*.127,z],'brass',d*.009)
      b.box([d*.149,d*.036,d*.131],[x,2*y-d*.125,z],'brass',d*.005)
      if(p.kind!=='bevel')b.at([x,y*2,z+d*.19],front,()=>b.cylinder(d*.059,d*.12,zero,'steel'))
    }
  }
  if(p.kind==='escapement'){
    b.at([0,p.height+d*.799,0],front,()=>b.cylinder(d*.061,d*.539,[0,d*.068,0],'brass'))
  }
  if(p.kind==='cam'){
    for(const a of sides)b.box([d*.067,d*.069,d*.336],[a*d*.129,p.height+d*.928,-d*.173],'walnut')
    b.box([d*.317,d*.981,d*.068],[0,p.height+d*.469,-d*.316],'walnut')
  }
}

export function drawClock(b:Build,p:Part,body:BodySpec){
  const k=p.tune!,d=p.length,r=d*.5,m=style(p),metal=other(m)
  if(p.kind==='clockmotor')return springMotor(b,p,body)
  if(toothed(p))return transmissionStock(b,p,body)
  if(p.kind==='geneva')return meter(b,p,body)
  if(body.motion==='fixed')return stands(b,p,body)
  const first=body.key.endsWith(':0')
  switch(p.kind){
    case 'flywheel':
      b.at(zero,front,()=>b.turn([[r*.779,-r*.136],[r*.963,-r*.136],[r,-r*.106],[r,r*.105],
        [r*.966,r*.136],[r*.779,r*.136],[r*.779,-r*.136]],m,72))
      for(let j=0;j<7;j++){
        b.at(zero,turn(tau*j/7),()=>{
          tube(b,[[0,r*.141,0],[r*.076,r*.344,0],[r*.119,r*.589,0],[r*.036,r*.822,0]],r*.049,m,14)
          b.screw([0,r*.91,r*.136],r*.039,front,metal)
        })
      }
      hub(b,r*.215,d*.268,'bronze')
      b.box([r*.064,r*.198,d*.014],[0,r*.886,r*.143],'scarlet')
      break
    case 'cam':
      if(first){
        stock(b,p,body,{cam:m})
        ring(b,[0,-d*k.lift*.005,d*.067],r*.871,r*.036,'brass')
        hub(b,r*.183,d*.197,'bronze')
      }else{
        stock(b,p,body,{'roller-tip':'steel',shaft:'brass',anvil:'maple'})
        ring(b,[0,d*.717,0],d*.107,d*.021,'bronze',face)
      }
      break
    case 'ratchet':
      if(first)cog(b,r,d*.131,m,k.teeth,pi*.5)
      else{
        stock(b,p,body,{pawl:'brass'})
        hub(b,d*.074,d*.159,metal)
      }
      break
    case 'crank':
      if(first){
        b.at(zero,front,()=>b.cylinder(r*1.1,d*.104,zero,m))
        ring(b,[0,0,d*.051],r*.932,d*.041,metal)
        hub(b,d*.093,d*.191,metal)
        b.at([-r,0,d*.173],front,()=>b.cylinder(d*.053,d*.289,zero,'bronze'))
      }else{
        b.box(body.shapes[0].size,zero,'walnut',d*.034)
        for(const a of sides)b.box([d*.057,d*.306,d*.235],[a*d*.125,0,0],'brass')
        b.at([0,0,d*.119],front,()=>b.cylinder(d*.053,d*.143,zero,'bronze'))
      }
      break
    case 'escapement':{
      if(first)cog(b,r,d*.107,m,k.teeth,0)
      else{
        stock(b,p,body,{rod:'bronze',anchor:'walnut',bob:m})
        for(const a of sides){
          tube(b,[[a*d*.381,-d*.202,0],[a*d*.381,-d*.29,-d*.127],
            [a*d*.36,-d*.375,-d*.26],[a*d*.295,-d*.459,-d*.315]],d*.022,'brass',14)
          b.screw([a*d*.34,-d*.2,d*.038],d*.022,front,metal)
        }
        hub(b,d*.076,d*.133,m)
        ring(b,[0,-k.swing*.001,d*.103],d*.168,d*.011,metal)
        b.screw([0,-k.swing*.001,d*.201],d*.047,front,metal)
      }
    }
  }
}

const yAxis=new T.Vector3(0,1,0)
function connect(g:T.Group,diameter:number,m:Surface) {
  const rod=layer(g,b=>{
    b.cylinder(diameter*.5,1,zero,m,20)
    b.box([diameter*.21,1,diameter*.12],[0,0,diameter*.48],'brassRim',0)
  })
  const joints=sides.map(()=>layer(g,b=>b.ball(diameter*.921,zero,'bronze',16)))
  return (a:T.Vector3,b:T.Vector3,visible:boolean,spin=0)=>{
    const delta=b.clone().sub(a),length=delta.length()
    rod.visible=joints[0].visible=joints[1].visible=visible && length>.0001
    if(!rod.visible)return
    rod.position.copy(a).lerp(b,.5)
    rod.scale.y=length
    rod.quaternion.setFromUnitVectors(yAxis,delta.normalize())
    rod.rotateY(spin)
    joints[0].position.copy(a)
    joints[1].position.copy(b)
  }
}

/** Cache true unwrapped travel in a take, so a seek needs no prior frames. */
function barrel(take:Take,p:Part) {
  const i=take.keys.indexOf(p.id+':0')
  const s=Math.sin(p.yaw*.5),c=Math.cos(p.yaw*.5)
  const angle=new Float64Array(Math.round(take.fps*take.duration)+1)
  if(i<0)return angle
  for(let f=1;f<angle.length;f++){
    const j=(f*take.keys.length+i)*7
    const a=2*Math.atan2(take.samples[j+5]*c+take.samples[j+3]*s,take.samples[j+6]*c+take.samples[j+4]*s)
    const prev=angle[f-1]
    angle[f]=prev+Math.atan2(Math.sin(a-prev),Math.cos(a-prev))
  }
  return angle
}

export function playClock(g:T.Group,p:Part,body:BodySpec){
  if(body.motion!=='fixed')return
  const d=p.length,k=p.tune!
  if(p.kind==='clockmotor'){
    const cache=new WeakMap<Take,Float64Array>()
    const hand=layer(g,b=>{
      // A brass bezel carries the pointer clear of both the graduated
      // scale and the rotating key. The scale itself stays on the case.
      ring(b,[0,0,-.013*d],.481*d,.009*d,'bronze',undefined,96)
      b.box([d*.037,d*.119,d*.024],[0,d*.436,0],'scarlet',d*.007)
      b.box([d*.018,d*.036,d*.007],[0,d*.41,d*.013],'parchment',d*.003)
    })
    hand.position.set(0,p.height,d*.085)
    drive(g,p,(_part,_groups,take,t)=>{
      let turns=0
      if(take) {
        if(!cache.has(take))cache.set(take,barrel(take,p))
        const seq=cache.get(take)!
        const at=Math.min(seq.length-1,Math.max(0,t*take.fps))
        const i=Math.floor(at),f=at-i
        turns=(seq[i]*(1-f)+seq[Math.ceil(at)]*f)/tau
      }
      const rest=k.wind?Math.min(1,Math.max(0,1-turns/k.wind)):0
      hand.rotation.z=(.5-rest)*pi*1.63
    })
    return
  }
  const shaft=connect(g,d*.058,'steel')
  const origin=new T.Vector3(...inputPort(p))
  const bar=p.kind==='crank'?connect(g,d*.086,'brass'):null
  drive(g,p,(part,groups)=>{
    const input=groups.get(p.id+':0')
    const q=input?.quaternion
    const c=Math.cos(part.yaw*.5),s=Math.sin(part.yaw*.5)
    const a=q?2*Math.atan2(p.kind==='geneva'?q.y*c-q.w*s:q.z*c+q.x*s,q.w*c+q.y*s):0
    const link=part.ends?.[0]
    const [tip]=ribbonEnds(g,groups,part)
    // The local eyelet denotes the centre of rotation. End a diagonal
    // shaft at the exterior trunnions, not inside a wheel or the dial.
    const host=link&&groups.get(link.part+':'+link.body)
    const source:Part|undefined=host?.userData.rotor
    const end=origin.clone()
    if(host&&source){
      const axis=new T.Vector3(...driveAxis(source,1)).applyQuaternion(host.quaternion)
        .applyQuaternion(g.quaternion.clone().invert())
      const sign=axis.dot(end.clone().sub(tip))<0?-1:1
      tip.addScaledVector(axis,journal(source,false,sign,d)*sign)
      if(toothed(part)){
        const side=tip.z<origin.z?-1:1
        end.z+=side*journal(part,true,side,d)
      }
    }
    shaft(tip,end,!!host,a)
    if(!bar)return
    const stroke=groups.get(p.id+':1')
    const x=stroke?stroke.position.clone().sub(g.position).applyQuaternion(g.quaternion.clone().invert()).x:d*(k.rod-.5)
    bar(new T.Vector3(-d*.5*Math.cos(a),p.height-d*.5*Math.sin(a),d*.306),new T.Vector3(x,p.height,d*.306),true)
  })
}
