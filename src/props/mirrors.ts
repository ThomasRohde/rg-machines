import type { Part,V3 } from '../model.ts'
import { ball,box,disc,rig } from './rig.ts'

export const mirrorInertia=(p:Part)=>p.mass*p.length**2*.1
export const mirrorStart=(p:Part)=>p.tune!.speed*Math.PI/30
export const bedding=(p:Part)=>p.length*.494

/** Cut each mirror as a planar trapezoid. A straight east-west edge
 * bows towards the pole in latitude. Set back the poleward edge so
 * even a staggered neighbour leaves a sliver of dark grout there. */
export function mirrorSkin(p:Part){
  const vertices:number[]=[],indices:number[]=[]
  const n=21,r=p.length*.5,limit=1.405,step=2*limit/n,gap=.0025
  const corner=(a:number,b:number):V3=>[r*Math.cos(a)*Math.sin(b),r*Math.sin(a),r*Math.cos(a)*Math.cos(b)]
  const quad=(a:number,b:number,c:number,d:number)=>indices.push(a,b,c,c,d,a)
  for(let row=0;row<n;row++){
    const lat=(row-(n-1)*.5)*step
    const count=Math.round(2*Math.PI*Math.cos(lat)/step)
    const span=Math.PI/count-gap/Math.cos(lat)
    const inset=(a:number)=>Math.atan(Math.tan(a)*Math.cos(span))
    const south=lat-step*.5+gap,north=lat+step*.5-gap
    const low=Math.max(south,inset(south)),high=Math.min(north,inset(north))
    for(let i=0;i<count;i++){
      const b=(i+(row%2)*.5)*2*Math.PI/count
      const rim=[corner(low,b-span),corner(low,b+span),corner(high,b+span),corner(high,b-span)]
      const k=vertices.length/3
      // The polished face, bevel and four cut edges share corners.
      // Sink the edges into the bed without exposing the backs.
      for(let j=0;j<4;j++){
        const point=rim[j],across=rim[(j+2)%4]
        for(let l=0;l<3;l++)vertices.push(.993*point[l]+.007*across[l])
      }
      for(const depth of [.9986,.984])for(const point of rim)for(const x of point)vertices.push(x*depth)
      quad(k,k+1,k+2,k+3)
      for(let j=k;j<k+8;j++){
        const next=(j-k)%4===3?j-3:j+1
        quad(j,j+4,next+4,next)
      }
    }
  }
  return {vertices:new Float32Array(vertices),indices:new Uint32Array(indices)}
}

export function bracket(p:Part){
  const d=p.length,post=Math.min(.018,Math.max(.0054,.035*d))
  const pad=Math.min(.029,Math.max(.0088,.082*d))
  const z=-.61*d,arm=p.height+.668*d
  return {d,post,pad,z,arm}
}

export function mirrorBall(p:Part){
  const {base,hinge}=rig(p),{d,post,pad,z,arm}=bracket(p)
  const h=p.height
  const stand=base(
    disc('shoe',d*.886,.018,[0,.009,0]),
    box('tang',[1.48*pad,.012,.22*d],[0,.008,-.505*d]),
    disc('foot',2*pad,.02,[0,.01,z]),
    disc('post',2*post,arm-.02,[0,(.02+arm)*.5,z]),
    box('arm',[post*1.6,post*1.6,-z],[0,arm,z*.5]),
    ...[z,0].map(at=>disc('elbow',2.4*post,2.1*post,[0,arm,at])),
    disc('stem',.045*d,.1525*d,[0,h+.59175*d,0]),
    disc('socket',.087*d,.049*d,[0,h+.54*d,0]),
    disc('pin',.039*d,.014*d,[0,h+.512*d,0]))
  const rotor=hinge([0,h,0],[
    ball('mirror',d,[0,0,0]),
    disc('boss',.146*d,.027*d,[0,.4985*d,0]),
    disc('button',.143*d,.0185*d,[0,-.49425*d,0]),
  ],undefined,0,[0,1,0])
  return [stand,rotor]
}
