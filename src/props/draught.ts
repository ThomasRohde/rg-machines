import type {Part,V3} from '../model.ts'
import type {Surface} from '../art/materials.ts'
import {sailDims} from './wind-layout.ts'
import {Turning} from './turning.ts'

/** One shell from the rectangular windway to the rolled lip. Holes
 * replace patches on both walls and share their boundary indices. */
export function pipe(p:Part){
  const n=96,tau=2*Math.PI,s=new Turning(n),d=p.length,w=p.width,h=p.height
  const metal=p.material==='steel'?'steel':'brass'
  const inside:Surface=metal==='brass'?'bronze':'steel'
  const loop=(f:(a:number,i:number)=>V3,normal?:(a:number)=>V3,cut=false)=>Array.from({length:n},(_,i)=>
    cut&&i>8&&i<24?-1:s.point(f(i*tau/n,i),i/n,0,normal?.(i*tau/n)))
  const round=(x:number,r:number,cut=false)=>loop(a=>[x,h+r*w*Math.cos(a),r*w*Math.sin(a)],
    r===.456?a=>[0,Math.cos(a),Math.sin(a)]:
    r===.325?a=>[0,-Math.cos(a),-Math.sin(a)]:undefined,cut)
  const square=(x:number,inlet:boolean,scale=1)=>loop((a,i)=>{
    const y=Math.cos(a),z=Math.sin(a),l=Math.max(Math.abs(y),Math.abs(z))
    const y0=inlet?.085:-.041,ry=inlet?.077:.256,rz=inlet?.255:.357
    // Align the walls on either side of the open reed slot.
    const j=i>n/2?i-n:i
    const u=Math.abs(j)<=12?Math.sign(j)*(Math.abs(j)<=8?
      Math.abs(j)*.201/8:.201+(rz-.201)*(Math.abs(j)-8)/4):rz*z/l
    return [x*d,h+w*(y0+scale*ry*y/l),scale*w*u]
  })
  let outer=square(-.5,false,.942),inner=square(-.5,true,1.076)
  s.strip(inner,outer,'ebony')
  const join=(o:number[],i:number[],coat:Surface,lining=coat,vent=false)=>{
    const skip=vent?(j:number)=>j<8||j>=n-8:undefined
    s.strip(outer,o,coat,skip)
    s.strip(i,inner,lining,skip)
    if(vent){
      const a=s.edge([outer,o],-8,16),b=s.edge([inner,i],-8,16)
      s.strip(a,b,'ebony')
    }
    outer=o
    inner=i
  }
  for(const x of [-.492,-.466,-.321,-.312])
    join(square(x,false),square(x,true),'ebony','ebony',x===-.321)
  const wall=(x:number,r:number,bore:number,m:Surface=metal)=>
    join(round(d*x,r),round(d*x,bore),m,inside)
  wall(-.278,.422,.267,'ebony')
  wall(-.263,.471,.304,'bronze')
  wall(-.237,.485,.32,'brassRim')
  wall(-.224,.456,.325)
  const radius=Math.min(.097*w,.036*d)
  for(const x of [-.113,.023,.159]){
    // The box in unrolled coordinates bounds a circular cut. Take
    // radial sections through the thickness, including the bevel.
    const cx=x*d,dx=radius*1.48
    const left=8,width=16
    const skip=(j:number)=>j>=left&&j<left+width
    join(round(cx-dx,.456),round(cx-dx,.325),metal,inside)
    const out=[outer],inn=[inner]
    for(let i=1;i<=16;i++){
      const after=cx+dx*(i/8-1)
      const u=round(after,.456,i<16),v=round(after,.325,i<16)
      s.strip(outer,u,metal,skip)
      s.strip(v,inner,inside,skip)
      out.push(u)
      inn.push(v)
      outer=u
      inner=v
    }
    let rim=s.edge(out,left,width)
    for(const [r,scale,m] of [[.456,1.24,metal],[.458,1.14,'brassRim'],[.451,1.025,'brassRim'],
      [.434,1,inside],[.339,1,inside],[.325,1.08,inside]] as const){
      const row=rim.map((_,i)=>{
        const a=tau*(i/rim.length-.375),z=radius*scale*Math.cos(a)
        const y=Math.sqrt((w*r)**2-z*z)
        const Y=y*.5-z*Math.sqrt(.75),Z=y*Math.sqrt(.75)+z*.5
        const side=r===.456?1:r===.325?-1:0
        return s.point([cx+radius*scale*Math.sin(a),h+Y,Z],0,0,
          side?[0,side*Y/(r*w),side*Z/(r*w)]:undefined)
      })
      s.strip(rim,row,m)
      rim=row
    }
    s.strip(rim,s.edge(inn,left,width),inside)
  }
  wall(.243,.456,.325)
  wall(.252,.472,.326,'bronze')
  wall(.271,.474,.327,'brassRim')
  wall(.281,.456,.331)
  wall(.316,.457,.343)
  wall(.359,.476,.365)
  wall(.406,.511,.404)
  wall(.457,.568,.468)
  wall(.473,.593,.486,'brassRim')
  wall(.486,.599,.504,'brassRim')
  wall(.496,.59,.521,'brassRim')
  wall(.5,.57,.544,'brassRim')
  s.strip(outer,inner,metal)
  return s
}

// Cantilever of constant length. The tangent at the clamp is fixed.
// The visible and contact meshes follow the same recorded breath.
export const reedLength=(p:Part)=>p.length*.138
export const reedAngle=(p:Part,age:number)=>age<=0?0:
  Math.min(.64,.197*p.width/reedLength(p))*Math.exp(-age*3)*Math.sin(age*148)
export const reedPoint=(p:Part,k:number,u:number):V3=>{
  const l=reedLength(p),a=k*u
  return [-p.length*.467+l*(Math.abs(k)<1e-8?u:Math.sin(a)/k),
    p.height+.191*p.width+(Math.abs(k)<1e-8?0:l*2*Math.sin(a*.5)**2/k),0]
}

/** A pair of rolls takes up unused cloth from the edges. Shared
 * boundaries carry the woven stripes, the hems and the three bars.
 * The two faces and narrow returns also form the contact surface. */
export function sailSkin(p:Part){
  const {bottom,top,span,roll,x,draft}=sailDims(p)
  const s=new Turning(36),m=p.material==='red'?'bunting':'denim'
  const thickness=Math.min(.004*p.length,.006*p.width)
  if(span>1e-6){
    const stops=[.018,.087,.104,.168,.331,.374,.418,.461,.505,.548,.753,.821,.913,.982,1]
    const rows=[0]
    for(const v of stops){
      const start=rows.at(-1)!,n=Math.ceil((v-start)*44)
      for(let j=1;j<=n;j++)rows.push(start+(v-start)*j/n)
    }
    const ink=(v:number,u:number)=>{
      if(v<.018||v>.982||Math.abs(u-.5)>.476)return 'linen'
      if(v<.087||v>.104&&v<.168||v>.821&&v<.913)return m
      if(v>.331&&v<.374&&Math.abs(u-.5)<.1875||
         v>.418&&v<.461&&Math.abs(u-.5)<.125||
         v>.505&&v<.548&&Math.abs(u-.5)<.0625)return m
      return 'sailcloth'
    }
    const n=rows.length,last=2*n-1
    let prev:number[]=[]
    for(let i=0;i<=48;i++){
      const u=i/48,y=(u-.5)*span
      const face=(v:number,side:number)=>{
        const lift=draft*Math.sin(Math.PI*v)*4*u*(1-u)
        return s.point([x+lift+side*thickness*.5,bottom+v*(top-bottom),y],u,v)
      }
      const col=[...rows.map(v=>face(v,1)),...rows.map(v=>face(v,-1)).reverse()]
      if(i){
        for(let j=0;j<=last;j++){
          const k=(j+1)%(last+1),r=Math.min(j,last-j-1)
          const colour=j===n-1||k===0?'linen':ink((rows[r]+rows[r+1])*.5,u-.5/48)
          s.triangle(prev[j],prev[k],col[j],colour)
          s.triangle(prev[k],col[k],col[j],colour)
        }
      }
      if(i===0||i===48)for(let j=0;j<n-1;j++){
        const a=i?j:last-j,b=i?j+1:last-j-1
        s.triangle(col[a],col[b],col[last-a],'linen')
        s.triangle(col[b],col[last-b],col[last-a],'linen')
      }
      prev=col
    }
  }
  for(const sign of [-1,1]){
    // The hem extends to the axle centre. At zero area the two
    // rolls sit side by side with their retaining ties visible.
    const z=sign*(span*.5+roll*.67)
    const r=span>roll*.72?roll:Math.min(roll,Math.abs(z)*.975)
    const row=(t:number,k:number)=>{
      const h=bottom+(top-bottom)*t
      if(!k)return Array(s.steps).fill(s.point([x,h,z]))
      return Array.from({length:s.steps},(_,i)=>{
        const a=i*Math.PI*2/s.steps
        return s.point([x+r*k*Math.cos(a),h,z-r*k*Math.sin(a)],i/s.steps,t)
      })
    }
    let prev=row(0,0)
    for(const [t,k,coat] of [[0,.955,m],[.006,1,m],[.092,1,m],[.095,1.024,'linen'],
      [.119,1.024,'linen'],[.122,1,'linen'],[.877,1,m],[.88,1.024,'linen'],
      [.904,1.024,'linen'],[.907,1,'linen'],[.994,1,m],[1,.955,m],[1,0,m]] as const){
      const next=row(t,k)
      s.strip(prev,next,coat)
      prev=next
    }
  }
  return s
}
