import type { Part, Q4, Shape, V3 } from '../model.ts'
import { bentGuide, spunFunnel, type Patch } from './moulding.ts'
import { box } from './rig.ts'

export type Section={point:V3; across:V3; up:V3}
export const add=(a:V3,b:V3,k=1):V3=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]]
export const diff=(a:V3,b:V3):V3=>add(a,b,-1)
export const times=(v:V3,k:number):V3=>[v[0]*k,v[1]*k,v[2]*k]
export const dot=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
export const unit=(v:V3)=>times(v,1/(Math.hypot(...v)||1))
export function between(a:V3,b:V3,t:number):V3 {return add(a,diff(b,a),t)}

/** Unit basis columns to quaternion. Keep mesh construction independent of the renderer. */
export function frame(x:V3,y:V3,z:V3):Q4 {
  const trace=x[0]+y[1]+z[2]
  if(trace>0) {
    const d=Math.sqrt(1+trace)*2
    return [(y[2]-z[1])/d,(z[0]-x[2])/d,(x[1]-y[0])/d,d/4]
  }
  if(x[0]>y[1] && x[0]>z[2]){
    const d=Math.sqrt(1+x[0]-y[1]-z[2])*2
    return [d/4,(y[0]+x[1])/d,(z[0]+x[2])/d,(y[2]-z[1])/d]
  }
  if(y[1]>z[2]) {
    const d=Math.sqrt(1+y[1]-x[0]-z[2])*2
    return [(y[0]+x[1])/d,d/4,(y[2]+z[1])/d,(z[0]-x[2])/d]
  }
  const d=Math.sqrt(1+z[2]-x[0]-y[1])*2
  return [(z[0]+x[2])/d,(y[2]+z[1])/d,d/4,(x[1]-y[0])/d]
}

export function plank(a:V3,b:V3,c:V3,d:V3,t:number) {
  const x=unit(diff(between(b,c,.5),between(a,d,.5)))
  const y=unit(cross(diff(d,a),x)),z=cross(x,y)
  const l=Math.max(Math.hypot(...diff(b,a)),Math.hypot(...diff(c,d)))
  const w=Math.max(Math.hypot(...diff(d,a)),Math.hypot(...diff(c,b)))
  return box('skin',[l,t,w],add(between(between(a,d,.5),between(b,c,.5),.5),y,-t*.5),frame(x,y,z))
}

const pi=Math.PI
const z:V3=[0,0,1]
export function railSections(p:Part):Section[]{
  const {length:l,height:h,width:w}=p
  const result:Section[]=[]
  const row=(point:V3,up:V3,across:V3=z)=>result.push({point,up,across})
  const base=w*.21
  if(p.kind==='loop'){
    const a=2.32*l
    for(let i=0;i<64;i++){
      const u=i/64,v=1-u
      // Cubic run-in with a horizontal tangent at the foot.
      row([-a*v,base+h*v*v*(1.55-.55*v),-w*.96],unit([h*v*(3.1-1.65*v),a,0]))
    }
    for(let i=0;i<=144;i++){
      const u=i/144,t=2*pi*u,c=Math.cos(t),s=Math.sin(t)
      row([l*.5*s,base+l*.5*(1-c),w*1.92*(u*u*(3-2*u)-.5)],[-s,c,0])
    }
    row([l*.93,base,w*.96],[0,1,0])
  }
  if(p.kind==='bank'||p.kind==='spiral') {
    const spiral=p.kind==='spiral'
    const r=spiral?l/2:l,n=spiral?p.tune!.turns:.25
    const bank=spiral?.105:p.angle
    const samples=spiral?Math.ceil(n*88):110
    for(let i=0;i<=samples;i++){
      const u=i/samples,t=u*2*pi*n,c=Math.cos(t),s=Math.sin(t)
      const tilt=bank*(spiral?1:Math.sin(pi*u))
      const q=Math.cos(tilt),k=Math.sin(tilt)
      row([s*r,base+w*.5*Math.sin(bank)+h*(1-u),-c*r],[ -k*s,q,k*c ],[-q*s,-k,q*c])
    }
  }
  if(p.kind==='halfpipe'){
    for(let i=0;i<=160;i++){
      // A horizontal seat at the minimum keeps a centrally placed
      // ball at equilibrium instead of balancing it on a mesh seam.
      const a=pi*(i/160-.5)
      if(Math.abs(i-80)<=1){
        row([l*.5*Math.sin(a),base,0],[0,1,0])
        continue
      }
      row([l*.5*Math.sin(a),base+h*(1-Math.cos(a)),0],unit([-h*Math.sin(a),l*.5*Math.cos(a),0]))
    }
  }
  return result
}

export function sampleRail(p:Part,u:number,r:number) {
  const sections=railSections(p)
  const i=Math.max(0,Math.min(sections.length-1,Math.round(u*(sections.length-1))))
  const {point,up}=sections[i]
  const normal=p.kind==='bank'?unit(cross(sections[i].across,
    diff(sections[Math.min(i+1,sections.length-1)].point,sections[Math.max(0,i-1)].point))):up
  return add(point,normal,r+.0007)
}
export type Skin={patches?:Patch[];rows:V3[][];closed:boolean;bounds:Shape[];vertices:number[];indices:number[]}
const cache=new WeakMap<Part,Skin>()
export function skinFor(p:Part):Skin {
  const cached=cache.get(p)
  if(cached)return cached
  const {length:l,height:h,width:w}=p
  const shell=p.kind==='tube'||p.kind==='funnel'
  const bounds:Shape[]=[]
  const formed=p.kind==='bank'||p.kind==='halfpipe'?bentGuide(p,railSections(p),bounds)
    :p.kind==='funnel'?spunFunnel(p):undefined
  let rows:V3[][],thickness:number
  if(formed){
    rows=formed.rows
    thickness=formed.t
  }else if(shell){
    thickness=Math.min(l*.045,.005)
    const profile=[[l*.5,0],[l*.5,h]]
    rows=Array.from({length:56},(_,i)=>profile.map(([r,y])=>[r*Math.cos(i*pi/28),y,-r*Math.sin(i*pi/28)]))
  } else {
    thickness=w*.075
    const height=w*(p.kind==='spiral'?.69:.35)
    rows=railSections(p).map(({point,up,across})=>{
      const a=add(point,across,-w*.45),b=add(point,across,w*.45)
      return [add(a,up,height),a,b,add(b,up,height)]
    })
  }
  const vertices=formed?.vertices??rows.flat(2),indices:number[]=formed?.indices??[]
  const count=rows[0].length
  for(let i=0;i<rows.length-(shell?0:1);i++){
    const j=(i+1)%rows.length
    for(let n=0;n<count-1;n++){
      const a=i*count+n,b=j*count+n
      if(!formed)indices.push(a,a+1,b,b,a+1,b+1)
      // The guide is a continuous strip for the solver. Individual chord
      // bounds are for placement and framing only.
      bounds.push(plank(rows[i][n],rows[j][n],rows[j][n+1],rows[i][n+1],thickness))
    }
  }
  const result={rows,closed:shell,vertices,indices,bounds,patches:formed?.patches}
  cache.set(p,result)
  return result
}
