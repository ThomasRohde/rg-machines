import type {Part,V3} from '../model.ts'
import type {Surface} from '../art/materials.ts'
import {Turning} from './turning.ts'

/** Bowl and strainer dimensions in fractions of diameter and height.
 * The total integral matches the original rated capacity to 0.04%.
 * The authored volume (including that of legacy traces) stays unchanged. */
export const cup=[[.107,.593],[.316,.65],[.415,.795],[.455,.945],[.465,.985]]
const segment=(a:number,b:number,y:number)=>y*(a*a+a*b+b*b)/3
const volumes=cup.slice(1).map(([b,y],i)=>segment(cup[i][0],b,y-cup[i][1]))
const capacity=volumes.reduce((a,b)=>a+b,0)

/** Inner wall of the spun bowl at a given elevation. Portions of the
 * incoming stream that touch the wall flow down to the pool. */
export function bowlRadius(elevation:number){
  for(let i=1;i<cup.length;i++){
    const [b,high]=cup[i]
    if(elevation>high)continue
    const [a,low]=cup[i-1]
    return a+(b-a)*Math.max(0,(elevation-low)/(high-low))
  }
  return cup.at(-1)![0]
}

// Invert the sum of the frustum volumes. A linear height gauge would
// leave poured water suspended in the air or cutting into the wall.
export function pool(fill:number){
  let remaining=fill*capacity
  for(const [i,v] of volumes.entries()){
    if(remaining>v){remaining-=v;continue}
    const [r,y]=cup[i],[b,top]=cup[i+1]
    const radius=Math.cbrt(r**3+3*(b-r)*remaining/(top-y))
    return {radius,height:y+(top-y)*(radius-r)/(b-r)}
  }
  return {radius:.465,height:.985}
}

export function distributor(p:Part){
  const d=p.length,h=p.height,m=p.material
  const s=new Turning(112)
  let a=s.row(d*.107,h*.013)
  const base=a
  const edge=(x:number,y:number,c:Surface=m)=>{
    const next=s.row(d*x,h*y)
    s.strip(a,next,c)
    a=next
  }
  edge(.138,.013,'brassRim')
  edge(.15,.021,'brassRim')
  edge(.15,.087,'bronze')
  edge(.132,.099,'brassRim')
  edge(.132,.191)
  edge(.147,.206,'bronze')
  edge(.167,.234)
  edge(.18,.282)
  edge(.18,.338)
  edge(.167,.386)
  edge(.147,.414)
  edge(.132,.429,'bronze')
  edge(.132,.517)
  edge(.149,.524,'brassRim')
  edge(.149,.548,'bronze')
  edge(.34,.61)
  edge(.362,.635)
  edge(.447,.78)
  edge(.451,.79,'brassRim')
  edge(.453,.803,'bronze')
  edge(.487,.94)
  edge(.491,.955)
  edge(.498,.962,'brassRim')
  edge(.5,.976,'brassRim')
  edge(.497,.989,'brassRim')
  edge(.49,.997,'brassRim')
  edge(.48,1,'brassRim')
  edge(.47,.997,'brassRim')
  for(const [x,y] of [...cup].reverse())edge(x,y,y>.95?'brassRim':m)
  edge(.107,.584,'bronze')
  edge(.107,.024,'bronze')
  s.strip(a,base,'brassRim')
  return s
}

export const spindle=(p:Part):V3=>[0,.31*p.height,.536*p.length]

/** A bored pipe with annular end faces. The bend lies in the XY plane.
 * Tangent angle is measured clockwise from +X. */
export type PipeStation=[x:number,y:number,angle:number]
export function plumbing(line:PipeStation[],outer:number,inner:number,m:Surface,lining:Surface){
  const s=new Turning(48)
  const ring=([x,y,a]:PipeStation,r:number,side:number)=>Array.from({length:s.steps},(_,j)=>{
    const theta=j*2*Math.PI/s.steps
    const u=Math.cos(theta)*Math.sin(a),v=Math.cos(theta)*Math.cos(a),w=Math.sin(theta)
    return s.point([x+r*u,y+r*v,r*w],j/s.steps,x-y,[u*side,v*side,w*side])
  })
  const end=(v:PipeStation,sign:number)=>{
    const rim=(r:number)=>ring(v,r,sign).map(i=>{
      s.normals[i*3]=sign*Math.cos(v[2])
      s.normals[i*3+1]=-sign*Math.sin(v[2])
      s.normals[i*3+2]=0
      return i
    })
    if(sign>0)s.strip(rim(outer),rim(inner),lining)
    else s.strip(rim(inner),rim(outer),lining)
  }
  end(line[0],-1)
  end(line.at(-1)!,1)
  let last=ring(line[0],outer,1)
  for(const point of line.slice(1)){
    const row=ring(point,outer,1)
    s.strip(last,row,m)
    last=row
  }
  last=ring(line.at(-1)!,inner,-1)
  for(const point of line.slice(0,-1).reverse()){
    const row=ring(point,inner,-1)
    s.strip(last,row,lining)
    last=row
  }
  return s
}
