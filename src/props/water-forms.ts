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
export type PipeStation=[x:number,y:number,angle:number,outer?:number,coat?:Surface]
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
    const coat=v[4]??lining
    if(sign>0)s.strip(rim(v[3]??outer),rim(inner),coat)
    else s.strip(rim(inner),rim(v[3]??outer),coat)
  }
  end(line[0],-1)
  end(line.at(-1)!,1)
  const skin=(i:number)=>{
    const r=line[i][3]??outer
    const bevel=(j:number)=>line[j]&&r!==(line[j][3]??outer)
    return ring(line[i],r,bevel(i-1)||bevel(i+1)?0:1)
  }
  let last=skin(0)
  for(let i=1;i<line.length;i++){
    const row=skin(i)
    s.strip(last,row,line[i][4]??m)
    last=row
  }
  last=ring(line.at(-1)!,inner,-1)
  for(let i=line.length-2;i>=0;i--){
    const row=ring(line[i],inner,-1)
    s.strip(last,row,line[i+1][4]??lining)
    last=row
  }
  return s
}

export const corkEdge=(p:Part)=>Math.min(.039*p.length,.091*p.height)

/** Cork has soft arrises and small lenticels in its bark. Keep both
 * bands and the stamped circles on the contact surface, even on a
 * shallow disc. The end grain is cut across the cylinder axis. */
export function plug(p:Part){
  const r=p.length*.5,h=p.height,lip=corkEdge(p),yt=h*.5
  const ink=p.material==='red'?'scarlet':'teal'
  const s=new Turning(144)
  let last=s.row(0,-yt)
  const ring=(radius:number,y:number,coat:Surface='buoy',dimple=0)=>{
    const row=s.row(radius,y)
    for(const [j,i] of row.entries()){
      const x=s.vertices[3*i],z=s.vertices[3*i+2]
      if(Math.abs(y)===yt){
        s.uv[2*i]=.5+x/p.length
        s.uv[2*i+1]=.5+z/p.length
        s.normals[3*i+1]=Math.sign(y)
      }else{
        s.uv[2*i]=.5+.369*x/r
        s.uv[2*i+1]=.5+.62*y/h+.103*z/r
        if(dimple){
          const k=((j*2531+dimple*3623+(j+12)*(dimple+1)*521)>>>0)%643
          const depth=k<17?Math.min(lip*.104,.00031)*(1-k/17):0
          s.vertices[3*i]*=1-depth/r
          s.vertices[3*i+2]*=1-depth/r
        }
      }
    }
    s.strip(last,row,coat)
    last=row
  }
  s.uv[1]=.5
  ring(r-lip,-yt)
  for(let i=1;i<=6;i++){
    const a=i*Math.PI/12
    ring(r-lip+lip*Math.sin(a),-yt+lip*(1-Math.cos(a)))
  }
  for(let i=1;i<34;i++)ring(r,-yt+lip+(yt-lip+.232*h)*i/34,'buoy',i)
  ring(r,.232*h)
  ring(r,.264*h,ink)
  ring(r,.298*h)
  ring(r,.332*h,ink)
  ring(r,yt-lip)
  for(let i=1;i<=6;i++){
    const a=i*Math.PI/12
    ring(r-lip+lip*Math.cos(a),yt-lip*(1-Math.sin(a)))
  }
  ring(.674*r,yt)
  ring(.634*r,yt,'toastDark')
  ring(.481*r,yt)
  ring(.431*r,yt,ink)
  ring(.383*r,yt)
  ring(.091*r,yt,ink)
  ring(.065*r,yt,'bronze')
  ring(0,yt,'brassRim')
  return s
}

/** Two hardwood rims capture the ends of the paddles. The hub, spokes
 * and fasteners turn together. Axle clearances vary with paddle width. */
export function millRim(p:Part,side:number){
  const d=p.length,w=p.width,m=p.material
  const lo=w*(side>0?.5:-.55),hi=lo+.05*w
  const inner=d*.309,outer=d*.369,f=Math.min(.005*d,.0125*w)
  const s=new Turning(144)
  const row=(r:number,z:number)=>Array.from({length:s.steps},(_,j)=>{
    const a=j*2*Math.PI/s.steps,x=r*Math.cos(a),y=r*Math.sin(a)
    return s.point([x,y,z],x/.48,y/.148)
  })
  const bottom=row(inner+f,lo)
  let last=bottom
  const edge=(r:number,z:number,coat:Surface=m)=>{
    const next=row(r,z)
    s.strip(last,next,coat)
    last=next
  }
  edge(.32*d,lo)
  edge(.327*d,lo,'brassRim')
  edge(outer-f,lo)
  edge(outer-f*.23,lo+f*.23)
  edge(outer,lo+f)
  edge(outer,hi-f)
  edge(outer-f*.23,hi-f*.23)
  edge(outer-f,hi)
  edge(.327*d,hi)
  edge(.32*d,hi,'brassRim')
  edge(inner+f,hi)
  edge(inner,hi-f)
  edge(inner,lo+f)
  s.strip(last,bottom,m)
  return s
}

/** Constant bore, even through the tightest of the two quarter bends.
 * Distance runs up from the inlet, along the crown and down to the outlet. */
export function siphonPath(p:Part){
  const inner=p.tune!.bore*.0005,h=p.height,half=p.length*.46
  const r=inner+Math.min(.0017,inner*.35,h*.016)
  const low=h*p.tune!.depth*.01,high=h*.049
  const bend=Math.max(r*1.14,Math.min(p.length*.156,h*.171,(h-low)*.65))
  const rise=h-low-bend,fall=h-high-bend
  const arc=Math.PI*bend*.5,run=2*(half-bend)
  const length=rise+2*arc+run+fall,mid=rise+arc+run*.5
  const sample=(s:number):[number,number,number]=>{
    if(s<=rise)return [-half,low+s,-Math.PI*.5]
    if(s>=length-fall)return [half,high+length-s,Math.PI*.5]
    const x=s-mid
    if(Math.abs(x)<=run*.5)return [x,h,0]
    const a=(x-Math.sign(x)*run*.5)/bend
    return [Math.sign(x)*run*.5+bend*Math.sin(a),h-bend+bend*Math.cos(a),a]
  }
  const corner=(s:number)=>Array.from({length:25},(_,j)=>s+arc*j/24)
  const turns=[...corner(rise),...corner(rise+arc+run)]
  return {r,inner,low,high,rise,fall,half,bend,run,length,mid,sample,turns}
}

export function siphonGlass(p:Part){
  const {r,inner,length,rise,fall,mid,run,sample,turns}=siphonPath(p)
  const line:PipeStation[]=[],metal=p.material
  const point=(s:number,radius:number,coat:Surface)=>line.push([...sample(s),radius,coat])
  // The sleeve and the turned flares replace sections of the glass wall.
  // No solid ferrule closes the passage. Even a high intake has a flat seat.
  const ends=(start:boolean)=>{
    const l=Math.min(r*1.82,(start?rise:fall)*.89)
    const profile:[number,number,Surface][]=[[0,1.103,metal],[.061,1.187,metal],
      [.274,1.187,metal],[.324,1.109,'bronze'],[.584,1.109,'bronze'],[.615,1.158,metal],
      [.723,1.158,'brassRim'],[.76,1.121,metal],[.94,1.121,metal],[1,1,metal]]
    if(start)for(const [u,k,c] of profile)point(l*u,r*k,c)
    else for(let j=profile.length-1;j>=0;j--){
      const [u,k]=profile[j]
      point(length-l*u,r*k,profile[j+1]?.[2]??'tubeGlass')
    }
  }
  ends(true)
  for(const s of turns.slice(0,25))point(s,r,'tubeGlass')
  for(const side of [-1,0,1]){
    const centre=mid+side*run*.319,span=r*(side?.32:.899)
    const size=side?1.146:1.266
    point(centre-span,r,'tubeGlass')
    point(centre-.82*span,r*size,metal)
    point(centre+.82*span,r*size,side?metal:'bronze')
    point(centre+span,r,metal)
  }
  for(const s of turns.slice(25))point(s,r,'tubeGlass')
  ends(false)
  return plumbing(line,r,inner,'tubeGlass','tubeGlass')
}
