import type { Part } from '../model.ts'
import type { Surface } from '../art/materials.ts'
import { motorFront,motorBack } from './power-layout.ts'
import { Turning } from './turning.ts'
import { gearing,tau } from './gearing.ts'

const pressure=26*Math.PI/180
const inv=(a:number)=>Math.tan(a)-a
const half=Math.PI*.25-.034
const tip=.835,root=1.073

// Offset the bevel standard behind the lower driven mechanism. On
// the clockmaker's chest a short post would stand on the Geneva wheel.
export const overhang=.793
export const toothed=(p:Part)=>p.kind==='spur'||p.kind==='bevel'||p.kind==='rack'

/** One module for both wheels. On a bevel pair the flank is laid out on
 * the developed back cone, then tapered towards the shared shaft apex. */
export function wheelPitch(p:Part,driver:boolean){
  const rack=p.kind==='rack',conical=p.kind==='bevel'
  const {a,b}=rack?{a:p.length/2,b:0}:gearing(p)
  const n=rack?16:driver?p.tune!.input:p.tune!.output
  const r=driver?a:b,m=r*2/n
  const side=conical?(driver?b:a):0
  const distance=conical?Math.hypot(r,side):1
  const axial=conical?r/distance:0,radial=conical?side/distance:1
  const pitch=tau/n
  const phase=driver?(rack||conical?-Math.PI/2:0):(conical?Math.PI/2:Math.PI)+pitch/2
  const width=Math.min(p.length*.067,r*.21)
  const back=conical?-root*m*axial-Math.min(side,r)*.036:-width
  const front=conical?Math.min(r*.14,side*.052):width
  return {r,m,n,axial,radial,side,pitch,phase,back,front}
}

/** Depth of the press-fit boss at the exit face. The tooth module, not
 * the driver diameter, sets the thickness of a small follower. */
export function boss(p:Part,driver:boolean){
  const {r,side,front}=wheelPitch(p,driver)
  const w=Math.min(r,p.length*.5)
  const depth=side?Math.min(side*.038,w*.048):w*.073
  const head=Math.min(.094*r,p.length*.049)
  return {depth,head,seat:front+depth+head*.4}
}

/** Centres of the ball joints. The protrusion is capped by the ball
 * radius on the receiving shaft, even across a large change of scale. */
export function journal(p:Part,input:boolean,sign:number,diameter:number){
  const u=p.length,neck=diameter*.024
  if(p.kind==='motor')return (sign>0?motorFront:motorBack)+neck
  if(p.kind==='clockmotor')return sign>0?u*.248:Math.min(u*.492,u*.475+neck)
  if(p.kind==='geneva'){
    const face=input?(sign>0?.336:.052):(sign>0?.397:p.height/u)
    return face*u+Math.min(.011*u,neck)
  }
  if(p.kind==='ratchet'||p.kind==='escapement')return (sign<0?.431:.101)*u+Math.min(.011*u,neck)
  if(p.kind==='flywheel'||p.kind==='cam'||p.kind==='crank'){
    const face=p.kind==='flywheel'?.136:.111
    return (sign<0?.431:face)*u+Math.min(.014*u,neck)
  }
  if(p.kind==='bevel'&&!input){
    const edge=sign<0?-wheelPitch(p,false).back:u*1.19
    return edge+Math.min(.013*u,neck)
  }
  if(toothed(p)){
    if(sign<0)return u*(.431+(p.kind==='bevel'?overhang:0))+Math.min(.013*u,neck)
    const {seat}=boss(p,input||p.kind==='rack')
    return Math.min(u*(input?.126:.139),seat+neck)
  }
  return .139*u
}

/** Coordinates are angular position and distance out from the pitch
 * surface in modules. The fillet lives below the active line of action. */
export function flank(p:Part,driver:boolean){
  const {r,m,n,radial,phase,pitch}=wheelPitch(p,driver)
  const radius=r/(m*radial),base=radius*Math.cos(pressure)
  const width=(d:number)=>(half+radius*(inv(pressure)-inv(Math.acos(Math.min(1,base/(radius+d))))))/Math.PI
  const one:[number,number][]=[[-.5,-root]]
  const edge=[-1.025,-.914,-.772,-.636,-.5,-.344,-.166,0,.213,.424,.62,.771,tip]
  const side=edge.map((d,i)=>[width(d)+.013*Math.max(0,base-radius-d)+(i===0?.016:i===1?.003:d===tip?-.019:0),d] as [number,number])
  one.push([-side[0][0]-.028,-root])
  for(const [a,d] of side)one.push([-a,d])
  one.push([0,tip])
  one.push(...side.reverse(),[side.at(-1)![0]+.028,-root])
  return Array.from({length:n},(_,i)=>one.map(([a,d])=>({angle:phase+(i+a)*pitch,delta:m*d}))).flat()
}

export function cutWheel(p:Part,driver:boolean){
  const {r,m,side,radial,axial,back,front}=wheelPitch(p,driver)
  const shape=flank(p,driver),steps=120
  const s=new Turning(steps)
  const conical=!!side,vertical=conical&&!driver
  const coat:Surface=driver?p.material:p.material==='brass'?'steel':'brass'
  const point=(angle:number,radius:number,z:number)=>{
    const x=radius*Math.cos(angle),y=radius*Math.sin(angle)
    return s.point(vertical?[x,z,-y]:[x,y,z],x/r,y/r)
  }
  const start=shape[0].angle
  const ring=(radius:number,z:number)=>Array.from({length:steps},(_,i)=>point(start+i*tau/steps,radius,z))
  const end=(t:number,inset=0)=>shape.map(({angle,delta})=>{
    const f=1-.244*t,d=delta-inset
    return point(angle,conical?f*(r+radial*d):r+d,
      conical?side*(1-f)+d*axial*f:back+(front-back)*t)
  })
  // Join the variable-pitch tooth boundary to a circular machined face.
  const blend=(outer:number[],inner:number[],reverse=false)=>{
    let i=0,j=0
    const n=outer.length
    while(i<n||j<steps){
      const a=outer[i%n],b=inner[j%steps]
      if(j===steps||i!==n&&(i+1===n?tau:shape[i+1].angle-start)<=(j+1)*tau/steps){
        const c=outer[++i%n]
        s.triangle(a,reverse?b:c,reverse?c:b,coat)
      }else{
        const c=inner[++j%steps]
        s.triangle(a,reverse?b:c,reverse?c:b,coat)
      }
    }
  }
  const lip=Math.min(m*.048,(front-back)*.043)
  const edge=conical?lip/Math.hypot(r,side)/.244:lip/(front-back)
  const teeth=[end(0,lip),end(edge),end(1-edge),end(1,lip)]
  for(let i=1;i<teeth.length;i++)s.strip(teeth[i-1],teeth[i],coat)
  const low=ring(r*.69,back),high=ring(r*.55,front)
  // Match each tooth ray before reducing the angular resolution. A
  // direct stitch to the 120-point ring can fold back on itself at a
  // nearly radial root, especially on the two smallest pinions.
  const land=(t:number)=>shape.map(({angle})=>{
    const f=1-.244*t,d=-1.145*m
    return point(angle,conical?f*(r+radial*d):r+d,
      conical?side*(1-f)+d*axial*f:back+(front-back)*t)
  })
  const rear=land(0),face=land(1)
  s.strip(rear,teeth[0],coat)
  blend(rear,low,true)
  s.strip(teeth[3],face,coat)
  blend(face,high)
  // Six integral spokes, through cut on both faces. Keep the hub solid
  // so the end of the driving spindle cannot be seen through the web.
  const lo=back*.65,hi=front*.65
  const gap=(i:number)=>i%20>=5
  const bottom=ring(r*.545,lo),top=ring(r*.545,hi)
  const lower=ring(r*.219,lo),upper=ring(r*.219,hi)
  const bottomLip=ring(r*.55,back)
  s.strip(bottomLip,low,coat)
  s.strip(bottom,bottomLip,coat)
  s.strip(high,top,coat)
  s.strip(top,upper,coat,gap)
  s.strip(lower,bottom,coat,gap)
  s.strip(top,bottom,coat,i=>!gap(i))
  s.strip(lower,upper,coat,i=>!gap(i))
  for(let i=0;i<steps;i+=20){
    for(const j of [i,i+5]){
      const [a,b,c,d]=[bottom[j],lower[j],upper[j],top[j]]
      if(i===j){s.triangle(a,d,b,coat);s.triangle(b,d,c,coat)}
      else{s.triangle(a,b,d,coat);s.triangle(b,c,d,coat)}
    }
  }
  const hb=ring(r*.219,back),hf=ring(r*.219,front)
  s.strip(hb,lower,coat)
  s.strip(upper,hf,coat)
  s.strip(Array(steps).fill(point(0,0,back)),hb,coat)
  s.strip(hf,Array(steps).fill(point(0,0,front)),coat)
  return s
}

export function cutRack(p:Part){
  const d=p.length,m=d/16,pitch=m*Math.PI
  const l=p.tune!.run*.0005+d*.415,y=.163*d,h=d*.082
  const coat=p.material==='brass'?'steel':'brass'
  const s=new Turning(0)
  const halfWidth=(v:number)=>m*(half-v*Math.tan(pressure))
  const edge:[number,number][]=[]
  const n=Math.floor(l/pitch)
  const foot=-d*.107,base=y-root*m
  edge.push([-l,base])
  for(let i=-n;i<n;i++){
    const x=(i+.5)*pitch
    for(const a of [-1,1]){
      const path:[number,number][]=[[-root,.051],[-.985,0],[tip-.071,0],[tip,-.081]]
      for(const [v,offset] of a<0?path:path.reverse())edge.push([x+a*(halfWidth(v)+m*offset),y+v*m])
    }
  }
  edge.push([l,base])
  // A ruled cut with matching face strips, including the end landings.
  const sheet=(z:number)=>{
    const hi=edge.map(([x,v])=>s.point([x,v,z],x/d,v/d))
    const lo=edge.map(([x])=>s.point([x,foot,z],x/d,foot/d))
    for(let i=1;i<edge.length;i++){
      const a=lo[i-1],b=lo[i],c=hi[i-1],e=hi[i]
      if(z>0){s.triangle(a,b,c,coat);s.triangle(c,b,e,coat)}
      else{s.triangle(a,c,b,coat);s.triangle(c,e,b,coat)}
    }
    return [...lo,...hi.reverse()]
  }
  s.strip(sheet(-h),sheet(h),coat)
  return s
}
