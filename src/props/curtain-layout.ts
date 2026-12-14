import type { BodySpec,Part,Shape,V3 } from '../model.ts'
import { box,disc,face,rig,sides,turn } from './rig.ts'
import { post } from './power-layout.ts'

const posts=()=>[0,1].map(i=>disc('terminal',.014,.016,[post(i)[0],.02,.034]))

export const scenic=(p:Part)=>['lift','drawbridge','trapdoor','trolley','stage','curtains','clapper','sign','spotlight','disco'].includes(p.kind)
export const radians=Math.PI/180
export const cards=7
export const fallOf=(p:Part)=>p.tune!.fall*.001
export const travel=(p:Part)=>Math.hypot(p.length,fallOf(p))
export const tiltOf=(p:Part)=>Math.atan2(-fallOf(p),p.length)
export const blockTop=(p:Part)=>p.height+.157
export const fold=(p:Part)=>p.length*.374
export const station=(p:Part)=>p.length*.468
export const showY=(p:Part)=>p.height*.631
export const flapHeight=(p:Part)=>Math.min(p.height*.287,p.length*.118)
export const bridgePin=(p:Part):V3=>[-p.length*.5,p.height,0]
export const liftFloor=(p:Part)=>.027+p.height*p.tune!.start*.01
export const railY=(p:Part)=>p.width*.732

function trolley(p:Part){
  const {base,slide}=rig(p),{length:d,height:h,width:w}=p
  const rise=fallOf(p),slant=tiltOf(p),z=-w*.658
  const end=d*.5+w*.88
  const at=(x:number)=>h+railY(p)+rise*(.5-x/d)
  const level=railY(p)+w*.093/Math.cos(slant)+.002
  const shoulder=(s:number)=>level+w*.276*s*Math.tan(slant)
  const frame:Shape[]=[]
  for(const s of sides){
    const x=end*s,y=at(x)
    frame.push(box('pier',[.024,y+.03,.031],[x,(y+.03)*.5,z]),
      box('shoe',[w*.46,.018,w*1.35],[x,.009,z*.5]),
      disc('anchor',.039,.044,[x,y,z],face))
  }
  frame.push(box('line',[2*end/Math.cos(slant),.004,.004],[0,at(0),z],turn(slant)))
  const car=slide([-d*.5,h+rise,0],[Math.cos(slant),Math.sin(slant),0],[0,travel(p)],[
    box('floor',[w*1.23,.009,w],[0,0,0],undefined,5),
    ...sides.flatMap(s=>[
      box('cheek',[w*.056,w*.401,w],[w*.588*s,w*.215,0]),
      box('rim',[w*1.131,w*.301,w*.051],[0,w*.166,w*.474*s]),
      box('arm',[w*.071,shoulder(s),w*.078],[w*.276*s,shoulder(s)*.5,-w*.539]),
    ]),
    box('yoke',[w*.798,.017,w*.075],[0,level,-w*.548],turn(slant)),
    ...sides.map(s=>disc('roller',w*.186,w*.134,[w*.276*s,shoulder(s),z],face)),
  ])
  return [base(...frame),car]
}

function elevator(p:Part){
  const {base,slide}=rig(p),{length:d,width:w,height:h}=p
  const floor=liftFloor(p)
  const j=blockTop(p),k=p.tune!
  const tray=slide([0,floor,0],[0,1,0],[.027-floor,.027+h-floor],[
    box('floor',[d,.018,w],[0,0,0],undefined,6),
    ...sides.map(s=>box('runner',[.01,.028,w],[s*(d-.01)*.5,.018,0])),
    box('rail',[d,.042,.011],[0,.028,-w*.482]),
  ])
  const height=h+.079-floor
  const block=slide([0,height,-w*.5-.087],[0,-1,0],[.027-floor,.027+h-floor],
    [box('ingot',[d*.562,.049,.043],[0,0,0])],1)
  block.massShare=k.weight*.001/p.mass
  return [base(box('shoe',[d+.046,.016,w+.138],[0,.008,-.064]),
    ...sides.map(s=>box('rail',[.019,j,.031],[s*(d*.5+.011),j*.5,-w*.5+.012])),
    box('beam',[d+.041,.014,.025],[0,j,-w*.5+.027]),
    ...sides.map(s=>box('bearing',[.012,.025,.094],[s*.022,j,-w*.5-.024])),
    disc('head',.093,.022,[0,j,-w*.5-.04],[0,0,-Math.SQRT1_2,Math.SQRT1_2])),tray,block]
}

function crossing(p:Part){
  const door=p.kind==='trapdoor'
  const {base,hinge}=rig(p),{length:d,height:h,width:w}=p
  const support=door?sides:[-1],centre=bridgePin(p)
  const frame:Shape[]=[]
  for(const s of sides){
    const z=s*(w*.5+.011)
    for(const side of support)frame.push(box('pier',[.028,h,.018],[side*d*.5,h*.5,z]))
    if(door)frame.push(box('frame',[d+.046,.016,.018],[0,h,z]))
    frame.push(disc('pin',.023,.022,[-d*.5,h,z],face))
  }
  if(!door)frame.push(box('plinth',[.094,.019,w+.067],[-d*.5,.0095,0]))
  const plate=hinge(centre,[
    box('leaf',[d,.012,w],[d*.5,0,0],undefined,8),
    disc('axle',.015,w+.014,[0,0,0],face),
    ...(!door?sides.map(s=>box('kerb',[d-.015,.017,.007],[(d+.015)*.5,.012,s*(w*.5-.004)])):[]),
  ],door?[-Math.PI*.514,.037]:[0,Math.PI*.474])
  if(!door){
    const a=p.yaw*.5,b=p.tune!.raise*radians*.5
    plate.rot=[Math.sin(a)*Math.sin(b),Math.sin(a)*Math.cos(b),Math.cos(a)*Math.sin(b),Math.cos(a)*Math.cos(b)]
  }
  return [base(...frame),plate]
}

function curtains(p:Part){
  const {base,slide}=rig(p),{length:d,height:h}=p
  const stand=base(...sides.flatMap(s=>[
    box('pier',[d*.045,h,.032],[s*station(p),h*.5,-.047]),
    box('shoe',[.081,.012,.123],[s*station(p),.006,-.005]),
  ]),box('beam',[d,.029,.052],[0,h,-.024]),box('plate',[.086,.012,.038],[0,.006,.029]),...posts())
  const leaves=sides.map((s,i)=>slide([s*d*.041,h*.5,0],[s,0,0],[0,fold(p)],[
    box('runner',[d*.081,.014,.017],[0,h*.5-.024,0]),
    box('stile',[.007,h-.068,.008],[-s*(d*.041-.004),0,0]),
  ],i))
  return [stand,...leaves]
}

function message(p:Part){
  const {base,hinge}=rig(p),{length:d}=p
  const r=flapHeight(p)
  const frame=base(box('base',[d,.012,.094],[0,.006,0]),
    ...sides.map(s=>box('pier',[.023,showY(p),.025],[s*d*.439,showY(p)*.5,-.021])),
    box('case',[d,r*2.166,.021],[0,showY(p),-.026]),...posts())
  const panels=Array.from({length:cards},(_,i)=>
    hinge([(i-3)*d*.127,showY(p),0],[
      box('flap',[d*.121,r,.0021],[0,r*.5,0],undefined,8),
      disc('pin',.004,d*.122,[0,0,0],[0,0,-Math.SQRT1_2,Math.SQRT1_2]),
    ],[-.027,Math.PI],i,[1,0,0]))
  return [frame,...panels]
}

export function curtainLayout(p:Part):BodySpec[]{
  const {base,hinge}=rig(p),{length:d,height:h,width:w}=p
  switch(p.kind){
    case 'trolley':return trolley(p)
    case 'lift':return elevator(p)
    case 'drawbridge':case 'trapdoor':return crossing(p)
    case 'curtains':return curtains(p)
    case 'sign':return message(p)
    case 'stage':return [base(disc('base',d*.923,h*.64,[0,h*.32,0]),
      disc('pin',d*.136,h*.382,[0,h*.713,0])),
      hinge([0,h*.827,0],[disc('table',d,h*.346,[0,0,0])],undefined,0,[0,1,0])]
    case 'clapper':{
      const k=p.tune!
      const a=p.yaw*.5,b=k.raise*radians*.5
      const arm=hinge([-.46*d,h,0],[box('slate',[d,h*.147,.021],[d*.46,0,0])],[0,Math.PI*.465])
      arm.rot=[Math.sin(a)*Math.sin(b),Math.sin(a)*Math.cos(b),Math.cos(a)*Math.sin(b),Math.cos(a)*Math.cos(b)]
      return [base(box('board',[d,h*.926,.016],[0,h*.463,0]),
        box('shoe',[d,.009,w],[0,.0045,0]),disc('pin',.012,.03,[-.46*d,h,0],face)),arm]
    }
    case 'spotlight':return [base(box('shoe',[Math.max(.094,d),.012,.094],[0,.006,0]),...posts(),
      disc('stand',d*.171,h,[0,h*.5,0]),disc('head',d,d*1.371,[0,h,0],turn(-Math.PI*.5-p.tune!.tilt*radians)))]
    case 'disco':return [base(disc('shoe',d*.886,.018,[0,.009,0]),
      disc('post',.013,h+d*.673,[0,(h+d*.673)*.5,-d*.61]),
      box('arm',[.014,.016,d*.713],[0,h+d*.668,-d*.305]),
      disc('stem',.0041,d*.169,[0,h+d*.582,0])),
      hinge([0,h,0],[{tag:'mirror',type:'sphere',size:[d,d,d],pos:[0,0,0]}],undefined,0,[0,1,0])]
    default:throw Error('Missing theatre prop')
  }
}
