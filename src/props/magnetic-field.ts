import type { Part, V3 } from '../model'

export type Pole={p:Part,point:V3,strength:number}
export const soft=.013**2
export const poleOffset=(p:Part,s:number):V3=>p.kind==='magnet'?[p.length*.426*s,0,0]:[p.length*.429*s,.037,-.011]

export function field(poles:Pole[],point:V3,exclude?:Part){
  const v:V3=[0,0,0]
  for(const pole of poles){
    if(pole.p===exclude)continue
    const a=point[0]-pole.point[0],b=point[1]-pole.point[1],c=point[2]-pole.point[2]
    const d2=a*a+b*b+c*c
    if(d2>.36)continue
    const k=pole.strength*.00059/(soft+d2)**1.5
    v[0]+=k*a;v[1]+=k*b;v[2]+=k*c
  }
  return v
}
