import type { Eyelet, Part, V3 } from '../model.ts'
import { clock } from './clock.ts'

export const tau=Math.PI*2
export const clocked=(p:Part)=>p.kind==='motor'||Object.hasOwn(clock,p.kind)
export const indexed=(p:Part)=>p.kind==='spur'||p.kind==='bevel'||p.kind==='geneva'
export const axisKey=(p:Part)=>indexed(p)?'1':'0'
export function shaft(p:Part):Eyelet {
  return {part:p.id,body:axisKey(p),local:[0,0,0]}
}
export function quarter(turn:number,slots:number){
  const pitch=tau/slots,k=Math.sin(pitch*.5)
  const n=Math.floor(turn/tau)
  const a=turn-n*tau-Math.PI
  const stop=Math.acos(k)
  if(a<=-stop)return {position:-n*pitch,ratio:0}
  if(a>=stop)return {position:-(n+1)*pitch,ratio:0}
  return {position:-(n+.5)*pitch-Math.atan2(k*Math.sin(a),1-k*Math.cos(a)),
    ratio:-k*(Math.cos(a)-k)/(1-2*k*Math.cos(a)+k*k)}
}

export function slider(angle:number,r:number,rod:number){
  const s=Math.sin(angle),c=Math.cos(angle)
  const run=Math.sqrt(rod**2-(s*r)**2)
  return {position:run-rod+r*(1-c),ratio:r*s*(1-r*c/run)}
}

export function rimInertia(p:Part):V3 {
  const r=p.length*.5
  const axis=p.mass*r*r*(1+.779**2)*.5
  const across=axis*.5+p.mass*(p.length*.134)**2/12
  return [across,axis,across]
}

export function gearing(p:Part) {
  const k=p.tune!
  const a=p.length*.5,b=a*k.output/k.input
  const gap=k.engaged?0:a*.44
  return {a,b,gap,ratio:-a/b}
}
export const driveAxis=(p:Part,i=0):V3=>p.kind==='geneva'||(p.kind==='bevel'&&i===1)?[0,1,0]:[0,0,1]
export function outputPort(p:Part):V3{
  const {height:h,length:d}=p
  if(p.kind==='bevel')return [0,h-gearing(p).a,0]
  if(p.kind==='spur')return [gearing(p).a+gearing(p).gap,h,0]
  if(p.kind==='geneva')return [d*.5,h,0]
  return [0,h,0]
}
export function inputPort(p:Part):V3{
  const {height:h,length:d}=p
  if(p.kind==='bevel')return [0,h,-gearing(p).b-gearing(p).gap]
  if(p.kind==='spur')return [-gearing(p).b,h,0]
  if(p.kind==='geneva')return [-d*.5,h+.206*d,0]
  return [0,h,0]
}

export function gearProblem(parts:Part[],p:Part){
  const k=p.tune!
  if(!clocked(p))return
  for(const key of ['slots','input','output','teeth','engaged']){
    if(key in k && !Number.isInteger(k[key]))return 'Choose a whole number for '+key+'.'
  }
  if(p.ends?.[1])return 'Use one shaft per input.'
  const upstream=new Set([p.id])
  let node:Part|undefined=p
  while(node?.ends?.[0]){
    const e:Eyelet=node.ends[0]
    if(upstream.has(e.part))return 'A shaft cannot drive its own input.'
    upstream.add(e.part)
    node=parts.find(t=>t.id===e.part)
    if(!node || !clocked(node) || e.body!==axisKey(node) || e.local.some(x=>x!==0))
      return 'Select an output axle to drive '+p.name+'.'
  }
}
export function transmission(p:Part){
  const k=p.tune!
  if(p.kind==='spur'||p.kind==='bevel'){
    if(!k.engaged)return 'Teeth out of mesh'
    const ratio=k.input/k.output
    return k.input+' ∶ '+k.output+' · '+Number(ratio.toFixed(2))+'× · '+(p.kind==='spur'?'opposite rotation':'opposite around the corner')
  }
  if(p.kind==='geneva')return k.engaged?'One step of '+(360/k.slots).toFixed(k.slots===7?1:0)+'° in reverse per turn':'Drive pin out'
  if(p.kind==='rack')return Math.round(p.length*Math.PI)+' mm per turn · '+k.run+' mm travel'
  if(p.kind==='ratchet')return k.engaged?'One way · reverse locked':'Pawl raised · free in both directions'
  if(p.kind==='crank')return Math.round(p.length*1000)+' mm stroke per turn'
  if(p.kind==='cam')return Math.round(k.lift*p.length*10)+' mm lift per turn'
  if(p.kind==='escapement')return 'One tooth every full swing'
  return 'Direct drive · 1 ∶ 1'
}
