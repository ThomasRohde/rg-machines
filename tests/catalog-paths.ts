import type { V3 } from '../src/model'
import { diff,dot,add } from '../src/props/skin'

/** Minimum distance between two closed polylines or open paths.
 * Each pair reaches its minimum at a side or inside the parameter square. */
export function separation(a:V3[],b:V3[]){
  let best=Infinity
  const clamp=(v:number)=>Math.max(0,Math.min(1,v))
  for(let i=1;i<a.length;i++)for(let j=1;j<b.length;j++){
    const u=diff(a[i],a[i-1]),v=diff(b[j],b[j-1]),w=diff(a[i-1],b[j-1])
    const A=dot(u,u),B=dot(u,v),C=dot(v,v),D=dot(w,u),E=dot(w,v)
    const den=A*C-B*B
    const test=(s:number,t:number)=>{
      const d=add(add(w,u,s),v,-t)
      best=Math.min(best,dot(d,d))
    }
    if(den>0){
      const s=(B*E-C*D)/den,t=(A*E-B*D)/den
      if(s>0&&s<1&&t>0&&t<1)test(s,t)
    }
    for(const k of [0,1]){
      test(k,clamp((k*B+E)/C))
      test(clamp((k*B-D)/A),k)
    }
  }
  return Math.sqrt(best)
}
