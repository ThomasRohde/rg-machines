import type { BodySpec,Eyelet,Part,Shape,V3 } from '../model.ts'
import { across,box,disc,face,rig,sides,turn } from './rig.ts'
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
export const shoeWidth=(p:Part)=>Math.max(.081,p.length*.059)
export const station=(p:Part)=>p.length*.468
// The only recorded coordinate is the leading bar. Fit each pleat
// between that bar and the fixed selvage at the post. Solve its depth
// for the same developed length on every frame, including a reverse seek.
export const pleatSteps=32
const rises=Array.from({length:pleatSteps},(_,i)=>
  Math.sin(2*Math.PI*(i+1)/pleatSteps)-Math.sin(2*Math.PI*i/pleatSteps))
function lengthOfFold(pitch:number,depth:number){
  const step=pitch/pleatSteps
  let sum=0
  for(const z of rises)sum+=Math.sqrt(step*step+(depth*z)**2)
  return sum
}
export function curtainStock(p:Part){
  const seam=p.length*.041-.0075
  const rest=station(p)-.0075
  const pleats=Math.max(6,Math.ceil(rest/.029))
  const depth=rest*.232/pleats
  const length=lengthOfFold(rest/pleats,depth)
  return {seam,rest,pleats,depth,length}
}
export function gather(stock:ReturnType<typeof curtainStock>,travel:number){
  const {rest,pleats,length}=stock
  const span=Math.max(.0001,rest-travel),pitch=span/pleats
  if(Math.abs(travel)<1e-8)return {span,depth:stock.depth}
  let lo=0,hi=length*.25
  for(let i=0;i<18;i++){
    const a=(lo+hi)*.5
    if(lengthOfFold(pitch,a)>length)hi=a
    else lo=a
  }
  return {span,depth:(lo+hi)*.5}
}
export function fabricBounds(p:Part,side:number,stroke=0){
  const stock=curtainStock(p),{span,depth}=gather(stock,stroke)
  return box('velvet',[span,p.height-.0536,2*depth],[side*(span*.5-stock.seam),-.0072,0],undefined,0)
}
export const hem=(phase:number)=>.022+.0024*Math.cos(phase)
export const curtainEye=(p:Part,side:number):V3=>[-side*(p.length*.041-.004),p.height*(.273-.5),-.004]

/** The collision sheet and velvet use the same vertical folds,
 * hem and contact points. The changing surface has no second mass. */
export function fabric(p:Part,side:number,travel:number){
  const stock=curtainStock(p),{span,depth}=gather(stock,travel)
  const n=stock.pleats*pleatSteps
  const vertices=new Float32Array(6*(n+1)),indices=new Uint32Array(6*n)
  for(let i=0;i<=n;i++){
    const a=i/pleatSteps*2*Math.PI,x=side*(span*i/n-stock.seam),z=depth*Math.sin(a)
    vertices.set([x,p.height*.5-.034,z,x,hem(a)-p.height*.5,z],6*i)
    const j=i*2
    if(i<n)indices.set([j,j+2,j+1,j+1,j+2,j+3],6*i)
  }
  return {vertices,indices}
}

export const showY=(p:Part)=>p.height*.631
export const flapHeight=(p:Part)=>Math.min(p.height*.287,p.length*.118)
/** The card turns about the lower long edge, first towards the
 * audience, then down over the old bottom half. The backing plane
 * clears the whole sweep, including the edge of the pivot barrel. */
export function signStock(p:Part){
  const pitch=p.length*.127,r=flapHeight(p)
  const half=Math.min(.00158,r*.018)
  const axle=half*1.72,gap=half*1.38
  const shoulder=.021*pitch
  const width=pitch-2*shoulder-.00084
  const lip=half+.00026,slot=1.75*half
  const x=(i:number)=>pitch*(i-3)
  return {pitch,r,half,axle,gap,lip,slot,width,shoulder,x}
}
export const clapperStock=(p:Part)=>{
  const lip=.074*p.height
  const heel=Math.min(.038*p.length,lip*.94)
  return {lip,heel,span:.96*p.length}
}

export const crossing=(p:Part)=>p.kind==='trapdoor'||p.kind==='drawbridge'
export function deckAngle(x:number,y:number,z:number,w:number,yaw:number){
  const c=Math.cos(yaw*.5),s=Math.sin(yaw*.5)
  return 2*Math.atan2(z*c+x*s,w*c+y*s)
}
export const deckInertia=(p:Part)=>p.mass*(p.length**2/3+.012**2/12)
export const catchArm=(p:Part)=>p.length*.854
export const catchTravel=.0016
export const studRadius=.0037
export const deckTip=(p:Part):V3=>p.kind==='stage'?[p.length*.47,p.height*.173+.0058,0]:[p.length+.0058,.0015,0]
export function tipEye(p:Part,e:Eyelet){
  if(e.body!=='0'||e.part!==p.id)return false
  const [x,y,z]=e.local,[a,b]=deckTip(p)
  if(p.kind==='stage')return Math.hypot(x-a,y-p.height*.173,z)<1e-6||Math.hypot(x-a,y-b,z)<1e-6
  return Math.hypot(x-p.length,y-.006,z)<1e-6||Math.hypot(x-a,y-b,z)<1e-6
}
export const fittedTip=(p:Part,parts:readonly Part[])=>parts.some(q=>q.ends?.some(e=>e&&tipEye(p,e)))
// The named Grip is a through-bolt. Fit the swivel to the audience
// or backstage end once, from the authored layout. A load passing
// behind the arm in a recording must not change sides mid-shot.
export const grip=(p:Part):V3=>[p.length*.45,0,0]
export function clapperEye(p:Part,e:Eyelet,parts:readonly Part[]){
  if(e.part!==p.id||e.body!=='0')return
  const [x,y,z]=e.local
  if(Math.hypot(x-grip(p)[0],y,z)>1e-6)return
  const line=parts.find(q=>q.ends?.includes(e))
  const other=line?.ends?.find(f=>f&&f!==e)
  const target=line?.kind==='cord'||line?.kind==='band'?parts.find(q=>q.id===other?.part):line
  const dir=target?(target.pos[0]-p.pos[0])*Math.sin(p.yaw)+(target.pos[2]-p.pos[2])*Math.cos(p.yaw):0
  return [x,0,dir<0?-.0229:.0229] as V3
}

export function fittedGrips(p:Part,parts:readonly Part[]){
  const eyes:V3[]=[]
  for(const q of parts)for(const e of q.ends??[]){
    const eye=e&&clapperEye(p,e,parts)
    if(eye&&!eyes.some(v=>v[2]===eye[2]))eyes.push(eye)
  }
  return eyes
}

export const bridgePin=(p:Part):V3=>[-p.length*.5,p.height,0]
export const liftFloor=(p:Part)=>.027+p.height*p.tune!.start*.01
export const railY=(p:Part)=>p.width*.732

// The pin is at the exposed crown of the bow, clear of the cheek.
export const towRing=(p:Part)=>{
  const w=p.width,root=.628*w,r=.046*.738*w
  return {root,r,eye:[root+r,.236*w,0] as V3}
}
export const liftRope=.0016
export const liftPitch=.0465
export const cableRadius=.002
export function gantry(p:Part){
  const z=-p.width*.5
  return {z,axle:z-.04,post:p.length*.5+.011,guide:p.length*.281+.007,
    counter:z-.087,front:z-.04+liftPitch,back:z-.04-liftPitch,beam:blockTop(p)}
}

/** The wheel touches the cable along the slope normal, not vertically.
 * The stopped yoke and each buffer meet in planes normal to the wire. */
export function cableway(p:Part){
  const {length:d,width:w,height:h}=p,rise=fallOf(p),slant=tiltOf(p)
  const c=Math.cos(slant),s=Math.sin(slant),z=-w*.658
  const end=d*.5+w*.88,r=w*.093,yokeZ=-w*.55
  const at=(x:number)=>h+railY(p)+rise*(.5-x/d)
  const level=railY(p)+(r+cableRadius)/c
  const shoulder=(side:number)=>level+w*.276*side*s/c
  const barrel=w*.552/c+w*.18
  const buffer=(side:number)=>{
    const x=side*end
    const base:V3=[x-s*(r+cableRadius),at(x)+c*(r+cableRadius),yokeZ]
    const length=.88*w/c-barrel*.5-side*(r+cableRadius)*s/c
    const point=(u:number):V3=>[base[0]-side*c*u,base[1]-side*s*u,yokeZ]
    return {base,length,point}
  }
  return {slant,z,yokeZ,end,r,at,level,shoulder,barrel,buffer}
}

function trolley(p:Part){
  const {base,slide}=rig(p),{length:d,height:h,width:w}=p
  const {slant,z,yokeZ,end,r,at,level,shoulder,barrel,buffer}=cableway(p)
  const frame:Shape[]=[]
  for(const s of sides){
    const x=end*s,y=at(x),stop=buffer(s)
    frame.push(box('pier',[.024,y+.03,.031],[x,(y+.03)*.5,z]),
      box('shoe',[w*.46,.018,w*1.35],[x,.009,z*.5]),
      disc('anchor',.0376,.044,[x,y,z],face),
      box('buffer',[stop.length,w*.076,w*.064],stop.point(stop.length*.5),turn(slant)))
  }
  frame.push(disc('line',cableRadius*2,2*end/Math.cos(slant),[0,at(0),z],turn(slant-Math.PI*.5)))
  const car=slide([-d*.5,h+fallOf(p),0],[Math.cos(slant),Math.sin(slant),0],[0,travel(p)],[
    box('floor',[w*1.23,.009,w],[0,0,0],undefined,5),
    ...sides.flatMap(s=>[
      box('cheek',[w*.056,w*.4155-.0045,w],[w*.587*s,(w*.4155+.0045)*.5,0]),
      box('rim',[w*1.118,w*.3165-.0045,w*.051],[0,(w*.3165+.0045)*.5,w*.4745*s]),
      box('arm',[w*.069,shoulder(s)-.066*w,w*.061],[w*.276*s,(shoulder(s)+.066*w)*.5,-w*.53]),
    ]),
    box('yoke',[barrel,w*.104,w*.075],[0,level,yokeZ],turn(slant)),
    ...sides.map(s=>disc('roller',2*(r+.0017),w*.124,[w*.276*s,shoulder(s),z],face)),
  ])
  return [base(...frame),car]
}

function elevator(p:Part){
  const {base,slide}=rig(p),{length:d,width:w,height:h}=p
  const floor=liftFloor(p)
  const {z,axle,post,guide,counter,front,beam:j}=gantry(p)
  const tray=slide([0,floor,0],[0,1,0],[.027-floor,.027+h-floor],[
    box('floor',[d,.018,w],[0,0,0],undefined,6),
    ...sides.map(s=>box('runner',[.01,.024,w-.013],[s*(d-.01)*.5,.021,.0065])),
    box('rail',[d,.04,.013],[0,.029,front]),
    box('ferrule',[.013,.011,.011],[0,.0545,front],undefined,0),
  ])
  const height=h+.079-floor
  const block=slide([0,height,counter],[0,-1,0],[.027-floor,.027+h-floor],
    [box('ingot',[d*.562,.049,.043],[0,0,0]),
      ...sides.map(s=>disc('sleeve',.0144,.035,[s*guide,0,0],undefined,0)),
      disc('ferrule',.013,.012,[0,.0305,.0005],undefined,0)],1)
  block.massShare=p.tune!.weight*.001/p.mass
  return [base(box('shoe',[d+.046,.016,w+.138],[0,.008,-.064]),
    ...sides.flatMap(s=>[
      box('rail',[.019,j-.027,.031],[s*post,(j+.005)*.5,z+.012]),
      box('brace',[.018,.022,.123],[s*post,j,z-.0475]),
      disc('guide',.006,j-.016,[s*guide,(j+.016)*.5,counter]),
      box('bearing',[.012,.025,.123],[s*.022,j,z-.0475]),
    ]),
    box('beam',[d+.041,.022,.026],[0,j,z+.027]),
    box('beam',[d+.041,.022,.019],[0,j,z-.1185]),
    box('stop',[d*.43,.0115,.032],[0,.02175,counter]),
    disc('head',.097,.022,[0,j,axle],[0,0,-Math.SQRT1_2,Math.SQRT1_2])),tray,block]
}

function bridge(p:Part){
  const door=p.kind==='trapdoor'
  const {base,hinge}=rig(p),{length:d,height:h,width:w}=p
  const centre=bridgePin(p)
  const frame:Shape[]=[]
  for(const s of sides){
    const z=s*(w*.5+.011)
    const foot=door?0:.019
    frame.push(box('pier',[.028,h-foot-.013,.018],[-d*.5,(h+foot-.013)*.5,z]),
      box('bearing',[.028,.025,.018],[-d*.5,h-.0005,z]),
      disc('pin',.023,.022,[-d*.5,h,s*(w*.5+.0122)],face))
    if(door){
      const lock=catchArm(p),span=lock-.028
      frame.push(box('frame',[span,.016,.018],[(lock-d)*.5,h,z]),
        box('pier',[.028,h-.023,.018],[d*.5,(h-.023)*.5,z]),
        box('catch',[d-lock+.028,.031,.018],[lock*.5,h-.0075,z]))
    }else{
      frame.push(box('stop',[.024,.013,.024],[.026-d*.5,h-.0125,s*w*.5]))
    }
  }
  if(!door)frame.push(box('plinth',[.094,.019,w+.067],[-d*.5,.0095,0]))
  const plate=hinge(centre,[
    box('leaf',[d,.012,w],[d*.5,0,0],undefined,8),
    disc('axle',.012,w+.002,[0,0,0],face),
    ...(!door?sides.map(s=>box('kerb',[d-.015,.0145,.007],[(d+.015)*.5,.01325,s*(w*.5-.004)])):[]),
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
    box('pier',[d*.045,h-.0265,.032],[s*station(p),(h-.0025)*.5,-.047]),
    box('shoe',[shoeWidth(p),.012,.123],[s*station(p),.006,-.005]),
  ]),box('beam',[d,.03,.146],[0,h+.0005,-.005]),box('plate',[.086,.012,.038],[0,.006,.029]),
    // Keep the crossbar under the opening. The space in front of
    // the frame is working room for the machine on the same board.
    box('web',[.013,.003,.006],[0,.0015,.007]),
    box('sill',[station(p)*2-shoeWidth(p),.003,.008],[0,.0015,0]),...posts())
  const leaves=sides.map((s,i)=>slide([s*d*.041,h*.5,0],[s,0,0],[0,fold(p)],[
    box('runner',[d*.081,.014,.017],[0,h*.5-.024,0]),
    box('stile',[.007,h-.053,.008],[curtainEye(p,s)[0],-.0045,0]),
    fabricBounds(p,s),
  ],i))
  return [stand,...leaves]
}

function message(p:Part){
  const {base,hinge}=rig(p),{length:d}=p
  const {width,r,gap,half,axle,pitch,lip,x}=signStock(p)
  const h=showY(p),rim=h-r*1.092
  const frame=base(box('base',[d,.012,.094],[0,.006,0]),
    ...sides.flatMap(s=>[
      box('pier',[.023,rim-.012,.025],[s*d*.439,(rim+.012)*.5,-.021]),
      box('stile',[d*.047,2.184*r,.0415],[s*d*.4765,h,-.01575]),
      box('rim',[d*.906,r*.078,.0415],[0,h+s*r*1.053,-.01575]),
    ]),
    box('case',[d*.906,r*2.028,.0365-lip],[0,h,-(.0365+lip)*.5]),...posts())
  const panels=Array.from({length:cards},(_,i)=>
    hinge([x(i),h,0],[
      box('flap',[width,r-gap,half*2],[0,(r+gap)*.5,0],undefined,8),
      disc('pin',axle*2,pitch-.00084,[0,0,0],across),
    ],[0,Math.PI],i,[1,0,0]))
  return [frame,...panels]
}

export function curtainLayout(p:Part):BodySpec[]{
  const {base,hinge}=rig(p),{length:d,height:h,width:w}=p
  switch(p.kind){
    case 'trolley':return trolley(p)
    case 'lift':return elevator(p)
    case 'drawbridge':case 'trapdoor':return bridge(p)
    case 'curtains':return curtains(p)
    case 'sign':return message(p)
    case 'stage':return [base(disc('base',d*.923,h*.64,[0,h*.32,0]),
      disc('pin',d*.136,h*.382,[0,h*.713,0])),
      hinge([0,h*.827,0],[disc('table',d,h*.346,[0,0,0])],undefined,0,[0,1,0])]
    case 'clapper':{
      const k=p.tune!
      const a=p.yaw*.5,b=k.raise*radians*.5
      const {lip,heel,span}=clapperStock(p)
      const arm=hinge([-.46*d,h,0],[
        box('slate',[span,lip*2,.021],[span*.5,0,0]),
        disc('heel',heel*2,.021,[0,0,0],face),
      ],[0,Math.PI*.465])
      arm.rot=[Math.sin(a)*Math.sin(b),Math.sin(a)*Math.cos(b),Math.cos(a)*Math.sin(b),Math.cos(a)*Math.cos(b)]
      return [base(box('board',[d,h-3*lip-.009,.016],[0,(h-3*lip+.009)*.5,0]),
        box('edge',[d,2*lip,.021],[0,h-2*lip,0]),
        box('shoe',[d,.009,w],[0,.0045,0]),disc('pin',heel*1.52,.03,[-.46*d,h,0],face)),arm]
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
