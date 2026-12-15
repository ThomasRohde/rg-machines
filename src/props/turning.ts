import type { V3 } from '../model.ts'
import type { Surface } from '../art/materials.ts'

/** One indexed shell for contact and finish. A hole replaces part of the
 * surface. Its return or the next fitting uses the same boundary indices. */
export class Turning {
  vertices:number[]=[]
  indices:number[]=[]
  finishes=new Map<Surface,number[]>()
  normals:number[]=[]
  uv:number[]=[]
  steps:number

  constructor(steps:number){this.steps=steps}

  point(v:V3,u=0,t=0,normal?:V3){
    this.uv.push(u,t)
    this.normals.push(...(normal??[0,0,0]))
    return this.vertices.push(...v)/3-1
  }

  row(radius:number,y:number|((i:number)=>number)){
    const n=this.steps
    if(!radius&&typeof y==='number')return Array<number>(n).fill(this.point([0,y,0],.5,y))
    return Array.from({length:n},(_,i)=>{
      const a=i*2*Math.PI/n,h=typeof y==='number'?y:y(i)
      return this.point([radius*Math.cos(a),h,-radius*Math.sin(a)],i/n,h)
    })
  }

  triangle(a:number,b:number,c:number,coat:Surface){
    if(a===b||b===c||a===c)return
    let list=this.finishes.get(coat)
    if(!list)this.finishes.set(coat,list=[])
    list.push(a,b,c)
    this.indices.push(a,b,c)
  }

  strip(a:number[],b:number[],coat:Surface,skip?:(i:number)=>boolean){
    for(let i=0;i<a.length;i++){
      if(skip?.(i))continue
      const j=(i+1)%a.length
      this.triangle(a[i],a[j],b[i],coat)
      this.triangle(b[i],a[j],b[j],coat)
    }
  }

  /** Ordered edge around the open panel, from its lower left corner. */
  edge(rows:number[][],start:number,width:number){
    const n=this.steps,j=(i:number)=>(n+start+i)%n
    const a=rows[0],b=rows.at(-1)!
    return [...Array.from({length:width},(_,i)=>a[j(i)]),
      ...rows.slice(0,-1).map(row=>row[j(width)]),
      ...Array.from({length:width},(_,i)=>b[j(width-i)]),
      ...rows.slice(1).reverse().map(row=>row[j(0)])]
  }
}
