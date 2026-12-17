import type { BodySpec,Part,Q4,Shape,V3 } from '../model.ts'
import { ball, box, disc, face, localPoint, rig, sides, turn, yaw } from './rig.ts'
import { segment } from './breakfast-layout.ts'

const pi=Math.PI
export const gauge=.046
export const trainR=.018
export const wheelbase=.086
export const isToy=(p:Part)=>['locomotive','top','horse','yoyo','penguin','jackbox','cradle','duck','ladder'].includes(p.kind)
const bend=(p:Part)=>p.tune!.curve*pi/(180*p.length)

/** Arc length is zero at the centre of the stock. A positive bend
 * turns left as seen from the driver's seat, towards local -Z. */
export function rail(p:Part,s:number,lane=0){
  const k=bend(p),a=k*s
  const x=k?Math.sin(a)/k:s,z=k?(Math.cos(a)-1)/k:0
  const pos:V3=[x+lane*Math.sin(a),p.height,z+lane*Math.cos(a)]
  return {pos,a}
}

export function railJoin(p:Part,other:Part){
  const end=rail(other,other.length*.5)
  const start=rail(p,-p.length*.5)
  const direction=other.yaw+end.a-start.a
  const target=localPoint(other,end.pos)
  const delta=localPoint({...p,pos:[0,0,0],yaw:direction},start.pos)
  const pos:V3=[target[0]-delta[0],target[1]-delta[1],target[2]-delta[2]]
  return {...p,pos,yaw:direction%(pi*2)}
}
export function engineSeat(p:Part,track:Part){
  const rear=rail(track,-wheelbase*.5).pos,front=rail(track,wheelbase*.5).pos
  return {...p,pos:localPoint(track,[0,track.height+.0001,(rear[2]+front[2])*.5]),yaw:track.yaw}
}

export function flange(p:Part,x:number,y:number,z:number){
  const c=Math.cos(p.yaw),a=Math.sin(p.yaw)
  const h=y-p.height-p.pos[1]-trainR
  if(h<-.004||h>.003)return
  const u=(x-p.pos[0])*c-(z-p.pos[2])*a,v=(x-p.pos[0])*a+(z-p.pos[2])*c
  const k=bend(p),s=k?Math.atan2(k*u,1+k*v)/k:u
  if(Math.abs(s)>p.length*.5+.002)return
  const at=rail(p,s)
  const offset=(u-at.pos[0])*Math.sin(at.a)+(v-at.pos[2])*Math.cos(at.a)
  if(Math.abs(offset)>.009)return
  return {s,offset,yaw:p.yaw+at.a}
}

function rails(p:Part){
  const count=Math.ceil(Math.max(1,Math.abs(p.tune!.curve)/4))
  const sleepers=Math.max(3,Math.round(p.length/.032))
  const lines=sides.flatMap(side=>Array.from({length:count},(_,i)=>{
    const lane=side*gauge*.5
    const a=rail(p,p.length*(i/count-.5),lane)
    const b=rail(p,p.length*((i+1)/count-.5),lane)
    const l=Math.hypot(a.pos[0]-b.pos[0],a.pos[2]-b.pos[2])
    return box('iron',[l-.00037,p.height*.54,.0084],
      [(a.pos[0]+b.pos[0])*.5,p.height*.73,(a.pos[2]+b.pos[2])*.5],yaw((a.a+b.a)*.5))
  }))
  const beams=Array.from({length:sleepers},(_,i)=>{
    const {pos,a}=rail(p,p.length*((i+.5)/sleepers-.5))
    return box('tie',[.013,p.height*.46,p.width],[pos[0],p.height*.23,pos[2]],yaw(a))
  })
  return rig(p).base(...lines,...beams)
}

export const duckRing={at:[.051,.045,0] as V3,r:.005,wire:.0013}
export const duckEye:V3=[.055,.046,0]
export const toyTilt=(p:Part)=>p.tune!.lean*pi/180

function rollingToy(p:Part):BodySpec[]{
  const engine=p.kind==='locomotive'
  const {free,hinge}=rig(p)
  const r=engine?trainR:.0145
  const body:Shape[]=engine?[
    box('beam',[.138,.014,.033],[0,.032,0],undefined,7),
    box('cab',[.05,.053,.058],[-.041,.065,0],undefined,3),
    box('roof',[.063,.008,.068],[-.041,.096,0],undefined,.25),
    disc('boiler',.044,.077,[.023,.06,0],turn(pi*.5),4),
    disc('stack',.017,.032,[.046,.096,0],undefined,.33),
    ...sides.map(s=>box('buffer',[.012,.015,.062],[s*.073,.027,0],undefined,.4)),
  ]:[
    box('beam',[.089,.009,.034],[0,.025,0],undefined,2),
    ball('belly',.054,[0,.047,0],4),
    ball('head',.043,[.029,.079,0],1.3),
    box('bill',[.024,.006,.026],[.052,.075,0],turn(-.074),.16),
    box('tail',[.033,.013,.028],[-.035,.059,0],turn(-.684),.18),
    disc('ring',.009,.013,[.045,.04,0],turn(-1.047),.22),
    disc('tow',2*(duckRing.r+duckRing.wire),2*duckRing.wire,duckRing.at,face,0),
  ]
  const base=free([0,0,0],body)
  return [{...base,frame:true,massShare:.795},...sides.map((s,i)=>{
    const offset=!engine && i===0?p.tune!.offset*.001:0
    const radius=engine?.011:.008
    const z=gauge*.5
    const axle=hinge([s*(engine?wheelbase*.5:.031),r-offset,0],[
      disc('axle',.0048,z*2+radius,[0,0,0],face,.165),
      ...sides.map(side=>ball('tyre',2*r,[0,offset,side*z])),
    ],undefined,i+1)
    return {...axle,massShare:.1025,damping:engine?2.16:.71}
  })]
}

export function tip(p:Part):Q4{
  const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5)
  const a=toyTilt(p)*.5
  return [s*Math.sin(a),s*Math.cos(a),c*Math.sin(a),c*Math.cos(a)]
}
/** Normal section shared by the lathe and the contact constraint. */
export function topStock(p:Part){
  const r=p.length*.5,h=p.height
  const body:[number,number][]=[[0,0],[r*.083,0],[r*.164,h*.087],[r*.644,h*.324],[r*.93,h*.487],
    [r*.986,h*.536],[r,h*.556],[r,h*.603],[r*.99,h*.624],[r*.947,h*.659],
    [r*.83,h*.686],[r*.672,h*.7],[0,h*.7]]
  const handle:[number,number][]=[[0,h*.674],[r*.207,h*.674],[r*.122,h*.746],[r*.126,h*.854],
    [r*.204,h*.876],[r*.211,h*.929],[r*.146,h*.962],[0,h*.965]]
  // Limit inlay diameter by the axial pitch on the shallowest tops.
  const rings=[[.474,.240,.036],[.93,.487,.024],[1,.574,.025],[.947,.659,.029],[.672,.7,.021]]
    .map(([w,y,s])=>[w*r,h*y,Math.min(r*s,h*.016)])
  return {body,handle,rings,pivot:r*.082}
}

function top(p:Part){
  const r=p.length*.5,h=p.height
  const pivot=r*.082
  return {...rig(p).free([0,pivot,0],[
    ball('tip',pivot*2,[0,0,0],.017),
    ...Array.from({length:6},(_,i)=>disc('cone',2*r*(.144+.144*i),h*.08,[0,h*(.082+.08*i),0],undefined,.12+i*.026)),
    disc('rim',r*2,h*.138,[0,h*.588,0],undefined,5.1),
    disc('shaft',r*.293,h*.336,[0,h*.798,0],undefined,.184),
  ]),rot:tip(p),damping:.423}
}

function penguin(p:Part){
  const d=p.length,k=p.tune!.ballast*.01
  return {...rig(p).free([0,d*.5,0],[
    ball('round',d,[0,0,0],.67*(1-k)),
    ball('head',d*.721,[0,d*.596,0],.295*(1-k)),
    disc('beak',d*.121,d*.228,[d*.342,d*.535,0],turn(pi*.5),.016*(1-k)),
    ...sides.map(s=>ball('wing',d*.291,[0,d*.119,s*d*.429],.0095*(1-k))),
    ball('keel',d*.181,[0,-d*.366,0],k)
  ]),rot:tip(p),damping:.427}
}

export const backRadius=(p:Part)=>p.length*1.058
export const horseScarf=(p:Part):V3=>[p.length*.44,p.length*.489-backRadius(p),0]
function horse(p:Part){
  const d=p.length,r=backRadius(p)
  const shape:Shape[]=[]
  for(const s of sides){
    const z=s*d*.194
    for(let i=0;i<19;i++){
      const a=.051*(i-9)
      shape.push(box('runner',[d*.054,d*.056,d*.063],
        [(r-d*.028)*Math.sin(a),-(r-d*.028)*Math.cos(a),z],turn(a),.34))
    }
    for(const t of sides)shape.push(box('leg',[d*.073,d*.275,d*.058],
      [t*d*.235,d*.185-r,z],turn(t*.229),.267))
  }
  shape.push(box('pony',[d*.569,d*.184,d*.291],[0,d*.369-r,0],turn(.028),4),
    box('neck',[d*.147,d*.257,d*.199],[d*.231,d*.519-r,0],turn(-.37),1.37),
    box('face',[d*.235,d*.133,d*.158],[d*.343,d*.622-r,0],turn(-.235),.843),
    disc('grip',d*.027,d*.472,[d*.235,d*.594-r,0],face,.15))
  for(const t of sides)shape.push(disc('tie',d*.053,d*.422,[t*d*.257,d*.141-r,0],face,.34))
  return {...rig(p).free([0,r+.00036,0],shape),rot:tip(p),damping:.247}
}

export function stringSeat(p:Part):V3 {return [0,p.height,0]}
export function reelHeight(p:Part){return p.height-p.length*.568}
function yoyo(p:Part):BodySpec[]{
  const {base,free}=rig(p)
  const h=p.height,w=p.width,d=p.length
  return [base(box('rail',[d*.258,h,w*.228],[0,h*.5,-w*1.227]),
    box('foot',[d*1.453,d*.128,w*.761],[0,d*.064,-w*1.227]),
    box('arm',[d*.225,d*.112,w*1.456],[0,h+d*.065,-w*.612])),
    {...free([0,reelHeight(p),0],[
      disc('axle',.002*p.tune!.axle,w*.69,[0,0,0],face,.097),
      ...sides.map(s=>disc('cap',d,w*.411,[0,0,w*.294*s],face))
    ]),damping:.037}]
}

export const pendulumArm=(p:Part)=>p.height-p.length*.835
export const cradleRadius=(p:Part)=>p.length+.00168
// The largest ball must still swing between the posts and their turned feet.
export const cradleSpread=(p:Part)=>Math.max(p.width*.414,p.length*.5+.0057)
// Swivel off the inboard side of the crossbar, around the hinge's Z axis.
export const cradleEye=(p:Part)=>cradleSpread(p)-.006
export const cradleAnchor=(p:Part,index:number):V3=>[(index-2)*cradleRadius(p),p.height,0]
export function ballPoint(p:Part,i:number):V3{
  const a=i===0?-p.tune!.draw*pi/180:0
  const l=pendulumArm(p)
  return [l*Math.sin(a),-l*Math.cos(a),0]
}
function cradle(p:Part){
  const {base,hinge}=rig(p),d=p.length,h=p.height,r=cradleRadius(p),z=cradleSpread(p)
  const w=Math.max(p.width,2*z+.012)
  return [base(box('tray',[r*6.67,d*.191,w],[0,d*.096,0]),...sides.flatMap(s=>[
    disc('arm',.0053,r*6.286,[0,h,s*z],turn(pi*.5)),
    ...sides.map(t=>disc('post',.0051,h,[t*r*3.072,h*.5,s*z]))
  ])),...Array.from({length:5},(_,i)=>{
    const at=ballPoint(p,i)
    return {...hinge(cradleAnchor(p,i),[
      ball('ball',d,at),
      ...sides.map(s=>segment('string',[0,0,s*cradleEye(p)],at,.00037,.00021)),
    ],undefined,i),massShare:.2,damping:.076}
  })]
}

export const jackSeat=(p:Part)=>p.length*.423
// The pivot stays in the recorded location. The fork raises it above the plate.
export const jackDeck=(p:Part)=>jackSeat(p)-p.length*.117
export const jackPlate=(p:Part)=>p.length*.045
export const jackHead={height:.29,radius:.146}
export const jackTravel=(p:Part)=>p.length*.855
export const jackPivot=(p:Part):V3=>[0,jackSeat(p),0]
const buttonSpan=.013
function jack(p:Part){
  const d=p.length
  const {base,hinge,slide}=rig(p)
  return [base(box('floor',[d,d*.066,d],[0,d*.033,0]),
    ...sides.flatMap(s=>[
      box('side',[d*.07,d*.938,d],[s*d*.465,d*.469,0]),
      box('wall',[d*.86,d*.938,d*.07],[0,d*.469,s*d*.465]),
    ])),
    {...slide([-d*.5-buttonSpan,0,0],[1,0,0],[0,buttonSpan],[
      disc('button',d*.314,.008,[-.004,d*.293,0],turn(pi*.5)),
      disc('pin',d*.105,buttonSpan+.005,[.008,d*.293,0],turn(pi*.5),.136)
    ],0),massShare:.094},
    {...hinge([d*.464,d*.973,0],[
      box('lid',[d,d*.066,d],[-d*.464,0,0])
    ],[-1.88,0],1),massShare:.253},
    {...slide([0,0,0],[0,1,0],[0,jackTravel(p)],[
      disc('platform',d*.52,jackPlate(p),[0,jackDeck(p)-jackPlate(p)/2,0])
    ],2),frame:true,massShare:.239},
    {...hinge(jackPivot(p),[
      disc('coat',d*.247,d*.14,[0,d*.079,0],undefined,.71),
      ball('head',d*jackHead.radius*2,[0,d*jackHead.height,0]),
      ball('nose',d*.076,[-d*.151,d*.28,0],.026),
      disc('hat',d*.198,d*.042,[0,d*.437,0],undefined,.052)
    ],[-.145,p.tune!.bow*pi/180+.0001],3),massShare:.414}]
}

export const steps=6
export const rungSpacing=(p:Part)=>p.height/(steps+.957)
export const sense=(i:number)=>i%2?-1:1
export const startAngle=(p:Part,i:number)=>i===0?toyTilt(p):0
export const drumRadius=(p:Part)=>rungSpacing(p)*.119
// Leave space for the last tile when it folds down, and for the first
// eyelet under the crossbar when the ladder is set to minimum height.
export const ladderStock=(p:Part)=>Math.min(.009,rungSpacing(p)*.19)
export const rungSeat=(p:Part,i:number):V3=>[-sense(i)*rungSpacing(p)*.102,p.height-(i+.935)*rungSpacing(p),0]
function ladder(p:Part){
  const pitch=rungSpacing(p),w=p.width,stock=ladderStock(p)
  const {base,hinge}=rig(p)
  return [base(box('rail',[w*1.52,stock,w*1.321],[0,stock/2,0]),
    ...sides.map(s=>box('post',[.011,p.height,.008],[0,p.height*.5,s*w*.554])),
    box('arm',[.014,stock,w*1.215],[0,p.height,0])),
    ...Array.from({length:steps},(_,i)=>{
      const a=startAngle(p,i)
      const length=pitch*.788
      const range:[number,number]=i%2?[-pi,0]:[-a,pi-a]
      const body=hinge(rungSeat(p,i),[
        disc('pin',pitch*.124,w*1.255,[0,0,0],face,.145),
        box('rung',[pitch*.116,length,w*.832],[-length*.5*Math.sin(a),length*.5*Math.cos(a),0],turn(a))
      ],range,i)
      return {...body,massShare:1/steps,damping:.73}
    })]
}

export function toyLayout(p:Part):BodySpec[]{
  switch(p.kind){
    case 'railway':return [rails(p)]
    case 'locomotive':case 'duck':return rollingToy(p)
    case 'horse':return [horse(p)]
    case 'top':return [top(p)]
    case 'penguin':return [penguin(p)]
    case 'cradle':return cradle(p)
    case 'jackbox':return jack(p)
    case 'ladder':return ladder(p)
    case 'yoyo':return yoyo(p)
  }
  throw Error('Missing toy')
}
