import * as T from 'three/webgpu'
import type { BodySpec,Part,Q4 } from '../model.ts'
import { face,rotateX,sides,turn,yaw } from '../props/rig.ts'
import { radians } from '../props/curtain-layout.ts'
import { powerAt } from '../props/power-recording.ts'
import { Build } from './craft.ts'
import { connectors } from './power.ts'
import { drape,frame } from './drapery.ts'
import { display } from './sign.ts'
import { turntable } from './turntable.ts'
import { bolts,crossing,tip } from './crossings.ts'
import { hoist,lift,sheaves,trolley } from './cableway.ts'
import { drive,layer,own,ring,stock } from './detail.ts'
import { grips,slate } from './slate.ts'

const pi=Math.PI,tau=2*pi
const back:Q4=rotateX(-pi*.5)

function globe(b:Build,p:Part,body:BodySpec){
  const h=p.height,d=p.length,r=d*.5
  if(body.motion==='fixed'){
    stock(b,p,body,{shoe:'ebony',stem:'steel'})
    ring(b,[0,.017,0],d*.411,.0018,p.material,face)
    b.box([.026,.041,.025],[0,.026,-d*.61],'green',.003)
    b.box([.016,.009,.29*d],[0,.012,-d*.522],p.material)
    b.cylinder(.011,.013,[0,h+.534*d,0],'brass')
    return
  }
  b.ball(r*.975,[0,0,0],'midnight',48)
  // Tangent-plane glass tiles catch the room at different angles. A half
  // tile offset between bands breaks up the reflected verticals.
  const n=19
  for(let row=0;row<n;row++){
    const a=pi*((row+.5)/n-.5)
    const columns=Math.max(4,Math.round(n*2*Math.cos(a)))
    const width=2*r*Math.cos(a)*Math.sin(pi/columns)
    for(let i=0;i<columns;i++){
      const angle=(i+(row%2)*.5)*tau/columns
      b.at([0,0,0],yaw(angle),()=>b.at([0,0,0],rotateX(-a),()=>{
        b.box([width*.908,r*pi/n*.912,r*.017],[0,0,r*.99],p.material==='brass'?'mirrorGold':'mirror',0)
      }))
    }
  }
  for(const s of sides)b.cylinder(r*.141,r*.058,[0,r*s*.993,0],p.material)
}

function lamp(b:Build,p:Part){
  const {height:h,length:d}=p
  connectors(b,{...p,length:Math.max(d,.094),width:.094})
  const m=p.material
  const beam=turn(-pi*.5-p.tune!.tilt*radians)
  b.cylinder(d*.081,h-d*.597,[0,(h-d*.597)*.5,0],'green')
  b.cylinder(d*.058,h-d*.498,[0,(h-d*.498)*.5,0],m)
  for(const y of [.02,.46*h,h-d*.56])b.cylinder(d*.096,d*.077,[0,y,0],'brass')
  b.box([.136*d,.094*d,1.16*d],[0,h-.619*d,0],m,.012*d)
  for(const s of sides){
    b.box([d*.086,d*.665,d*.073],[0,h-d*.306,s*.56*d],m,.009*d)
    b.at([0,h,d*.541*s],face,()=>b.cylinder(.134*d,.19*d,[0,0,0],'green'))
    b.screw([0,h,d*.635*s],d*.073,s<0?back:face)
  }
  b.at([0,h,0],beam,()=>{
    b.turn([[0,-.685],[.269,-.685],[.378,-.63],[.486,-.485],[.5,-.419],[.5,.586],
      [.461,.684],[.405,.684],[.405,.556],[0,.556]].map(([r,y])=>[r*d,y*d]),'midnight',56)
    for(const y of [-.39,.522])ring(b,[0,d*y,0],d*.494,d*.028,m,face)
    for(let i=0;i<18;i++)b.at([0,0,0],yaw(i*tau/18),()=>{
      b.box([d*.038,d*.614,d*.029],[0,0,d*.501],'green',d*.004)
    })
    b.cylinder(d*.398,d*.031,[0,d*.578,0],'satin',56)
    for(let i=1;i<=8;i++)ring(b,[0,d*.6,0],d*.048*i,d*.0098,'mirror',face)
    ring(b,[0,d*.666,0],d*.421,d*.023,m,face)
  })
}

function shine(g:T.Group,p:Part){
  const d=p.length,k=p.tune!
  const a=k.tilt*radians,x=Math.cos(a),y=-Math.sin(a)
  const lens=layer(g,b=>{
    b.at([0,p.height,0],turn(-pi*.5-a),()=>{
      b.cylinder(d*.398,d*.014,[0,d*.619,0],'core',48)
      b.cylinder(d*.436,d*.07,[0,d*.662,0],'glow',48)
    })
  },true)
  const light=new T.SpotLight(0xffdf9d,0,Math.max(1.6,p.height*3.4),k.focus*radians*.5,.356,2)
  light.position.set(d*x*.68,p.height+d*y*.68,0)
  light.target.position.set(x,p.height+y,0)
  g.add(light,light.target)
  own(g,()=>light.dispose())
  drive(g,p,(part,_,take,t)=>{
    const strength=powerAt(take,part.id,t)
    lens.visible=strength>.005
    light.intensity=strength*9.2*Math.max(.081,part.height**2)
  })
}

export function drawCurtain(b:Build,p:Part,body:BodySpec){
  const fixed=body.motion==='fixed'
  switch(p.kind){
    case 'trolley':return trolley(b,p,body)
    case 'lift':return lift(b,p,body)
    case 'drawbridge':case 'trapdoor':return crossing(b,p,body)
    case 'stage':return turntable(b,p,fixed)
    case 'disco':return globe(b,p,body)
    case 'curtains':return frame(b,p,body)
    case 'sign':return display(b,p,body)
    case 'clapper':return slate(b,p,fixed)
    case 'spotlight':return lamp(b,p)
  }
}

export function playCurtain(g:T.Group,p:Part,body:BodySpec){
  const fixed=body.motion==='fixed'
  if(p.kind==='trapdoor'&&fixed)bolts(g,p)
  if((p.kind==='trapdoor'||p.kind==='drawbridge'||p.kind==='stage')&&!fixed)tip(g,p)
  if(p.kind==='clapper'&&!fixed)grips(g,p)
  if(p.kind==='trolley' && !fixed)sheaves(g,p,body)
  if(p.kind==='lift' && fixed)hoist(g,p)
  if(p.kind==='curtains' && !fixed)drape(g,p,body)
  if(p.kind==='spotlight')shine(g,p)
}
