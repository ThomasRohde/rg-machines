import type { BodySpec,Part,V3 } from '../model.ts'
import { scale } from './music.ts'
import { across,ball,box,disc,rig,sides } from './rig.ts'

// One row is a drilled hole in turns and comb index. The indexed angles
// are releases, so the four pins at station 26 let go together.
export const pins=[
  [1,2],[3,4],[4,2],[6,1],[9,0],[11,2],[12,3],[14,5],
  [17,4],[19,6],[20,5],[22,4],[24,1],[26,0],[26,2],[26,4],[26,6],
].map(([tick,key])=>({turn:tick/30,key}))
const tau=Math.PI*2
export const release=.14
export const needle=(turn:number)=>release-turn*tau
export const button=(p:Part):V3=>[-p.length*.411,p.height*.782,p.width*.291]
export function barrel(p:Part){
  const d=p.length,w=p.width,h=p.height
  const r=Math.min(w*.202,h*.354),cap=Math.min(d*.072,w*.158)
  const hub:V3=[-d*.059,h*.645,-w*.164]
  const lane=(i:number)=>(i-3)*d*.083
  const pin=r*1.1,stud=Math.min(d*.009,r*.033),tip=r*.035
  const clearance=stud+tip,nose=pin*Math.cos(release)+clearance
  const clamp=w*.3,span=clamp-hub[2]-nose,width=d*.048,drop=pin*Math.sin(release)
  const depth=Math.min(h*.111,cap*1.12),bow=Math.min(d*.035,r*.26)
  return {r,hub,lane,cap,depth,bow,stud,pin,tip,nose,clamp,span,width,drop,clearance}
}
export type Barrel=ReturnType<typeof barrel>
type Rotation={x:number,y:number,z:number,w:number}
export function barrelPhase(p:Part,q:Rotation){
  const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
  return 2*Math.atan2(q.x*c-q.z*s,q.w*c+q.y*s)
}

/** A rounded pin rides over a rolled lip. Solve circle contact on the
 * incoming side. At release the centres are exactly one combined radius
 * apart horizontally. The pin can then descend past the ringing tooth.
 * The short sliding length is taken up under the rear pressure bar. */
export function pluck(b:Barrel,key:number,angle:number,age:number){
  const {pin,clearance,nose,drop}=b
  let y=age>=0&&age<.55?drop*Math.exp(-age*18)*Math.cos(age*(107+key*7)):0
  for(const p of pins)if(p.key===key){
    const phi=angle+needle(p.turn)
    const a=phi-tau*Math.round(phi/tau)
    // A recorded note dates the end of the solver tick. Hold the
    // stroke between a sub-frame crossing and that tick, even on a seek.
    if(age<0&&a>release&&a<release+.12)y=Math.max(y,drop)
    if(a< -release||a>release)continue
    const gap=nose-pin*Math.cos(a)
    const depth=pin*Math.sin(a)+Math.sqrt(Math.max(0,clearance**2-gap**2))
    y=Math.max(y,depth)
  }
  return y
}

export function tooth(b:Barrel,i:number,deflection:number){
  const {hub,lane,span,nose,tip}=b
  const angle=-Math.atan2(deflection,span)
  const y=hub[1]-deflection,z=hub[2]+nose
  const pos:V3=[hub[0]+lane(i),y,z]
  const middle=(span-tip)*.5
  const centre:V3=[pos[0],y-middle*Math.sin(angle),z+middle*Math.cos(angle)]
  return {angle,pos,centre}
}

export function musicBox(p:Part):BodySpec[]{
  const {length:d,height:h,width:w}=p
  const {base,hinge,slide}=rig(p)
  const b=barrel(p)
  const {r,hub,cap,depth,bow,clamp,width,span,tip,pin,stud,lane}=b
  const [x,,z]=button(p)
  const crown=h*.0555
  const fixed=base(box('case',[d,h*.231,w],[0,h*.1155,0]),
    ...sides.map(a=>box('bearing',[d*.056,hub[1]+r*.38-h*.231,r*.805],
      [hub[0]+a*d*.339,(hub[1]+r*.38+h*.231)/2,hub[2]])),
    disc('guide',cap*.94,h*.286,[x,h*.374,z]),
    box('comb',[d*.548,h*.483,w*.144],[hub[0],h*.4725,clamp+w*.072]),
    ...scale.map((_,i)=>box('tooth',[width,tip*2,span+tip],tooth(b,i,0).centre)))
  const axle=hinge(hub,[
    disc('cylinder',r*2,d*.58,[0,0,0],across,1),
    ...sides.map(a=>disc('rim',r*2.087,d*.017,[a*d*.296,0,0],across,0)),
    ...pins.map(({key,turn})=>{
      const a=needle(turn)
      return ball('stud',stud*2,[lane(key),-pin*Math.sin(a),pin*Math.cos(a)],0)
    }),
    disc('shaft',r*.286,d*.804,[d*.031,0,0],across,0),
    box('key-stem',[bow,r*.607,r*.185],[d*.436,0,0],undefined,0),
    ...sides.map(a=>disc('bow',r*.713,bow,[d*.436,a*r*.603,0],across,0)),
  ],undefined,0,[1,0,0])
  const trigger=slide(button(p),[0,1,0],[-h*.195,0],[
    disc('key',cap*2,depth,[0,crown-depth/2,0]),
    disc('lever',cap*.473,h*.315+crown-depth,[0,(crown-depth-h*.315)/2,0]),
  ],1)
  return [fixed,axle,{...trigger,massShare:.193}]
}
