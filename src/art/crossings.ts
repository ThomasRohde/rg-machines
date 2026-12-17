import * as T from 'three/webgpu'
import type { BodySpec,Part,Q4,Take } from '../model.ts'
import { catchArm,catchTravel,deckAngle,deckTip,studRadius } from '../props/curtain-layout.ts'
import { across,face,rotateX,sides } from '../props/rig.ts'
import type { Build } from './craft.ts'
import { drive,layer,movingLayer } from './detail.ts'
import { inlaid,type Plate } from './joinery.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI
const out=(s:number):Q4=>s>0?face:rotateX(-pi*.5)
const red=(p:Part)=>p.material==='red'
const nose=.0075
const half=.006

function rose(q:Plate,r:number,field:Surface,star:Surface){
  q.disk(0,0,r,'brassRim',a=>{
    a.disk(0,0,r*.949,field,b=>{
      b.disk(0,0,r*.839,'spunGold',c=>{
        c.disk(0,0,r*.806,field,d=>{
          const vertices=Array.from({length:10},(_,i):[number,number]=>{
            const theta=i*pi/5,radius=r*(i%2?.33:.694)
            return [-radius*Math.sin(theta),radius*Math.cos(theta)]
          })
          if(star==='brassRim')d.insert(vertices,star,e=>e.insert(vertices.map(([x,y])=>[.897*x,.897*y]),'sunflower'))
          else d.insert(vertices,star)
        },72)
      },72)
      for(let i=0;i<20;i++){
        const angle=i*pi*.1
        b.disk(r*.893*Math.sin(angle),r*.893*Math.cos(angle),r*.024,'brassRim',undefined,12)
      }
    },80)
  },80)
}

function strap(q:Plate,x:number,z:number,length:number,width:number){
  const u=x+length,v=width*.5
  q.insert([[x,z-v],[u-v,z-v],[u,z],[u-v,z+v],[x,z+v]],'brass',a=>{
    for(const k of [.217,.679])a.screw(x+k*length,z,Math.min(v*.553,length*.151),'bronze')
  })
}

// The back of the D section is a round barrel, the front continues
// the flat running surface. Ferrules and steel share one profile.
function knuckle(b:Build,p:Part){
  const w=p.width
  const strap=Math.min(.012,w*.128),axis=w*.226
  const edges=[-w*.5,-axis-strap*.5,-axis+strap*.5,axis-strap*.5,axis+strap*.5,w*.5]
  const profile=new T.Shape()
  profile.moveTo(nose,-half)
  profile.lineTo(nose,half)
  for(let i=0;i<=32;i++)profile.lineTo(-half*Math.sin(pi*i/32),half*Math.cos(pi*i/32))
  profile.closePath()
  for(let i=0;i<5;i++){
    const start=edges[i],depth=edges[i+1]-start
    const g=new T.ExtrudeGeometry(profile,{depth,bevelEnabled:false})
    b.add(g.translate(0,0,start),i%2?'brass':'steel')
  }
  for(const s of sides)b.at([0,0,s*w*.5],out(s),()=>{
    b.cylinder(.0056,.001,[0,.0005,0],'bronze',48)
    b.cylinder(.003,.0022,[0,.0011,0],'steel',40)
  })
}

function board(b:Build,p:Part){
  const {length:d,width:w}=p
  const hatch=p.kind==='trapdoor'
  knuckle(b,p)
  const start=nose+.00008,first=Math.min((d-start)*.216,.043)
  const bands=hatch?1:9
  const end=(i:number)=>i===0?start:i===bands?d:start+first+(d-start-first)*(i-1)/8
  for(let i=0;i<bands;i++){
    const left=end(i),right=end(i+1)-(i<bands-1?.00018:0)
    const length=right-left,r=Math.min(.00056,length*.026),x=length*.5
    const details=(q:Plate,top:boolean)=>{
      if(hatch){
        const field=red(p)?'midnight':'green'
        rose(q,Math.min(length*.237,w*.302),top?field:'midnight',red(p)?'parchment':'brassRim')
        for(const s of sides){
          const z=s*(w*.5-.0062)
          q.line(0,z,length*.9-.0068,.00094,'spunGold')
          for(const j of sides)q.screw(length*.45*j,z,.00222,'bronze')
          if(top)strap(q,-x+.00092,s*w*.226,Math.min(length*.208,.042),Math.min(w*.128,.012))
        }
      }else if(!i&&top){
        for(const s of sides)strap(q,-x+.00082,s*w*.226,length-.0022,Math.min(w*.128,.012))
      }else{
        for(const s of sides)q.screw(0,(w*.5-.013)*s,.00234,'bronze')
      }
    }
    const tip=i===bands-1?{
      right:(q:Plate)=>q.disk(0,.0015,.0035,'brass',a=>a.disk(0,.0015,.00214,'soot')),
    }:{}
    inlaid(b,[length,.012,w],[left+x,0,0],hatch?red(p)?'scarlet':'porcelain':p.material,r,
      {top:q=>details(q,true),bottom:q=>details(q,false),...tip},2,undefined,.133*i)
  }
  if(!hatch){
    for(const s of sides){
      const size=d-.015
      inlaid(b,[size,.0145,.007],[(d+.015)*.5,.01325,s*(w*.5-.004)],'brass',.00088,{
        top:q=>{for(const t of [-1,0,1])q.screw(t*(size*.5-.006),0,.00194,'bronze')},
        [s>0?'front':'back']:(q:Plate)=>{
          q.line(0,-.0001,size-.022,.0034,'bronze')
          for(const t of sides)q.screw(t*(size*.5-.0056),0,.00235,'bronze')
        },
      })
    }
  }
}

function journal(b:Build,p:Part,s:number){
  // The barrel rotates between the two inner cheeks. The outer
  // collars are let into the end blocks and carry slotted end caps.
  b.at([-p.length*.5,p.height,s*p.width*.5],out(s),()=>{
    b.turn([[.0032,.00116],[.0085,.00116],[.009,.00174],[.009,.0023],[.0032,.0023],[.0032,.00116]],'brass',56)
    b.turn([[0,.01978],[.01149,.01978],[.01149,.0213],[.0107,.0221],[.0092,.0221],
      [.0086,.02162],[0,.02162]],'brass',64)
    b.cylinder(.0086,.00062,[0,.02187,0],'bronze',48)
    b.screw([0,.02219,0],.00637,undefined,'steel')
  })
}

function station(b:Build,p:Part,body:BodySpec){
  const {length:d,height:h,width:w}=p
  for(const {tag,pos,size} of body.shapes){
    const [x,y,z]=pos,[l,a,t]=size
    const s=Math.sign(z)
    switch(tag){
      case 'plinth':
        inlaid(b,size,pos,'ebony',.0029,{top:q=>{
          for(const i of sides)for(const j of sides)q.screw(i*.036,j*(w*.5+.022),.0035,'brass')
        }})
        break
      case 'pier':{
        const low=y-a*.5,high=y+a*.5
        b.box([l+.0012,.008,t+.0012],[x,low+.004,z],'brass',.00125)
        b.box([l,.002,t],[x,low+.009,z],'bronze',.0004)
        const height=high-low-.016
        inlaid(b,[l,height,t],[x,low+.01+height*.5,z],'walnut',.00118,{
          [s>0?'front':'back']:(q:Plate)=>{
            for(const i of sides)q.line(.00952*i,0,.00114,height-.006,'maple')
          },
        })
        b.box([l+.0012,.006,t+.0012],[x,high-.003,z],'brass',.00116)
        break
      }
      case 'bearing':
        b.box(size,pos,'green',.0013)
        break
      case 'frame':
        inlaid(b,size,pos,'green',.00088,{
          [s>0?'front':'back']:(q:Plate)=>{
            for(const i of sides)q.screw((l*.5-.0058)*i,0,.00267,'bronze')
            q.line(0,0,l-.019,.00102,'spunGold')
          },
        })
        break
      case 'pin':journal(b,p,s);break
      case 'stop':
        b.box([l,a-.002,t],[x,y-.001,z],'brass',.001)
        b.box([l-.002,.002,t-.002],[x,h-.007,z],'rubber',.00058)
        break
      case 'catch':{
        const gauge=(q:Plate,side:number)=>{
          const u=side*(catchArm(p)-d*.5-x)
          q.disk(u,-.0031,.00668,'bronze',r=>r.disk(u,-.0031,.00531,'soot'))
          const end=side*(l*.5-.0053)
          for(const j of sides)q.screw(end,j*.0101,.00243,'bronze')
          if(side===s){
            const r=Math.min(l-.027,.02)
            q.line(-side*(l*.5-.006-r*.5),.008,.00075+r,.00097,'bronze')
            const slide=(p.tune!.trip-1)/639
            q.disk(-side*(l*.5-.006-r*slide),.0057,.00135,'scarlet',undefined,24)
          }
        }
        inlaid(b,size,pos,'brass',.00148,{front:q=>gauge(q,1),back:q=>gauge(q,-1)})
        break
      }
    }
  }
}

export function crossing(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed')station(b,p,body)
  else board(b,p)
}

/** Screw-in swivel fitted only when the tip or rim has been rigged. It
 * belongs to the moving stock and needs no separate recording. */
export function tip(g:T.Group,p:Part){
  let ball:T.Group|undefined
  drive(g,p,()=>{
    if(!g.userData.fitted){
      if(ball)g.remove(ball)
      return
    }
    if(!ball){
      ball=layer(g,b=>{
        const eye=deckTip(p)
        b.at(eye,p.kind==='stage'?undefined:across,()=>{
          b.turn([[0,-.006],[.00245,-.006],[.00245,-.0046],[.00169,-.004],[.00169,-.0031],[0,-.0031]],'brass',40)
          b.ball(studRadius,[0,0,0],'steel',32)
        })
      })
      for(const m of ball.children)m.userData.rigid=true
    }else if(!ball.parent)g.add(ball)
  })
}

/** The plunger stays released through a rebound. Read the actual
 * poses once, including for a silent legacy take or a reverse seek. */
function unlatched(take:Take,p:Part){
  const a=take.samples,key=take.keys.indexOf(p.id+':0')
  if(key<0)return Infinity
  const stride=7*take.keys.length,start=7*key+3
  for(let i=start;i<a.length;i+=stride){
    if(-Math.sin(deckAngle(a[i],a[i+1],a[i+2],a[i+3],p.yaw))*catchArm(p)>=catchTravel)
      return (i-start)/(stride*take.fps)
  }
  return Infinity
}

const roller=.0036
export function bolts(g:T.Group,p:Part){
  const pair=sides.map(s=>movingLayer(g,b=>{
    b.at([0,0,0],out(s),()=>{
      // A brass roller carries the wood. The green witness band
      // emerges on the outside as its pin clears the underside.
      b.turn([[0,0],[.0031,0],[roller,.0005],[roller,.026],[0,.026]],'brassRim',48)
      b.cylinder(.00205,.00035,[0,-.00014,0],'bronze',36)
      b.cylinder(.00372,.0076,[0,.022,0],'green',48)
      b.turn([[0,.0259],[.00521,.0259],[.00563,.02632],[.00563,.0275],
        [.00507,.02804],[.0038,.02804],[.0038,.0278],[0,.0278]],'brass',48)
      b.turn([[.0038,.02791],[.00337,.02845],[.00248,.02874],[0,.02891]],'scarlet',48)
    })
  }))
  let source:Take|undefined,fired=Infinity
  drive(g,p,(part,groups,take,t)=>{
    if(source!==take){
      source=take
      fired=take?unlatched(take,part):Infinity
    }
    const r=groups.get(part.id+':0')?.quaternion
    const a=r?deckAngle(r.x,r.y,r.z,r.w,part.yaw):0
    const arm=catchArm(part)
    const stroke=t>=fired?1:Math.max(0,Math.min(1,-arm*Math.sin(a)/catchTravel))
    // The full barrel is tangent to the underside throughout take-up.
    const theta=Math.asin(stroke*catchTravel/arm)
    const y=part.height-arm*Math.tan(theta)-(half+roller)/Math.cos(theta)
    for(const [i,s] of sides.entries())pair[i].position.set(arm-part.length*.5,y,s*(part.width*.5-.0053+.0078*stroke))
  })
}
