import type { BodySpec,Eyelet,Part,V3 } from '../model.ts'
import { siphonPath,spindle } from './water-forms.ts'
import { segment } from './breakfast-layout.ts'
import { box, circle, disc, face, localPoint, rig, sides, turn } from './rig.ts'

export const wet=(p:Part)=>['tank','stopcock','gutter','waterwheel','siphon','sponge','wateringcan','drain','screw'].includes(p.kind)
export const ml=1e-6
export const tankFloor=(p:Part)=>p.height*.071
export const tankDepth=(p:Part)=>p.height*.891
export const canCentre=(p:Part):V3=>[-p.length*.318,-p.height*.194,0]
export const canAxis=(p:Part):V3=>[p.length*.314,p.height,0]
export const canRadius=(p:Part)=>p.width*.48
export const canHead=(p:Part)=>p.height*.685
export function canTubes(p:Part){
  const [x]=canAxis(p),[cx,y]=canCentre(p)
  const a=cx-x,r=canRadius(p),h=canHead(p)
  const grip:V3[]=[[a-r*.49,y+h*.467,0],[a-r*.705,y+h*.731,0],[a,y+h*.831,0],[a+r*.621,y+h*.744,0],[a+r*.712,y+h*.471,0]]
  const back:V3[]=[[a-r*.947,y+h*.278,0],[a-r*1.572,y+h*.314,0],[a-r*1.607,y-h*.155,0],[a-r*.973,y-h*.294,0]]
  const spout:V3[]=[[a+r*.781,y-h*.237,0],[a+r,y-h*.252,0],[-p.length*.096,0,0],[0,0,0]]
  return {grip,back,spout}
}
export const lip=(p:Part)=>Math.min(.0041,p.length*.032,p.width*.034)
export function nozzle(p:Part){
  const r=Math.min(lip(p)*1.95,p.height*.065,p.length*.041)
  return {r,cy:tankFloor(p)+r*1.57,bore:.816*r}
}
export const ride=(p:Part)=>Math.hypot(p.height,p.length)/
  (Math.sqrt(2*9.81*p.height)*(1-p.tune!.loss*.01))
export const vanes=12
// The wettable paddle face and the top of the collection tray, relative
// to the axle. Both the collider and the runoff use these dimensions.
export const paddle={centre:.399,length:.196,thickness:.026,shoulder:.466}
export const millInertia=(p:Part)=>p.mass*p.length**2*.106
export const millEye=(p:Part):V3=>[p.length*.339,0,p.width*1.057]
/** Older designs put the named crank pin on the inboard screw under
 * the bearing. Extend just that eye to the stud at the same throw.
 * Preserve custom coordinates, file data and recorded rigid poses. */
export function mountedEye(owner:Part|undefined,e:Eyelet):V3{
  const [x,y,z]=e.local
  if(owner?.kind==='waterwheel'&&e.body==='0'&&Math.hypot(x-owner.length*.339,y,z-owner.width*.55)<1e-6)
    return millEye(owner)
  return e.local
}
export const tray={centre:.089,length:1.15,floor:-.609,base:.031}
export const flute=(p:Part)=>Math.min(p.height*.117,p.width*.521)
export function channel(p:Part){
  const pitch=-Math.atan2(p.height,p.length)
  const long=Math.hypot(p.height,p.length)
  const y=p.height*.5+.006
  return {pitch,long,y,wall:p.width*.48}
}

// The volume up to the underside of the bars is a full rectangle.
// Only the twelve slots continue up to the overflow level. Choose
// the floor to retain the calibrated 52% capacity of old recordings.
export const grate={wall:.05,rail:.07,pitch:.081,bar:.038,bottom:.754,count:11}
const pan=(1-2*grate.wall)*(1-2*grate.rail)
const slots=pan-grate.bar*grate.count*(1-2*grate.rail)
export const grateFloor=grate.bottom-(.52-(1-grate.bottom)*slots)/pan
export function grateLevel(value:number){
  const q=value*.52-underBars
  return grate.bottom+q/(q>0?slots:pan)
}
const underBars=(grate.bottom-grateFloor)*pan
export function openings(p:Part){
  const d=p.length,half=(.5-grate.wall)*d
  const ends=Array.from({length:grate.count},(_,i)=>(i-5)*grate.pitch*d)
  return [ -half,...ends.map(x=>x+grate.bar*d*.5) ].map((left,i)=>({
    left,right:i===ends.length?half:ends[i]-grate.bar*d*.5,
  }))
}
export const scrubHeight=(p:Part)=>Math.min(.154*p.height,.121*p.width,.111*p.length)
export const spongeEdge=(p:Part)=>Math.min(.169*p.height,.14*p.width,.14*p.length)
export const wetEdge=(p:Part,tag?:string)=>p.kind==='sponge'?
  tag==='foam'?spongeEdge(p):scrubHeight(p)*.241:
  p.kind==='drain'&&tag==='grate'?Math.min(p.length*.006,p.height*.037):0

export function port(p:Part):V3 {
  const {length:d,height:h,width:w}=p
  switch(p.kind){
    case 'tank':return [d*.691,.018*h,0]
    case 'stopcock':return [0,.013*h,0]
    case 'waterwheel':return [d*.676,h-d*.647,0]
    case 'gutter':return [d*.506,.006,0]
    case 'sponge':return [d*.526,h*.095,0]
    case 'siphon':return [d*.46,h*.049,0]
    case 'wateringcan':return canAxis(p)
    case 'screw':return [d*.45,h+flute(p)-w*.43,0]
    default:return [0,0,0]
  }
}

export function suction(p:Part):V3 {
  return p.kind==='siphon'?[-p.length*.46,p.height*p.tune!.depth*.01,0]:
    [-p.length*.45,flute(p),0]
}

export function auger(p:Part){
  const [x,y]=suction(p),h=p.height,d=-2*x,s=Math.hypot(d,h)
  const alpha=Math.atan2(h,d)
  const hub:V3=[0,y+h*.5,0],axis:V3=[d/s,h/s,0]
  const orient=turn(alpha-Math.PI*.5)
  return {s,alpha,hub,axis,orient}
}

export function capacity(p:Part){
  const {length:d,width:w,height:h}=p
  const rim=lip(p)
  switch(p.kind){
    case 'tank':return (d-2*rim)*(w-2*rim)*tankDepth(p)
    case 'wateringcan':return Math.PI*(canRadius(p)*.93)**2*canHead(p)
    case 'sponge':return d*w*h*p.tune!.porosity*.01
    case 'gutter':return channel(p).long*w*w*.372
    case 'stopcock':return Math.PI*(d*.414)**2*h*.345
    case 'waterwheel':return d*d*w*.106
    case 'drain':return d*w*h*.52
    case 'screw':return Math.PI*(w*.412)**2*auger(p).s*.338
    case 'siphon':return Math.PI*(p.tune!.bore*.0005)**2*(d+h*1.6)
    default:return 0
  }
}

export const initial=(p:Part)=>capacity(p)*(p.tune?.fill??0)*.01

// Coordinates of the opening under a vertical jet, relative to the bench.
export function below(p:Part,x:number,z:number){
  const {length:d,width:w,height:h}=p
  const dx=x-p.pos[0],dz=z-p.pos[2]
  const a=Math.cos(p.yaw),b=Math.sin(p.yaw)
  const u=dx*a-dz*b, v=dx*b+dz*a
  let top:number
  switch(p.kind){
    case 'tank':
      if(Math.abs(u)>d*.5-lip(p)||Math.abs(v)>w*.5-lip(p))return
      top=h
      break
    case 'sponge':case 'drain':
      if(Math.abs(u)>d*.5||Math.abs(v)>w*.5)return
      top=h
      break
    case 'gutter':
      if(Math.abs(u)>d*.5||Math.abs(v)>w*.444)return
      top=.006+h*(.5-u/d)
      break
    case 'stopcock':
      if(Math.hypot(u,v)>d*.465)return
      top=h
      break
    case 'waterwheel':
      if(Math.abs(u)>d*.493||Math.abs(v)>w*.489)return
      top=h+Math.sqrt((d*.5)**2-u*u)
      break
    default:return
  }
  return {x:u,y:p.pos[1]+top,z:v}
}

export function waterLayout(p:Part):BodySpec[]{
  const {length:d,height:h,width:w}=p
  const {base,free,hinge}=rig(p)
  switch(p.kind){
    case 'tank':{
      const t=lip(p),f=tankFloor(p),{r:pipe,cy}=nozzle(p)
      return [base(box('floor',[d,f,w],[0,f*.5,0]),
        ...sides.flatMap(a=>[
          box('wall',[t,h-f,w],[a*(d-t)*.5,(h+f)*.5,0]),
          box('wall',[d-2*t,h-f,t],[0,(h+f)*.5,a*(w-t)*.5]),
        ]),
        disc('spout',2*pipe,d*.202,[d*.591,cy,0],turn(Math.PI*.5)),
        disc('spout',2*pipe,cy-h*.018,[d*.691,(cy+h*.018)*.5,0]))]
    }
    case 'stopcock':return [base(
      // Bounds for placement. The solver uses the actual hollow turning.
      disc('shell',d,h*.454,[0,h*.773,0]),
      disc('tap',d*.36,h*.554,[0,h*.29,0]),
      ...sides.flatMap(a=>[
        box('shoe',[d*.286,h*.072,d*.157],[-d*.108,h*.036,d*.391*a]),
        box('staff',[d*.057,h*.585,d*.055],[-d*.107,h*.361,d*.344*a]),
      ]),
      ...[-2,-1,0,1,2].map(i=>{
        const x=i*.042
        return box('strainer',[d*.012,d*.01,2*d*Math.sqrt(.112**2-x*x)],[d*x,h*.593-.005*d,0])
      }),
      disc('stem',d*.078,d*.341,[0,h*.31,d*.335],face),
      box('grip',[d*.524,d*.093,d*.093],spindle(p),turn(p.tune!.open*Math.PI/200)),
    )]
    case 'gutter':{
      const {pitch,long,y,wall}=channel(p)
      const t=w*.059,a=turn(pitch)
      const lift=(v:number,z:number):V3=>[-v*Math.sin(pitch),y+v*Math.cos(pitch),z]
      return [base(box('bed',[long,t,w],[0,y,0],a),
        ...sides.map(s=>box('kerb',[long,wall,t],lift((wall+t)*.5,s*(w-t)*.5),a)),
        ...sides.map(s=>{
          const x=s*d*.353,high=y-h*x/d-t*.5/Math.cos(pitch)
          return box('shoe',[d*.042,high,w*.971],[x,high*.5,0])
        }))]
    }
    case 'waterwheel':{
      const bottom=h+d*tray.floor,floor=bottom+d*tray.base
      const post=h-d*.071-h*.048
      const seat=paddle.shoulder
      return [base(...sides.flatMap(s=>[
        box('shoe',[d*.456,h*.048,w*.284],[0,h*.024,w*.763*s]),
        box('post',[d*.083,post,w*.14],[0,h*.048+post*.5,w*.763*s]),
        box('journal',[d*.157,d*.142,w*.18],[0,h,w*.763*s]),
        box('lowwall',[d*tray.length,d*.058,w*.048],[d*tray.centre,floor+d*.029,s*w*.556]),
        box('dam',[d*.013,d*.058,w*.318],[d*.6575,floor+d*.029,s*w*.373]),
        box('lip',[d*.028,d*.021,w*.035],[d*.664,floor+d*.0105,s*w*.1965]),
      ]),box('brace',[d*.087,d*.027,w*1.537],[0,bottom-d*.0135,0]),
        box('sump',[d*tray.length,d*tray.base,w*1.16],[d*tray.centre,bottom+d*tray.base*.5,0]),
        box('dam',[d*.013,d*.058,w*1.064],[-d*.4795,floor+d*.029,0]),
        box('spout',[d*.082,d*.036,w*.428],[d*.623,bottom-d*.018,0]),
        box('nose',[d*.014,d*.067,w*.428],[d*.671,floor-d*.0335,0]),
        disc('pin',d*.064,w*1.818,[0,h,w*.009],face)),
        hinge([0,h,0],[
          disc('hub',d*.239,w*1.274,[0,0,0],face),
          ...circle(vanes,a=>{
            const start=paddle.centre-paddle.length*.5,l=d*(seat-start),r=d*(seat+start)*.5
            return box('bucket',[l,d*paddle.thickness,w],[r*Math.cos(a),r*Math.sin(a),0],turn(a))
          }),
          ...circle(vanes,(a,i)=>box(i?'tip':'marker',[d*.031,d*.04,w],
            [(seat+.0155)*d*Math.cos(a),(seat+.0155)*d*Math.sin(a),0],turn(a))),
          ...sides.flatMap(s=>[
            disc('rim',d*.738,.05*w,[0,0,.525*w*s],face),
            ...circle(6,a=>box('spoke',[d*.198,d*.042,w*.05],
              [d*.213*Math.cos(a),d*.213*Math.sin(a),w*.525*s],turn(a))),
          ]),
          box('crank',[d*.428,d*.069,w*.062],[d*.1695,0,w*.949]),
          disc('stud',d*.037,w*.077,[.339*d,0,1.0185*w],face),
        ])]
    }

    case 'cork':return [free([0,h*.5,0],[disc('bark',d,h,[0,0,0])])]
    case 'sponge':{
      const foot=scrubHeight(p)
      return [base(box('foam',[d,h-foot,w],[0,(h+foot)*.5,0]),box('backing',[d,foot,w],[0,foot*.5,0]))]
    }
    case 'siphon':{
      const a=suction(p),b=port(p),{r}=siphonPath(p)
      const at=p.tune!.prime?1.915:2.626
      return [base(disc('inlet',r*2.374,h-a[1],[a[0],(h+a[1])*.5,0]),
        disc('pipe',r*2.374,h-b[1],[b[0],(h+b[1])*.5,0]),
        disc('crest',r*2.532,b[0]-a[0],[0,h,0],turn(Math.PI*.5)),
        disc('stem',r*1.01,r*(at-1.22),[0,h+r*(at+1.22)*.5,0]),
        disc('primer',r*1.726,r*.747,[0,h+r*(at+.3735),0]))]
    }
    case 'drain':{
      const floor=h*grateFloor,high=h-floor,edge=w*grate.rail,bar=h*grate.bottom
      const rail=d*grate.wall,span=w-2*edge
      return [base(box('foot',[d,floor,w],[0,floor*.5,0]),
        ...sides.flatMap(a=>[box('lip',[d,high,edge],[0,(h+floor)*.5,(w-edge)*.5*a]),
          box('side',[rail,high,span],[(d-rail)*.5*a,(h+floor)*.5,0])]),
        ...Array.from({length:grate.count},(_,i)=>box('grate',[d*grate.bar,h-bar,span],
          [d*grate.pitch*(i-5),(h+bar)*.5,0])))]
    }
    case 'wateringcan':{
      const [x]=canAxis(p),[cx,cy]=canCentre(p)
      const r=canRadius(p),size=canHead(p)
      const {grip,back,spout}=canTubes(p)
      const sections=(pipe:V3[],radius:number)=>pipe.slice(1).map((b,i)=>segment('pipe',pipe[i],b,radius,.015))
      return [base(...sides.flatMap(s=>[
        box('post',[d*.065,h,w*.077],[x,h*.5,w*.614*s]),
        box('shoe',[d*.473,h*.05,w*.186],[x-d*.056,h*.025,w*.614*s]),
        disc('spindle',d*.087,w*.524,[x,h,w*.406*s],face),
      ])),hinge([x,h,0],[
        disc('can',2*r,size,[cx-x,cy,0],undefined,.818),
        disc('rose',w*.258,w*.097,[0,w*.026,0],undefined,.032),
        ...sections(spout,w*.059),...sections(grip,r*.089),...sections(back,r*.081),
      ],[-1.475,.142])]
    }
    case 'screw':{
      const {s,hub,axis,orient}=auger(p)
      const [x,y]=suction(p),[u,v]=port(p)
      return [base(disc('sleeve',w,s,hub,orient),
        disc('inlet',w*.721,w*.506,[x,y,0],orient),
        disc('drip',w*.423,w*.413,[u,v+w*.206,0])),
        hinge(hub,[disc('shaft',w*.326,s*1.117,[0,0,0],orient)],undefined,0,axis)]
    }
  }
  throw Error('Missing water part')
}

export const waterHz=15
export const stride=3

export function outlet(parts:Part[],p:Part){
  const [x,y,z]=localPoint(p,port(p))
  let to:Part|undefined,arm=0,offset=0,floor=0
  for(const other of parts){
    if(p.id===other.id)continue
    const where=below(other,x,z)
    if(where && where.y<=y+.0001 && where.y>floor){
      to=other
      arm=where.x
      offset=where.z
      floor=where.y
    }
  }
  return {to,arm,offset,fall:Math.max(.0005,y-floor)}
}

export function inlet(parts:Part[],p:Part){
  const [x,y,z]=localPoint(p,suction(p))
  return parts.find(t=>{
    if(t.kind!=='tank')return false
    const spot=below(t,x,z)
    return spot && y<=spot.y && y>t.pos[1]+tankFloor(t)
  })
}
