import * as T from 'three/webgpu'
import type { BodySpec, Part, V3 } from '../model.ts'
import { across, face, rotateX, sides, yaw } from '../props/rig.ts'
import { gliderWing, liftEye, sailDims, tyreOffset } from '../props/wind-layout.ts'
import { vane,turbine,sock } from './air.ts'
import { Build } from './craft.ts'
import { drive, layer, panel, ring, solid, stock, tube } from './detail.ts'

const pi=Math.PI,tau=pi*2,zero:V3=[0,0,0],side=yaw(pi*.5)
const colour=(p:Part)=>p.material==='red'?'scarlet':p.material
const stripe=(p:Part)=>p.material==='red'?'bunting':'denim'

function landYacht(b:Build,p:Part,body:BodySpec){
  const {height:h,length:d}=p
  if(body.frame){
    stock(b,p,body,{deck:'walnut',mast:'brass',sail:false})
    b.cylinder(d*.071,d*.111,[0,d*.271,0],'bronze')
    b.ball(d*.043,[0,h,0],'brass')
    const {top,bottom,span}=sailDims(p)
    for(const s of sides){
      b.box([d*.079,d*.052,p.width*.84],[s*d*.338,d*.126,0],'brass')
      b.screw([s*d*.398,d*.236,0],d*.032)
    }
    if(!span)return
    for(const y of [top,bottom])
      b.at([d*.029,y,0],face,()=>b.cylinder(d*.015,span*1.08,zero,'maple'))
    const cut=(v:number,u:number):V3=>[d*(.031+.072*Math.sin(pi*v)*(1-.4*(2*u-1)**2)),
      bottom+v*(top-bottom),(u-.5)*span]
    const rows=[0,.091,.164,.747,.837,.912,1]
    for(let i=0;i<rows.length-1;i++)
      panel(b,[0,3,5].includes(i)?stripe(p):'sailcloth',(u,v)=>cut(rows[i]+(rows[i+1]-rows[i])*v,u))
    for(const edge of [0,1])tube(b,Array.from({length:8},(_,i)=>cut(i/7,edge)),d*.005,'cord')
    for(let j=0;j<3;j++){
      const v=.338+j*.087
      panel(b,stripe(p),(u,y)=>cut(v+y*.043,.5+(u-.5)*(.34-.088*j)).map((x,i)=>i?x:x+.00024) as V3,8,2)
    }
    return
  }
  stock(b,p,body,{tyre:'rubber',axle:'steel'})
  const radius=d*.12
  for(const s of sides){
    const z=tyreOffset(p)*s
    for(const a of [-.19,0,.19])ring(b,[0,0,z+radius*a],radius*Math.sqrt(1-a*a),radius*.028,'soot')
    b.at([0,0,z+radius*.778*s],face,()=>b.cylinder(radius*.68,radius*.291,zero,colour(p)))
    ring(b,[0,0,z+radius*.924*s],radius*.57,radius*.046,'brass')
    b.screw([0,0,z+radius*.998*s],radius*.255,rotateX(s*pi*.5),'brassRim')
  }
}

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
  const {length:d,height:h,width:w}=p,m=colour(p)
  const fixed=body.motion==='fixed'
  switch(p.kind){
    case 'fan':return turbine(b,p,body)
    case 'sailcart':return landYacht(b,p,body)
    case 'parachute':return jump(b,p,body)
    case 'vane':return vane(b,p,body)
    case 'windsock':return sock(b,p,body)
    case 'whistle':
      stock(b,p,body,{foot:'walnut',stem:'brass',pipe:false,reed:'ebony'})
      b.at([0,h,0],across,()=>b.turn([[w*.28,-d*.347],[w*.44,-d*.347],[w*.47,-d*.311],[w*.43,.308*d],
        [w*.573,d*.466],[w*.59,d*.5],[w*.51,d*.5],[w*.344,.308*d],[w*.28,-d*.347]],m))
      for(const x of [-.308,-.164,.286,.477])ring(b,[d*x,h,0],w*(x>.4?.546:.441),w*.047,'brass',side)
      for(const x of [-.052,.049,.15]){
        b.at([x*d,h+w*.367,w*.222],rotateX(.535),()=>b.cylinder(w*.129,w*.018,zero,'soot'))
      }
      b.box([w*.012,w*.14,w*.57],[-d*.5,h,0],'soot')
      break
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
    case 'shutter':
      if(fixed){
        stock(b,p,body,{shoe:'walnut',jamb:'walnut',lintel:'walnut'})
        for(const a of sides){
          for(const s of sides)b.screw([s*d*.214,h*.062,a*d*.519],d*.026)
          b.box([d*.177,h*.042,d*.068],[0,h*.905,a*d*.528],'brass')
        }
        for(const s of [-.375,-.125,.125,.375])b.screw([0,h,d*s],d*.03)
      }else{
        const [thick,l,span]=body.shapes[0].size
        b.box([thick,l,span],zero,m,thick*.37)
        for(const a of sides){
          b.box([thick*1.11,l*.058,span*1.01],[0,l*.435*a,0],'brass',thick*.24)
          b.cylinder(thick*.49,h*.064,[0,l*.5*a,0],'bronze')
        }
        b.box([thick*1.013,l*.751,span*.061],[0,0,span*.341],p.material==='red'?'parchment':'scarlet')
      }
  }
}

export function playWind(g:T.Group,p:Part,_body:BodySpec){
  if(p.kind!=='whistle')return
  const d=p.length
  const reed=layer(g,b=>b.box([d*.208,d*.01,p.width*.42],[d*.104,0,0],'brass',d*.003))
  reed.position.set(-d*.48,p.height+p.width*.291,0)
  drive(g,p,(_,__,take,t)=>{
    const start=take?.hits.find(e=>e.a===p.id&&e.type==='signal')?.t
    const age=start===undefined?-1:t-start
    reed.rotation.z=age<0?0:Math.exp(-age*3)*.131*Math.sin(age*148)
  })
}
