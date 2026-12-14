import type { Part, Shape, V3 } from '../model.ts'

// A calibrated free bar approximation. With the same alloy and section,
// flexural pitch scales with thickness and inverse span squared. The steel
// blank is thinner for the same nominal pitch. The stand is clamped.
export const concertSpan=.14
export const spanFor=(semitonesFromA5:number)=>concertSpan*2**(-semitonesFromA5/24)
export function barFrequency(p:Part) {
  return Math.max(70,Math.min(3500,880*(concertSpan/p.width)**2*(p.height/.028)))
}
export function chimeShapes(p:Part):Shape[] {
  const {length:x,height:h,width:z}=p
  const thickness=h*(p.material==='steel'?.118:.175)
  const base=h*.52, pad=h-base-thickness
  const box=(tag:string,size:V3,pos:V3):Shape=>({type:'box',tag,size,pos})
  return [
    box('soundbox',[x*.75,base,z*.89],[0,base/2,0]),
    ...[-1,1].map(side=>box('felt',[x*.6,pad,z*.052],[0,base+pad/2,side*z*.276])),
    box('tonebar',[x,thickness,z],[0,h-thickness/2,0]),
  ]
}

export function onToneBar(p:Part,point:V3) {
  const bar=chimeShapes(p).at(-1)!
  const dx=point[0]-p.pos[0], dz=point[2]-p.pos[2], c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const local=[c*dx-s*dz,point[1]-p.pos[1],s*dx+c*dz]
  return local.every((v,i)=>Math.abs(v-bar.pos[i])<=bar.size[i]/2+.002)
}
