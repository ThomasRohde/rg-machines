import type { BodySpec, Part, Q4, Shape, V3 } from '../model.ts'

export const face:Q4=[Math.SQRT1_2,0,0,Math.SQRT1_2]
export const across:Q4=[0,0,-Math.SQRT1_2,Math.SQRT1_2]
export const turn=(angle:number):Q4=>[0,0,Math.sin(angle/2),Math.cos(angle/2)]
export const yaw=(angle:number):Q4=>[0,Math.sin(angle/2),0,Math.cos(angle/2)]
export const rotateX=(angle:number):Q4=>[Math.sin(angle/2),0,0,Math.cos(angle/2)]
export const box=(tag:string,size:V3,pos:V3,rot?:Q4,fraction?:number):Shape=>({tag,type:'box',size,pos,rot,fraction})
export const disc=(tag:string,d:number,h:number,pos:V3,rot?:Q4,fraction?:number):Shape=>({tag,type:'cylinder',size:[d,h,d],pos,rot,fraction})
export const ball=(tag:string,d:number,pos:V3,fraction?:number):Shape=>({tag,type:'sphere',size:[d,d,d],pos,fraction})
/** Quarter-round rolling edges in both the physics and the turned stock. */
export const rollerEdge=(diameter:number,width:number)=>Math.min(.0425*width,.032*diameter)
export const rollingLip=(diameter:number,width:number)=>Math.min(width*.32,diameter*.05)

export function turnedRim(diameter:number,width:number,bore=0,recess=0):[number,number][] {
  const lip=rollingLip(diameter,width),r=diameter*.5,h=width*.5
  const end:[number,number][]=[[bore,h-recess]]
  if(recess)end.push([(r-lip)*.95,h-recess],[(r-lip)*.98,h])
  for(let i=0;i<=6;i++){
    const a=i*Math.PI/12
    end.push([r-lip+lip*Math.sin(a),h-lip+lip*Math.cos(a)])
  }
  const both=[...end.map(([x,y]):[number,number]=>[x,-y]),...end.reverse()]
  // Split the face and the inside wall at the turn of a bored flange.
  if(bore)both.push([bore,h-recess],[bore,-h+recess])
  return both
}

export const stockRadius=(length:number,height:number,width:number)=>Math.min(.11*Math.min(length,height,width),.007)
/** Solid marbles and thin-walled balls share rolling contacts and seats. */
export const isBall=(p:Part)=>p.kind==='marble'||p.kind==='pingpong'
export const sides=[-1,1]
export const circle=(n:number,step:(a:number,i:number)=>Shape)=>Array.from({length:n},(_,i)=>step(i*2*Math.PI/n,i))

export function localPoint(p:Part,[x,y,z]:V3):V3 {
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  return [p.pos[0]+x*c+z*s,p.pos[1]+y,p.pos[2]+z*c-x*s]
}

export function rig(p:Part) {
  const s=Math.sin(p.yaw), c=Math.cos(p.yaw)
  const base=(...shapes:Shape[]):BodySpec=>({
    key:p.id+':base',partId:p.id,pos:[...p.pos],rot:yaw(p.yaw),motion:'fixed',shapes,
  })
  const free=(center:V3,shapes:Shape[],i=0):BodySpec=>({
    key:p.id+':'+i,partId:p.id,pos:localPoint(p,center),rot:yaw(p.yaw),motion:'dynamic',shapes,
  })
  const hinge=(center:V3,shapes:Shape[],limits?:[number,number],i=0,axis:V3=[0,0,1]):BodySpec=>{
    const b=free(center,shapes,i)
    return {...b,motion:'hinge',hinge:{anchor:b.pos,axis:[axis[0]*c+axis[2]*s,axis[1],axis[2]*c-axis[0]*s],limits}}
  }
  const slide=(center:V3,axis:V3,limits:[number,number],shapes:Shape[],i=0):BodySpec=>({
    ...free(center,shapes,i),motion:'slide',guide:{anchor:center,axis,limits},
  })
  return {base,free,hinge,slide}
}
