import type {Part,V3} from '../model.ts'
import type {Surface} from '../art/materials.ts'
import {sides} from './rig.ts'
import {Turning} from './turning.ts'

const tau=2*Math.PI

/** The wing roots are the two long faces removed from the keel. Sweeping
 * out from those shared edges closes every fold, including the thin tips. */
export function dart(p:Part){
  const d=p.length,w=p.width,s=new Turning(4)
  const half=Math.min(.00059,w*.006,d*.0037),paper=half*.51
  const base=p.material==='red'?'bunting':'sailcloth'
  const section=(back:number,front:number,y:number,r:number)=>
    [[back,y,r],[front,y,r],[front,y,-r],[back,y,-r]].map(([x,y,z])=>s.point([x*d,y,z],x,y/d))
  const seal=(row:number[],m:Surface)=>{
    s.triangle(row[0],row[1],row[2],m)
    s.triangle(row[0],row[2],row[3],m)
  }
  const ends=section(-.307,.347,-d*.136,half*.54)
  seal([...ends].reverse(),'linen')
  let last=ends
  const lip:number[]=[]
  for(const [u,r,coat] of [[.98,1,'linen'],[.93,1,base],[.872,1,'denim'],[.84,1,'sailcloth'],
    [.79,1,base],[0,1,base]] as const){
    const row=section(-.32+.013*u,.52-.173*u,-d*.136*u-paper*(1-u),half*r)
    if(u===.98)lip.push(...row)
    s.strip(last,row,coat)
    last=row
  }
  const top=section(-.32,.52,paper,half)
  s.strip(last,top,'linen',i=>i%2===0)
  seal(top,'linen')
  const points=(indices:number[])=>Float32Array.from(indices.flatMap(i=>s.vertices.slice(3*i,3*i+3)))
  const keel=points([...ends,...lip,...last,...top])
  const wings=sides.map(side=>{
    const i=side===1?0:2,root=[last[i],last[i+1],top[i+1],top[i]]
    let prev=root
    for(const [u,coat] of [[.017,'linen'],[.682,base],[.749,'denim'],[.819,'sailcloth'],
      [.886,'bunting'],[.959,base],[1,base]] as const){
      const row=root.map(k=>{
        const x=s.vertices[3*k],y=s.vertices[3*k+1]+.034*w*u
        return s.point([x*(1-u)+d*(x>0?-.395:-.436)*u,y,side*(half+(w*.5-half)*u)],x/d,u)
      })
      s.strip(prev,row,coat)
      prev=row
    }
    seal(prev,'linen')
    return points([...root,...prev])
  })
  return {s,keel,wings}
}

/** Print the maker's mark into the shell itself. The welded equator
 * stops at the stamp, and even the dots share the authored rolling radius. */
export function celluloid(p:Part){
  const s=new Turning(128),n=s.steps,r=p.length*.5
  const white=p.material!=='red',coat=white?'warmWhite':'persimmon',ink=white?'ink':'sailcloth'
  const pt=(x:number,y:number,z=Math.sqrt(1-x*x-y*y))=>
    s.point([x*r,y*r,z*r],x,y,[x,y,z])
  const grid:number[][]=[]
  let last=Array<number>(n).fill(pt(0,-1,0))
  for(let j=-31;j<=32;j++){
    const a=j*tau/n,inside=Math.abs(j)<6
    const y=j===0?-.0038:j===1?.0038:Math.sin(a)
    const h=Math.sqrt(1-y*y)
    const row=j===32?Array<number>(n).fill(pt(0,1,0)):Array.from({length:n},(_,i)=>
      inside&&(i<6||i>n-6)?-1:pt(h*Math.sin(i*tau/n),y,h*Math.cos(i*tau/n)))
    const patch=j>-6&&j<=6
    s.strip(last,row,j===1?'linen':coat,i=>patch&&(i<6||i>=n-6))
    if(Math.abs(j)<=6)grid.push(row)
    last=row
  }
  const circle=(edge:number[],x:number,rad:number)=>edge.map((_,i)=>{
    const a=tau*(i/edge.length-.375)
    return pt(x+rad*Math.cos(a),rad*Math.sin(a))
  })
  const window=s.edge(grid,-6,12),rim=circle(window,0,.169),label=circle(window,0,.144)
  s.strip(window,rim,coat)
  s.strip(rim,label,ink)
  // Three adjoining squares leave a round socket for each ink spot.
  const inside=new Turning(19)
  const cells=Array.from({length:7},(_,y)=>Array.from({length:19},(_,x)=>
    x%6&&y>0&&y<6?-1:pt((x-9)*.013,(y-3)*.013)))
  const border=inside.edge(cells,0,18)
  s.strip(label,border.map((_,i)=>border[(i+3)%border.length]),coat)
  for(let j=0;j<3;j++){
    const x=(j-1)*.078,edge=inside.edge(cells,j*6,6),dot=circle(edge,x,.025)
    s.strip(edge,dot,coat)
    s.strip(dot,Array<number>(dot.length).fill(pt(x,0)),ink)
  }
  return s
}

/** A slight taper moves the widest latitude above the centre. Normalize
 * ∫πr²dy to the prescribed fill volume before turning the neck down. */
function latex(d:number,t:number):[number,number]{
  const c=.12
  const r=.5*d*(1+c*t)*Math.sqrt((1-t*t)/(1.011*(1+c*c/5)))
  return [r,d*(.5055*t-.0055)]
}
const hem=-.997
export function inflation(p:Part){
  const n=96,s=new Turning(n),d=p.length
  const coat=p.material==='red'?'tomato':'porcelain',lip=p.material==='red'?'scarlet':'ivory'
  let prev=s.row(0,-d*.534)
  const add=(r:number,y:number,m:Surface)=>{
    const row=s.row(r,y)
    s.strip(prev,row,m)
    prev=row
  }
  // Hollow mouth, rolled bead, taper, cinched waist and knot.
  for(const [x,y] of [[.014,-.534],[.033,-.564],[.034,-.569],[.037,-.572],[.045,-.572],
    [.049,-.569],[.049,-.565],[.046,-.562],[.041,-.56],[.018,-.538],[.017,-.533],
    [.026,-.531],[.031,-.526],[.033,-.521],[.03,-.516],[.022,-.514],[.023,-.512]])add(x*d,y*d,lip)
  const low=Math.asin(hem)
  for(let i=0;i<=70;i++)add(...latex(d,Math.sin(low+(tau/4-low)*i/70)),coat)
  return s
}

export function latexHull(p:Part){
  const low=Math.asin(hem)
  return Float32Array.from(Array.from({length:43},(_,i)=>{
    const [r,y]=latex(p.length,Math.sin(low+(tau/4-low)*i/42))
    return Array.from({length:r===0?1:64},(_,j)=>[r*Math.cos(tau*j/64),y,r*Math.sin(tau*j/64)]).flat()
  }).flat())
}

const spokes=12
const aperture=(p:Part)=>Math.acos(Math.sqrt(p.tune!.vent*.01))
export const canopyTop=(p:Part)=>p.height+p.length*(.035+.186*Math.sin(aperture(p)))

/** Join the two sides of the twelve gores along the scalloped lower
 * hem and the real circular vent. Closed crowns share a single pole. */
export function canopy(p:Part){
  const seg=16,n=spokes*seg,s=new Turning(n),d=p.length,stop=aperture(p)
  const colour=p.material==='red'?'bunting':'denim'
  const layer=(v:number,inside:boolean)=>{
    if(v===1&&p.tune!.vent===0)return s.row(0,canopyTop(p)-(inside?.0025*d:0))
    const a=stop*v,r=Math.cos(a)*(inside?.4976:.5)*d
    return Array.from({length:n},(_,i)=>{
      const k=i%seg,sector=Math.floor(i/seg)
      const u=k===0?0:k===1?.018:k===seg-1?.982:(k-1)/(seg-2)
      const az=tau*(sector+u)/spokes
      const swell=Math.sin(Math.PI*u)**2*Math.sin(stop)*(.102*v-.016)*(1-v)**2
      const y=.035+.186*Math.sin(a)+swell-(inside?.0025*(.31+.69*Math.sin(a)):0)
      return s.point([r*Math.cos(az),p.height+y*d,-r*Math.sin(az)],i/n,v)
    })
  }
  let outer=layer(0,false),lining=layer(0,true)
  s.strip(lining,outer,'linen')
  const gore=(a:number[],b:number[],hem:boolean)=>{
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      const m=hem||i%seg===0||j%seg===0?'linen':Math.floor(i/seg)%2?'sailcloth':colour
      s.triangle(a[i],a[j],b[i],m)
      s.triangle(a[j],b[j],b[i],m)
    }
  }
  for(const v of [.026,...Array.from({length:15},(_,i)=>(i+1)/16),.974,1]){
    const top=layer(v,false),bottom=layer(v,true)
    const hem=v===.026||v===1&&p.tune!.vent>0
    gore(outer,top,hem)
    gore(bottom,lining,hem)
    outer=top
    lining=bottom
  }
  if(p.tune!.vent>0)s.strip(outer,lining,'linen')
  return s
}

export function shrouds(p:Part){
  const d=p.length,w=p.width,h=p.height
  const stop=Math.min(aperture(p),Math.acos(.196))
  const line=Math.min(d*.00276,w*.019),lug=Math.min(d*.0072,w*.046)
  return Array.from({length:spokes},(_,i)=>{
    const at=(r:number,y:number):V3=>[r*Math.cos(tau*i/spokes),y,-r*Math.sin(tau*i/spokes)]
    return {line,lug,peg:at(w*.379,w),hem:at(.499*d,h+.035*d),
      head:at(.499*d*Math.cos(stop),h+d*(.035+.186*Math.sin(stop))),
      boss:at(.067*d,h+d*.254)}
  })
}
