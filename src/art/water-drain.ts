import type {Group} from 'three/webgpu'
import type {BodySpec,Part} from '../model.ts'
import {grate,grateFloor,grateLevel,openings,wetEdge} from '../props/water-layout.ts'
import type {Build} from './craft.ts'
import {inlaid} from './joinery.ts'
import {sheet} from './water-pool.ts'

export function drain(b:Build,p:Part,body:BodySpec){
  const m=p.material
  for(const {size,pos,tag} of body.shapes){
    const edge=Math.min(...size)*.066
    if(tag==='lip'){
      const [d,h,w]=size,r=Math.min(d*.021,w*.328,h*.412)
      inlaid(b,size,pos,'bronze',edge,{
        top:face=>{
          for(const sign of [-1,1])face.screw(sign*(d*.5-r*1.76),0,r,m)
          face.line(0,0,d*.784,Math.min(w,h)*.094,m)
        },
      },4)
    }else if(tag==='grate')b.box(size,pos,m,wetEdge(p,tag),5)
    else if(tag==='foot')b.box(size,pos,'ebony',edge,4)
    else b.box(size,pos,'bronze',edge,4)
  }
}

/** Bend one continuous upper surface around the bars. Water below the
 * grate shares its underside with all twelve rising fingers. */
export function sump(g:Group,p:Part){
  const {height:h,width:w}=p
  const gap=.000032,side=(.5-grate.rail)*w-gap
  const columns:Array<[number,number]>=[]
  const floor=h*grateFloor+gap,bottom=h*grate.bottom-gap
  for(const {left,right} of openings(p)){
    // Turn the wall of each finger inwards just before the metal edge.
    columns.push([left+gap,bottom],[left+gap*2,h],[(left+right)*.5,h],
      [right-gap*2,h],[right-gap,bottom])
  }
  const m=16,water=sheet(g,'shallows',columns.length-1,m)
  return (t:number,value:number)=>{
    const y=grateLevel(value)*h
    if(y<floor+gap)return water.finish(false)
    const rise=Math.min(.00051,Math.min(h-y,y-floor)*.17)
    for(const [i,[x,top]] of columns.entries())for(let j=0;j<=m;j++){
      const z=side*(2*j/m-1)
      const wave=rise*Math.cos(171*x+53*z+t*18)*Math.sin(40*x-124*z+t*31)
      water.set(i,j,x,floor,Math.min(top,y+wave),z)
    }
    water.finish(true)
  }
}

/** A column hitting a bar or the frame spreads across its face to the
 * nearest slot, contracts and falls onto the exposed bed or pool. */
export function grateEntry(p:Part,x:number,z:number,radius:number,fill:number,fall:number){
  const halfWidth=(.5-grate.rail)*p.width
  const gaps=openings(p)
  const distance=({left,right}:typeof gaps[number])=>Math.max(0,left-x,x-right)
  const {left,right}=gaps.reduce((a,b)=>distance(a)<=distance(b)?a:b)
  const ru=Math.min(radius,(right-left)*.411)
  const rv=Math.min(halfWidth*.411,radius*Math.min(2.4,radius/ru))
  const u=Math.max(left+ru*1.193,Math.min(right-ru*1.193,x))
  const v=Math.max(-halfWidth+rv*1.193,Math.min(halfWidth-rv*1.193,z))
  const lift=Math.min(fall*.326,.0031,radius*.53)
  const depth=p.height*(1-grateLevel(fill))
  return {u,v,ru,rv,lift,depth}
}
