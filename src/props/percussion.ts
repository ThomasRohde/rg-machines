import type {Part,Take,V3} from '../model.ts'
import {Turning} from './turning.ts'

export const stations=10
export const lean=Math.asin((.211-.0635)/.731)
const tau=2*Math.PI

/** The quoted gap is free travel, in addition to the two dished
 * plates. Thin sheet and narrower rails keep even the shallow 13 mm
 * setting captive. Shoulders on the pin stop the bells on taller rims. */
export function jingle(p:Part){
  const d=p.length,h=p.height,gap=p.tune!.gap*.001
  const depth=Math.min(d*.021,h*.084,(h-gap)*.256)
  const rail=Math.min(h*.195,(h-gap-2*depth)*.45)
  const shoulder=h*.5-rail-gap*.5-depth
  const radius=d*.086,axis=d*.458
  return {gap,depth,rail,shoulder,radius,axis,
    pin:(i:number):V3=>[axis*Math.sin(i*tau/stations),0,axis*Math.cos(i*tau/stations)]}
}

export const arcCount=32

/** Turn both separate rails. Leave the space between them open. */
export function hoops(p:Part){
  const s=new Turning(100),{rail}=jingle(p),h=p.height,d=p.length
  const coat=p.material==='red'?'scarlet':'maple'
  const inner=d*.404,outer=d*.512,r=Math.min(d*.007,rail*.15)
  for(const y of [-h/2,h/2-rail]){
    const a=s.row(inner+r,y)
    let last=a
    const to=(x:number,t:number,m:'scarlet'|'maple'|'brass'|'bronze'=coat)=>{
      const row=s.row(x,y+t)
      s.strip(last,row,m)
      last=row
    }
    to(outer-r,0)
    to(outer-r*.27,r*.25)
    to(outer,r)
    to(outer,rail*.35)
    to(outer,rail*.388,'bronze')
    to(outer,rail*.593,'brass')
    to(outer,rail*.632,'bronze')
    to(outer,rail-r)
    to(outer-r*.27,rail-r*.25)
    to(outer-r,rail)
    to(inner+r,rail)
    to(inner+r*.27,rail-r*.25)
    to(inner,rail-r)
    to(inner,r)
    to(inner+r*.27,r*.25)
    s.strip(last,a,coat)
  }
  return s
}

/** The neck from the ferrule to the tangent of the spherical gourd. */
export const neckStart=.033
export const neckRadius=.067
const delta=.291-neckStart
export const shoulderAngle=Math.acos(.211/Math.hypot(delta,neckRadius))-Math.atan2(delta,neckRadius)
export const join=.291+.211*Math.sin(shoulderAngle)
export const joinRadius=.211*Math.cos(shoulderAngle)
export function throat(p:Part){
  const vertices:number[]=[]
  for(const [x,r] of [[neckStart,neckRadius],[join,joinRadius]])for(let i=0;i<56;i++){
    const a=i*tau/56
    vertices.push(p.length*r*Math.cos(a),p.length*(x-(join+neckStart)/2),p.length*r*Math.sin(a))
  }
  return new Float32Array(vertices)
}

type Vector={x:number,y:number,z:number}
type Rotation=Vector&{w:number}

/** Integrate two independent sliders on a pin. Coordinates denote the
 * travel of the facing lips. Their zero-thickness contact is at equal
 * coordinates. Split fast movement before solving the two end stops. */
export class Jingles{
  readonly travel:number
  readonly offsets:V3[]
  positions=new Float64Array(2*stations)
  private speed=new Float64Array(2*stations)
  private last=new Float64Array(3*stations)
  private velocity=new Float64Array(3*stations)
  private ready=false
  constructor(p:Part){
    const {gap,pin}=jingle(p)
    this.travel=gap
    this.offsets=Array.from({length:stations},(_,i)=>pin(i))
    this.positions.fill(-gap/2)
  }

  advance(at:Vector,q:Rotation,dt:number){
    const {x,y,z,w}=q
    const u=2*(x*y-z*w),v=1-2*(x*x+z*z),r=2*(y*z+x*w)
    const vel=this.velocity,last=this.last,half=this.travel/2
    let loudest=0,where:V3=[0,0,0]
    for(let i=0;i<stations;i++){
      const [a,,b]=this.offsets[i]
      const px=at.x+(1-2*(y*y+z*z))*a+2*(x*z+w*y)*b
      const py=at.y+2*(x*y+z*w)*a+2*(y*z-w*x)*b
      const pz=at.z+2*(x*z-w*y)*a+(1-2*(x*x+y*y))*b
      const j=3*i
      const dx=this.ready?(px-last[j])/dt:0,dy=this.ready?(py-last[j+1])/dt:0,dz=this.ready?(pz-last[j+2])/dt:0
      const push=(vel[j]-dx)*u+(vel[j+1]-dy-9.81*dt)*v+(vel[j+2]-dz)*r
      vel[j]=dx;vel[j+1]=dy;vel[j+2]=dz
      last[j]=px;last[j+1]=py;last[j+2]=pz
      if(!this.ready)continue
      const k=2*i
      let lo=this.positions[k],hi=this.positions[k+1]
      let l=this.speed[k]+push,h=this.speed[k+1]+push
      const count=Math.max(1,Math.min(96,Math.ceil(Math.max(Math.abs(l),Math.abs(h))*dt*4/this.travel)))
      let knock=0
      for(let j=0;j<count;j++){
        lo+=l*dt/count
        hi+=h*dt/count
        if(lo<=-half){
          // The shoulder is damped. Use the returned speed there,
          // and the momentum exchanged by the two equal discs below.
          knock=Math.max(knock,-l*.38)
          lo=-half
          if(l<0)l=l<-.064?-.38*l:0
        }
        if(hi>=half){
          knock=Math.max(knock,h*.38)
          hi=half
          if(h>0)h=h>.064?-.38*h:0
        }
        if(hi<lo){
          lo=hi=Math.min(half,Math.max(-half,(lo+hi)/2))
          knock=Math.max(knock,(l-h)*.763)
          if(l>h){
            const mean=(l+h)*.5,bounce=(l-h)*.263
            l=mean-bounce
            h=mean+bounce
          }
        }
      }
      if((hi===-half&&h<=0||lo===half&&l>=0)&&knock<.13*.763)l=h=0
      this.positions[k]=lo;this.positions[k+1]=hi
      this.speed[k]=l;this.speed[k+1]=h
      if(knock>loudest){loudest=knock;where=[px,py,pz]}
    }
    this.ready=true
    return {speed:loudest,where}
  }
}

/** Rebuild only from recorded transforms. The solver and the player
 * use the same pin acceleration, including changes in angular velocity.
 * Cache the two lip positions per pin so reverse seeks are stateless. */
export function jingleTrack(p:Part,take:Take){
  const data=take.samples,n=take.keys.length*7,i=take.keys.indexOf(p.id+':0')*7
  const pairs=new Jingles(p),cols=pairs.positions.length,dt=1/take.fps
  const frames=data.length/n
  const table=new Float32Array(frames*cols)
  for(let k=0;k<frames;k++){
    const j=n*k+i
    pairs.advance({x:data[j],y:data[j+1],z:data[j+2]},
      {x:data[j+3],y:data[j+4],z:data[j+5],w:data[j+6]},dt)
    table.set(pairs.positions,k*cols)
  }
  return (time:number,out:Float32Array)=>{
    const f=Math.min(frames-1,Math.max(0,time*take.fps)),a=Math.floor(f),b=Math.min(a+1,frames-1)
    for(let j=0;j<cols;j++)out[j]=table[a*cols+j]*(1-f+a)+table[b*cols+j]*(f-a)
  }
}
