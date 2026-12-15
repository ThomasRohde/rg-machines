import type {Part,V3} from '../model.ts'
import type {Surface} from '../art/materials.ts'
import {Turning} from './turning.ts'
import {cutBlank,type Pair} from './indexing.ts'

const tau=2*Math.PI
const around=(n:number,point:(a:number)=>number)=>Array.from({length:n},(_,i)=>point(i*tau/n))

/** Lathe about +X, in the coordinates of the air stream. */
function turn(s:Turning,x:number,r:number,point:(x:number,r:number,a:number)=>V3){
  if(!r)return Array(s.steps).fill(s.point(point(x,0,0)))
  return around(s.steps,a=>s.point(point(x,r,a),a/tau,x))
}
function turned(s:Turning,rows:[number,number][],point:(x:number,r:number,a:number)=>V3,m:Surface,loop=false){
  const rings=rows.map(([x,r])=>turn(s,x,r,point))
  for(let i=1;i<rings.length;i++)s.strip(rings[i-1],rings[i],m)
  if(loop)s.strip(rings.at(-1)!,rings[0],m)
}
const lip=(x:number,r:number,t:number):Pair[]=>Array.from({length:12},(_,i)=>
  [x+t*Math.sin(tau*i/12),r+t*Math.cos(tau*i/12)])

export const bladePitch=.244
const enamel=(p:Part)=>p.material==='red'?'scarlet':'steel'

/** One continuous safety wire over the rolled rim, from the rear motor
 * shell to the raised badge. The radial section is also used for contact. */
export const grillePath:Pair[]=[[-.118,.16],[-.118,.196],[-.115,.298],[-.107,.4],
  [-.099,.451],[-.09,.486],[-.079,.508],[-.067,.523],[-.052,.531],
  [-.027,.534],[.027,.534],[.052,.531],[.067,.523],[.079,.508],[.09,.486],
  [.099,.451],[.107,.4],[.121,.298],[.133,.196],[.139,.115],[.139,.089]]

export function grille(p:Part){
  const s=new Turning(100),d=p.length
  const point=(x:number,r:number,a:number):V3=>[d*x,p.height+d*r*Math.cos(a),d*r*Math.sin(a)]
  for(const z of [-1,1]){
    turned(s,lip(z*.052,.531,.009),point,'brass',true)
    turned(s,lip(z*.107,.4,.0055),point,'bronze',true)
    turned(s,lip(z>0?.127:-.116,.247,.0045),point,'brass',true)
  }
  turned(s,[[.126,0],[.126,.101],[.13,.113],[.136,.116],[.149,.116],
    [.155,.113],[.16,.101],[.166,.072],[.169,.033],[.169,0]],point,enamel(p))
  for(let j=0;j<20;j++){
    const a=tau*j/20,t=j%5?.0047:.0073
    let previous:number[]=[]
    for(let i=0;i<grillePath.length;i++){
      const [x,r]=grillePath[i]
      const [u,v]=grillePath[Math.max(0,i-1)],[w,h]=grillePath[Math.min(grillePath.length-1,i+1)]
      const b=Math.atan2(h-v,w-u)
      const row=around(10,q=>{
        const f=t*Math.cos(q),z=t*Math.sin(q)
        const v=point(x-f*Math.sin(b),r+f*Math.cos(b),a)
        v[1]-=z*d*Math.sin(a)
        v[2]+=z*d*Math.cos(a)
        return s.point(v,q/tau,i/20)
      })
      if(i===0)previous=Array(10).fill(s.point(point(x,r,a)))
      s.strip(previous,row,'brass')
      previous=row
      if(i===grillePath.length-1)s.strip(row,Array(10).fill(s.point(point(x,r,a))),'brass')
    }
  }
  return s
}

/** Roll the edge of a pitched paddle without taking a bevel through its
 * narrow root. The upper blade travels toward +Z and deflects air to +X. */
export function rotor(p:Part){
  const d=p.length,s=new Turning(64),m=enamel(p)
  turned(s,[[-.072,0],[-.072,.081],[-.068,.09],[-.052,.101],[-.041,.103],
    [.039,.103],[.052,.098],[.062,.087],[.069,.063],[.069,0]],
    (x,r,a)=>[x*d,r*Math.cos(a)*d,r*Math.sin(a)*d],'brass')
  const c=Math.cos(bladePitch),sn=Math.sin(bladePitch)
  for(let j=0;j<4;j++){
    const a=j*tau/4
    const point=(x:number,y:number,z:number):V3=>{
      const u=c*x-sn*z
      return [(sn*x+c*z)*d,(u*Math.sin(a)+y*Math.cos(a))*d,(y*Math.sin(a)-u*Math.cos(a))*d]
    }
    const half=.006
    let last=Array(s.steps).fill(s.point(point(0,.289,-half)))
    for(const [k,z] of [[.28,-half],[.68,-half],[.935,-half],[.972,-half],[.99,-.005],[1,-.002],
      [1,.002],[.99,.005],[.972,half],[.935,half],[.68,half],[.28,half]]){
      const row=around(s.steps,t=>{
        const x=k*.196*Math.sin(t)*(1-.53*Math.cos(t)),y=.289-k*.209*Math.cos(t)
        return s.point(point(x,y,z),x,y)
      })
      s.strip(last,row,m)
      last=row
    }
    s.strip(last,Array(s.steps).fill(s.point(point(0,.289,half))),m)
  }
  return s
}

export const sockArm=(p:Part)=>Math.max(.762*p.width,.61*p.width+.032*p.length)
export const forkSpan=.606
export const cuffRadius=.032

/** A lined cone with two open ends. Sew the raised seams into the same
 * skin so that neither narrow nor broad sleeves can shed their trim. */
export function bunting(p:Part){
  const d=p.length,w=p.width,s=new Turning(84)
  const point=(x:number,r:number,a:number):V3=>[x,r*Math.cos(a),r*Math.sin(a)]
  turned(s,lip(0,.5*w,cuffRadius*w),point,'brass',true)
  const start=.013*w,thickness=.006*w
  const fabric=(t:number,a:number)=>{
    const ripples=Math.sin(tau*t*.5)*(.013*Math.sin(7*a+.75*t)+.006*Math.sin(4*a-3*t))
    return (.5-.337*t+ripples)*w
  }
  const main=p.material==='red'?'bunting':'denim'
  const section=(t:number,rise:number)=>around(s.steps,a=>
    s.point(point(start+(d-start)*t,fabric(t,a)+rise,a),a/tau,t))
  let outer=section(0,0),inner=section(0,-thickness)
  s.strip(inner,outer,main)
  const pitch=Math.min(.012,w*.012/d)
  for(let i=0;i<5;i++){
    const m=i%2?'sailcloth':main
    const seam=i===4?1.5:1
    const edge=(i+1)*.2
    for(const [t,h] of [[edge-.168,0],[edge-.125,0],[edge-.079,0],[edge-.039,0],
      [edge-pitch*seam,0],[edge-.84*pitch*seam,.003],[edge-.62*pitch*seam,.004],
      [edge-.38*pitch*seam,.004],[edge-.16*pitch*seam,.003],[edge,0]]){
      const o=section(t,h*w),u=section(t,-thickness)
      s.strip(outer,o,h>0||t===edge?'linen':m)
      s.strip(u,inner,m)
      inner=u
      outer=o
    }
  }
  s.strip(outer,inner,'linen')
  return s
}

/** Preserve enough room below the pivot for the feather, compass and
 * polished foot even when the longest arrow is on the shortest pole. */
export const compassScale=(p:Part)=>Math.min(1,(p.height/p.length-.08)/.32)
export const feather=(p:Part,arrow:boolean)=>{
  const path:Pair[]=arrow?[[-.5,0],[-.313,-.087],[-.351,0],[-.313,.087]]:
    [[.279,0],[.197,-.129],[.49,-.129],[.419,0],[.49,.129],[.197,.129]]
  return cutBlank(path.map(([x,y])=>[x,y*compassScale(p)]),-.014,.014,p.length,
    arrow?'scarlet':p.material,false,'brassRim')
}

/** The mouth carries the brass hoop. Distribute the remainder between
 * equal lengths of sailcloth. The open skin and its rolled hems need
 * stable inertia independent of their triangulation or thread count. */
export function sockBalance(p:Part){
  const w=p.width,d=p.length
  const bands=[{mass:1,r:w/2,x:d*.041,l:d*.082},...Array.from({length:6},(_,i)=>
    ({mass:.28,r:w*(1-.109*i)*.5,x:d*(i+.5)/6,l:d/6}))]
  const weight=p.mass/2.68
  const x=bands.reduce((a,b)=>a+b.mass*b.x,0)/2.68
  const axis=bands.reduce((a,b)=>a+b.mass*b.r*b.r/2,0)*weight
  const cross=bands.reduce((a,b)=>a+b.mass*((b.x-x)**2+b.r*b.r/4+b.l*b.l/12),0)*weight
  return {x,axis,cross}
}
