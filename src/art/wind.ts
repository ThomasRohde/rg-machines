import * as T from 'three/webgpu'
import type { BodySpec, Part, V3 } from '../model.ts'
import { face, sides, yaw } from '../props/rig.ts'
import { gliderWing, liftEye } from '../props/wind-layout.ts'
import { vane,turbine,sock } from './air.ts'
import { landYacht,louvres,playWhistle,whistle } from './draught.ts'
import { Build } from './craft.ts'
import { panel, ring, solid, tube } from './detail.ts'

const pi=Math.PI,tau=pi*2,zero:V3=[0,0,0]
const colour=(p:Part)=>p.material==='red'?'scarlet':p.material
const stripe=(p:Part)=>p.material==='red'?'bunting':'denim'

function jump(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h,width:w}=p
  const n=12,vent=Math.asin(Math.sqrt(p.tune!.vent*.01))*2/pi
  for(const s of body.shapes) {
    if(s.tag==='parcel')solid(b,s,'walnut')
    if(s.tag==='ear'||s.tag==='handle')solid(b,s,'brass')
  }
  for(const angle of [0,pi/2])b.at(zero,yaw(angle),()=>{
    b.box([w*1.013,w*1.012,w*.178],[0,w*.5,0],'brass')
  })
  const hook=liftEye(p)
  for(let j=0;j<n;j++){
    const edge=(u:number,v:number):V3=>{
      const a=tau*(u+j)/n
      const t=pi*.5*(v*(1-vent)+vent)
      const bulge=.018*Math.sin(pi*u)*Math.sin(pi*v)
      const r=d*(.49+bulge)*Math.sin(t)
      return [r*Math.cos(a),h+d*(.035+.186*Math.cos(t)+bulge-.026*Math.sin(pi*u)*v**3),r*Math.sin(a)]
    }
    panel(b,j%2?'sailcloth':stripe(p),edge,7,9)
    const seam=Array.from({length:10},(_,i)=>edge(0,i/9))
    tube(b,seam,d*.00276,'linen',14)
    const foot=seam.at(-1)!
    tube(b,[foot,[foot[0]*.63,h*.61+w*.4,foot[2]*.63],[w*.48*Math.sign(foot[0]),w*.94,w*.48*Math.sign(foot[2])]],d*.00292,'cord',8)
    if(j%2===0)tube(b,[seam[0],[seam[0][0]*.41,hook-d*.089,seam[0][2]*.41],[0,hook-d*.117,0]],d*.0049,'brass',7)
  }
  ring(b,[0,h+d*(.035+.186*Math.cos(vent*pi*.5)),0],d*.49*Math.sin(vent*pi*.5),d*.0054,'linen',face)
  b.cylinder(d*.081,d*.037,[0,hook-d*.109,0],'bronze')
}

export function drawWind(b:Build,p:Part,body:BodySpec){
  const d=p.length,m=colour(p)
  switch(p.kind){
    case 'fan':return turbine(b,p,body)
    case 'sailcart':return landYacht(b,p,body)
    case 'parachute':return jump(b,p,body)
    case 'vane':return vane(b,p,body)
    case 'windsock':return sock(b,p,body)
    case 'whistle':return whistle(b,p)
    case 'balloon':
      b.turn(Array.from({length:26},(_,i):[number,number]=>{
        const a=i/25*pi
        return [d*.489*Math.sin(a)*(1-.18*Math.cos(a)),d*(.507*Math.sin(a-pi*.5)-.007)]
      }),p.material==='red'?'tomato':'porcelain',48)
      b.turn([[0,-d*.57],[d*.054,-d*.568],[d*.018,-d*.526],[d*.029,-d*.488],[0,-d*.48]],m)
      ring(b,[0,-d*.519,0],d*.022,d*.015,m,face)
      for(const s of sides)tube(b,[[0,-.52*d,0],[s*.109*d,-.487*d,d*.009],[s*.125*d,-.524*d,0],
        [s*.079*d,-.546*d,-.007*d],[0,-.524*d,0]],d*.008,'brassRim',16)
      break
    case 'pingpong':{
      const ink=p.material==='red'?'sailcloth':'ink'
      b.ball(d*.5,zero,p.material==='red'?'persimmon':'warmWhite')
      ring(b,zero,d*.499,d*.00245,'linen',face)
      ring(b,[0,0,d*.493],d*.076,d*.007,ink)
      for(const i of [-1,0,1])b.ball(d*.013,[d*.039*i,0,d*.497],ink,12)
      break
    }
    case 'glider':
      for(const s of sides){
        const [tip,end,rear]=gliderWing(p,s)
        const paper=(u:number,v:number)=>tip.map((x,i)=>x*u+(1-u)*(rear[i]+(end[i]-rear[i])*v)) as V3
        const base=p.material==='red'?'bunting':'sailcloth'
        for(const [a,c,color] of [[0,.688,base],[.688,.751,'denim'],[.751,.824,'sailcloth'],[.824,.89,'bunting'],[.89,1,base]] as const)
          panel(b,color,(u,v)=>paper(u,a+v*(c-a)),2,1)
        panel(b,base,(u,v)=>[-.386*d+(.852-v*.139)*d*u,-d*v*.134,s*.0009],2,1)
        tube(b,[rear,tip],d*.004,'linen')
      }
      break
    case 'shutter':return louvres(b,p,body)
  }
}

export function playWind(g:T.Group,p:Part,_body:BodySpec){
  if(p.kind==='whistle')playWhistle(g,p)
}
