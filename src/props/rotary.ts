import type { Part,V3 } from '../model.ts'
import type { Surface } from '../art/materials.ts'
import { tau,slider } from './gearing.ts'
import { Turning } from './turning.ts'

/** One casting. The back and front meet around each swept spoke, so
 * both the collision shape and the finished wheel have seven openings. */
export function flyCasting(p:Part) {
  const d=p.length,n=32,steps=n*7
  const s=new Turning(steps),coat=p.material
  const row=(r:number,z:number,curve=0,width=8)=>{
    const rim=tau/7
    return Array.from({length:steps},(_,i)=>{
      const j=i%n
      const k=j<8?width*(j/8-.5):width*.5+(n-width)*(j-8)/24
      const a=Math.PI/2+rim*(Math.floor(i/n)+k/n)+curve
      return s.point([d*r*Math.cos(a),d*r*Math.sin(a),z*d],r*Math.cos(a),r*Math.sin(a))
    })
  }
  const hub=(side:number)=>{
    const centre=Array<number>(steps).fill(s.point([0,0,d*.136*side]))
    let from=centre
    for(const [r,h] of [[.073,.136],[.086,.126],[.086,.099],[.109,.079],[.109,.073],[.109,.038],[.109,.037]]){
      const to=row(r,h*side,0,15)
      s.strip(side<0?from:to,side<0?to:from,'bronze')
      from=to
    }
    return from
  }
  const window=(i:number)=>i%n>=8
  let low=hub(-1),high=hub(1)
  s.strip(low,high,coat,i=>!window(i))
  for(let j=1;j<=23;j++){
    const t=j/23,h=.037-.009*Math.sin(t*Math.PI)
    const r=.109+t*.28,angle=-.34*Math.sin(Math.PI*t)+.145*t
    const width=15*(.109/r)+2.46*t**8
    const next=row(r,-h,angle,width),above=row(r,h,angle,width)
    s.strip(low,next,coat,window)
    s.strip(above,high,coat,window)
    for(let i=0;i<steps;i+=n)for(const edge of [0,8]){
      const k=i+edge,a=low[k],b=next[k],c=above[k],e=high[k]
      if(edge){s.triangle(a,c,b,coat);s.triangle(a,e,c,coat)}
      else{s.triangle(a,b,c,coat);s.triangle(a,c,e,coat)}
    }
    low=next
    high=above
  }
  s.strip(high,low,coat,i=>!window(i))
  const band=(a:number[],b:number[],m:Surface,mark=false)=>{
    if(!mark)return s.strip(a,b,m)
    const inset=(i:number)=>i===3||i===4
    s.strip(a,b,m,inset)
    s.strip(a,b,'scarlet',i=>!inset(i))
  }
  const face=(start:number[],side:number)=>{
    let a=start
    for(const [r,z] of [[.389,.039],[.389,.06],[.391,.065],[.397,.068],
      [.403,.068],[.41,.068],[.472,.068],[.479,.068],[.488,.068],[.496,.062],[.5,.052],[.5,.045]]){
      const b=row(r,z*side,.145,15*.109/.389+2.46)
      band(side<0?a:b,side<0?b:a,r===.41||r===.479?'bronze':coat,r>.397)
      a=b
    }
    return a
  }
  band(face(low,-1),face(high,1),coat,true)
  return s
}

export const axialTool=(p:Part)=>p.kind==='cam'||p.kind==='crank'||p.kind==='flywheel'

export function eccentric(p:Part,angle:number){
  const d=p.length,o=d*p.tune!.lift*.005
  const x=o*Math.sin(angle),y=-o*Math.cos(angle)
  const span=Math.sqrt((d*.574)**2-x*x)
  const low=d*.574-o
  return {x,y,low,yoke:span+y,ratio:x*(1+y/span),stop:d*.925}
}

/** The crosshead is supported even at the inboard dead point of
 * the shortest crank. The inboard end of the rail clears the pin. */
export function crosshead(p:Part){
  const d=p.length,centre=d*p.tune!.rod
  const left=Math.max(.589*d,centre-.766*d),right=centre+.766*d
  return {centre,left,right,deck:[(left+right)*.5,p.height-d*.19,d*.124] as V3}
}

export function linkPose(p:Part,a:number){
  const d=p.length,L=d*p.tune!.rod,r=d*.5
  const x=-r*Math.cos(a),y=-r*Math.sin(a)
  const end=L-r+slider(a,r,L).position
  return {x,y,end,angle:Math.atan2(-y,end-x)}
}
