import * as T from 'three/webgpu'
import type { BodySpec,Part,Q4 } from '../model.ts'
import { across,face,rotateX,sides,turn,yaw } from '../props/rig.ts'
import { cards, flapHeight, radians, showY } from '../props/curtain-layout.ts'
import { powerAt } from '../props/power-recording.ts'
import { Build } from './craft.ts'
import { connectors } from './power.ts'
import { drape,frame } from './drapery.ts'
import { turntable } from './turntable.ts'
import { bolts,crossing,tip } from './crossings.ts'
import { hoist,lift,sheaves,trolley } from './cableway.ts'
import { drive,layer,own,panel,ring,stock } from './detail.ts'
import type { Surface } from './materials.ts'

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

// Original five-column type. The split falls between rows four and five.
// Each glyph has two separate physical halves, including during a flip.
const alphabet:Record<string,number[]>={
  A:[14,17,17,17,31,17,17,17],B:[30,17,17,30,17,17,17,30],C:[14,17,16,16,16,16,17,14],
  D:[30,17,17,17,17,17,17,30],E:[31,16,16,30,16,16,16,31],F:[31,16,16,30,16,16,16,16],
  G:[14,17,16,16,23,17,17,14],H:[17,17,17,31,17,17,17,17],I:[31,4,4,4,4,4,4,31],
  J:[7,2,2,2,2,2,18,12],K:[17,18,20,24,24,20,18,17],L:[16,16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17,17],N:[17,25,25,21,21,19,19,17],O:[14,17,17,17,17,17,17,14],
  P:[30,17,17,17,30,16,16,16],Q:[14,17,17,17,17,21,18,13],R:[30,17,17,30,20,18,17,17],
  S:[15,16,16,14,1,1,1,30],T:[31,4,4,4,4,4,4,4],U:[17,17,17,17,17,17,17,14],
  V:[17,17,17,17,17,10,10,4],W:[17,17,17,17,21,21,27,17],X:[17,17,10,4,4,10,17,17],
  Y:[17,17,17,10,4,4,4,4],Z:[31,1,2,4,4,8,16,31],
  0:[14,17,19,21,21,25,17,14],1:[4,12,4,4,4,4,4,14],2:[14,17,1,2,4,8,16,31],
  3:[30,1,1,14,1,1,1,30],4:[2,6,10,18,31,2,2,2],5:[31,16,16,30,1,1,1,30],
  6:[6,8,16,30,17,17,17,14],7:[31,1,2,2,4,4,8,8],8:[14,17,17,14,17,17,17,14],
  9:[14,17,17,17,15,1,2,12],'!':[4,4,4,4,4,0,4,4],'?':[14,17,1,2,4,4,0,4],
  '.':[0,0,0,0,0,0,0,4],'-':[0,0,0,14,14,0,0,0],'*':[0,4,21,14,14,21,4,0],
}
function type(b:Build,char:string,size:number,m:Surface,half=0,inverted=false){
  const marks=alphabet[char]
  if(!marks)return
  for(let i=0;i<8;i++){
    const side=i<4?1:-1
    if(half && side!==half)continue
    for(let j=0;j<5;j++){
      if(!(marks[i]&(16>>j)))continue
      const x=j
      while(j<4 && (marks[i]&(8>>j)))j++
      const y=(3.5-i)*size+(half?side*.00113:0)
      b.box([size*(j-x+.93),size*.947,.00071],[size*((x+j)*.5-2),inverted?-y:y,0],m,0)
    }
  }
}

function display(b:Build,p:Part,body:BodySpec){
  const text=p.message!,ready='*READY*'
  const {length:d}=p,h=showY(p),r=flapHeight(p)
  const size=Math.min(.0164*d,r*.179),start=Math.floor((cards-text.length)/2)
  const x=(i:number)=>d*.127*(i-3)
  if(body.motion==='fixed'){
    connectors(b,p)
    for(const s of sides){
      b.box([.023,h-r*.88,.025],[s*d*.439,(h-r*.88)*.5,-.021],p.material,.002)
      b.box([.029,.017,.031],[s*d*.439,.019,-.021],'brass',.002)
      b.box([d*.976,r*.053,.042],[0,h+s*r*1.038,-.014],'brass',.0008)
      b.box([d*.033,2*r,.042],[s*d*.473,h,-.014],p.material,.002)
      for(const a of sides)b.screw([s*d*.473,h+a*r*.898,.007],d*.0067,face)
    }
    b.box([d,r*2.166,.021],[0,h,-.026],p.material,.004)
    b.box([d*.918,r*2,.011],[0,h,-.01],'soot',.002)
    for(let i=0;i<cards;i++){
      for(const s of sides){
        b.box([d*.121,r*.972,.004],[x(i),h+s*r*.5,-.0067],'midnight',.0012)
        b.at([x(i),h,-.00407],undefined,()=>type(b,s>0?text[i-start]:ready[i],size,s>0?'warmWhite':'sunflower',s))
        b.at([x(i)+s*d*.056,h,-.0002],across,()=>b.cylinder(.00228,d*.01,[0,0,0],'brass',10))
      }
    }
  }else{
    const i=Number(body.key.split(':').at(-1))
    b.box([d*.121,r*.981,.0021],[0,r*.5,0],'midnight',.00069)
    b.at([0,0,.00174],undefined,()=>type(b,ready[i],size,'sunflower',1))
    b.at([0,0,-.00174],undefined,()=>type(b,text[i-start],size,'warmWhite',-1,true))
    b.at([0,0,0],across,()=>b.cylinder(.00119,d*.122,[0,0,0],'rubber',10))
  }
}

function slate(b:Build,p:Part,fixed:boolean){
  const d=p.length,h=p.height
  const stripes=(x:number,y:number,z:number,dir:number)=>{
    for(let i=0;i<6;i++)panel(b,'warmWhite',(u,v)=>[
      x+d*((i+.5)*.136-.38+u*.068+dir*(v-.5)*.053),y+h*(v-.5)*.129,z
    ],1,1)
  }
  if(fixed){
    b.box([d,h*.926,.016],[0,h*.463,0],p.material,.0021)
    b.box([d*.952,h*.709,.001],[0,h*.447,.008],'midnight',.0004)
    b.box([d,.009,.054],[0,.0045,0],'ebony',.002)
    b.box([d*.9,h*.144,.017],[d*.039,h*.853,0],'soot')
    stripes(d*.018,h*.854,.0086,-1)
    for(let i=0;i<4;i++)b.box([d*.866,.0011,.00038],[0,h*(.195+i*.131),.0085],'warmWhite',0)
    for(const s of sides)b.box([.001,h*.265,.00038],[s*d*.151,h*.325,.0085],'warmWhite',0)
    for(const [i,c] of [...'TAKE 01'].entries())
      b.at([(i-3)*d*.088,h*.687,.00857],undefined,()=>type(b,c,Math.min(d*.0116,h*.0165),'warmWhite'))
    b.box([d*.089,h*.189,.025],[-d*.454,h*.89,0],'green',.002)
    b.at([-.46*d,h,0],face,()=>b.cylinder(.0056,.03,[0,0,0],'brass'))
    b.screw([-.46*d,h,.015],.0042,face,'steel')
    b.screw([-.46*d,h*.866,.013],.0035,face)
  }else{
    b.box([d,h*.147,.021],[d*.46,0,0],'soot',.0016)
    stripes(d*.43,0,.01068,1)
    b.box([d*.136,.001,.02],[d*.878,h*.071,0],p.material)
  }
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
  if(p.kind==='trolley' && !fixed)sheaves(g,p,body)
  if(p.kind==='lift' && fixed)hoist(g,p)
  if(p.kind==='curtains' && !fixed)drape(g,p,body)
  if(p.kind==='spotlight')shine(g,p)
}
