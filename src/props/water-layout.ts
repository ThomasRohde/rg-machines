import type { BodySpec,Eyelet,Part,Take,V3 } from '../model.ts'
import { siphonPath,spindle,type PipeStation } from './water-forms.ts'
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
// The volume is calibrated on a 93% bore. A slightly wider liner
// leaves material above and below it without changing that volume.
export function canLiner(p:Part){
  const r=canRadius(p)*.96,h=canHead(p)*(.93/.96)**2
  return {r,h}
}

export const canPipe=(p:Part)=>Math.min(.046*p.width,.077*p.height,
  Math.max(.001,.12*(.632*p.length-canRadius(p))))
export const canEye=(p:Part):V3=>[-p.length*.632,p.height*.375,0]

/** Measured on the centre lines, in the tipping frame. The two
 * tangent returns leave straight landings at both rotary seals. */
export function canTubes(p:Part){
  const [a,eye]=canEye(p),y=canCentre(p)[1],r=canRadius(p),h=canHead(p)
  const gauge=canPipe(p),rear=Math.min(.082*r,.061*h)
  const grip=Math.min(.117*r,.078*h),bar=eye-grip*2.35
  const side=r*.723,post=grip*.555
  const top:V3[]=[[a-side,y+h*.482,0],[a-side,bar,0],[a+side,bar,0],[a+side,y+h*.482,0]]
  const quarter=(x:number,y:number,R:number,start:number,dir:number):PipeStation[]=>
    Array.from({length:13},(_,i)=>{
      const theta=start+dir*i*Math.PI/24
      return [x+R*Math.cos(theta),y+R*Math.sin(theta),-theta-dir*Math.PI/2]
    })
  const elbow=Math.min(r*.264,h*.172),handle=a-1.566*r
  const back:PipeStation[]=[
    [a-r*.977,y+.274*h,-Math.PI],
    ...quarter(handle+elbow,y+.274*h-elbow,elbow,Math.PI/2,1),
    ...quarter(handle+elbow,y-.274*h+elbow,elbow,Math.PI,1),
    [a-r*.977,y-.274*h,0],
  ]
  const gap=-a-r,drop=-y+h*.237,bend=Math.min(drop*.431,gap*.259)
  const pipeX=-gap*.643
  const spout:PipeStation[]=[
    [a+r*.978,-drop,0],
    ...quarter(pipeX-bend,-drop+bend,bend,-Math.PI/2,1),
    ...quarter(pipeX+bend,-bend,bend,Math.PI,-1),
    [-gauge*1.61,0,0],
  ]
  return {grip,bar,top,post,side,back,rear,spout,gauge}
}

/** Submerged volume of a circular cylinder. Integrate the circular
 * segment along the tilted axis. Explicit limits avoid cancellation
 * when a cork is upright or a can is almost on its side. */
export function cylinderFill(r:number,h:number,dy:number,vertical:number){
  const c=Math.min(1,Math.abs(vertical))
  const spread=r*Math.sqrt(1-c*c),rise=c*h*.5,area=Math.PI*r*r
  if(dy<=-rise-spread)return 0
  if(dy>=rise+spread)return h*area
  const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(n,hi))
  if(spread<1e-8)return area*clamp(dy+.5*h,0,h)
  if(c<1e-6){
    const u=clamp(dy/spread,-1,1)
    return h*area*(.5+(Math.asin(u)+u*Math.sqrt(1-u*u))/Math.PI)
  }
  const primitive=(u:number)=>u<=-1?0:u>=1?u:
    u*(.5+Math.asin(u)/Math.PI)+(2+u*u)*Math.sqrt(1-u*u)/(3*Math.PI)
  return area*clamp(spread*(primitive((dy+rise)/spread)-primitive((dy-rise)/spread))/c,0,h)
}

/** Height of the horizontal free surface above the centre of the
 * tipping vessel. The sight glass and the pressure head use one plane. */
export function canLevel(p:Part,fill:number,vertical:number){
  const {r,h}=canLiner(p)
  const reach=r*Math.sqrt(Math.max(0,1-vertical*vertical))+Math.abs(vertical)*h*.5
  if(fill<=0||fill>=1)return fill<=0?-reach:reach
  const volume=fill*Math.PI*r*r*h
  let lo=-reach,hi=reach
  for(let i=0;i<27;i++){
    const y=(lo+hi)*.5
    if(cylinderFill(r,h,y,vertical)<volume)lo=y
    else hi=y
  }
  return (lo+hi)*.5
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
  const {length:d,height:h}=p
  switch(p.kind){
    case 'tank':return [d*.691,.018*h,0]
    case 'stopcock':return [0,.013*h,0]
    case 'waterwheel':return [d*.676,h-d*.647,0]
    case 'gutter':return [d*.506,.006,0]
    case 'sponge':return [d*.526,h*.095,0]
    case 'siphon':return [d*.46,h*.049,0]
    case 'wateringcan':return [d*.314,h-3.2*canPipe(p),0]
    case 'screw':return auger(p).tap
    default:return [0,0,0]
  }
}

export function suction(p:Part):V3 {
  return p.kind==='siphon'?[-p.length*.46,p.height*p.tune!.depth*.01,0]:
    [-p.length*.45,flute(p),0]
}

/** Keep the intake at its calibrated depth. The barrel bears on its
 * lower ring even when a short, wide auger is laid almost flat. */
export function auger(p:Part){
  const [x,y]=suction(p),h=p.height,d=-2*x,s=Math.hypot(d,h),w=p.width
  const alpha=Math.atan2(h,d),c=d/s,a=h/s
  const floor=(.525*c+.075*a)*w+.00012
  const rise=Math.max(y,floor),hub:V3=[0,rise+h*.5,0],axis:V3=[c,a,0]
  const orient=turn(alpha-Math.PI*.5)
  // Place the tap on the underside of the delivery collar. The bend
  // ends vertically, clear of the glass even on a steep installation.
  const bend=.156*w
  const elbow=.613*w+bend*Math.tan(alpha*.5)
  // A low shaft still needs room for the elbow and a straight
  // socket above the mounting surface. Measure on the lower of
  // the two recorded seats so a legacy tap also clears the bench.
  const corner=bend*Math.tan(alpha*.5)
  const retreat=Math.min(elbow*a/c,.27*s,(h+y-elbow*c-corner-.158*w)/a)
  const head=s*.5-retreat
  const tapX=-x+elbow*a-retreat*c
  const tapY=h+rise-elbow*c-retreat*a
  const tap:V3=[tapX,Math.max(tapY-corner-.198*w,rise-y+.03*w),0]
  const top=head-.108*w,base=-s*.5+.102*w
  const pitch=(top-base)/3
  const plate=Math.min(.034*w,.035*pitch)
  const sleeve=(along:number,out=0,z=0):V3=>[c*along+a*out,hub[1]+a*along-c*out,z]
  const line:PipeStation[]=[...Array.from({length:13},(_,j):PipeStation=>{
    const f=alpha*(1-j/12)
    return [tapX-bend*(1-Math.cos(f)),tapY-corner+bend*Math.sin(f),Math.PI*.5-f]
  }),[tapX,tap[1],Math.PI*.5]]
  const start=sleeve(head,.464*w)
  line.unshift([start[0],start[1],Math.PI*.5-alpha])
  return {s,alpha,hub,axis,orient,tap,head,base,top,pitch,plate,sleeve,line,rise}
}

/** The original screw used the nominal intake height as its axis.
 * Recognise only the former initial Y, in the same Float32 tolerance
 * as the rest of the pose. Prefer the closer fit on very small lifts. */
export function screwOffset(p:Part,recordedY:number){
  if(p.kind!=='screw')return 0
  const old=p.pos[1]+flute(p)+p.height*.5
  const delta=flute(p)-auger(p).rise
  const error=Math.abs(recordedY-old)
  return error<.00001+Math.abs(old)*1e-7&&error<Math.abs(recordedY-old+delta)?delta:0
}

export function screwSeat(p:Part,take?:Take){
  if(!take||p.kind!=='screw')return 0
  const index=take.keys.indexOf(p.id+':0')
  return index<0?0:screwOffset(p,take.samples[index*7+1])
}

export function seatedSource(p:Part,take:Take):Part{
  const offset=screwSeat(p,take)
  return offset?{...p,pos:localPoint(p,[0,offset,0])}:p
}

export function screwStand(p:Part,offset=0){
  const w=p.width,{sleeve,s}=auger(p),[x,h]=sleeve(s*.5)
  return sides.flatMap(a=>[
    box('foot',[.757*w,.085*w,.216*w],[x,.0425*w-offset,a*w*.621]),
    box('upright',[.116*w,h+offset,.105*w],[x,(h-offset)*.5,a*w*.621]),
    disc('bolt',.126*w,.264*w,[x,h,a*w*.555],face),
  ])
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

export function waterLayout(p:Part,standOffset=0):BodySpec[]{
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
      const {grip,top,post,back,rear,spout,gauge}=canTubes(p)
      // One mass share per tube. Subdivision of the return bends
      // must not change the balance of a cable-driven pour.
      const sections=(pipe:PipeStation[],radius:number,mass:number)=>{
        const bent=pipe.filter((_,i)=>!i||i===pipe.length-1||((i-1)%4===0&&i<14)||(i>=14&&(i-14)%4===0))
        const v=([x,y]:PipeStation):V3=>[x,y,0]
        const len=(i:number)=>Math.hypot(bent[i][0]-bent[i+1][0],bent[i][1]-bent[i+1][1])
        const total=bent.slice(1).reduce((a,_,i)=>a+len(i),0)
        return bent.slice(1).map((b,i)=>segment('pipe',v(bent[i]),v(b),radius,len(i)*mass/total))
      }
      return [base(...sides.flatMap(s=>[
        box('post',[d*.065,h,w*.077],[x,h*.5,w*.614*s]),
        box('shoe',[d*.473,h*.05,w*.186],[x-d*.056,h*.025,w*.614*s]),
        disc('spindle',w*.098,w*.569,[x,h,w*.384*s],face),
      ]),disc('rose',gauge*2.86,1.56*gauge,[x,h-2.44*gauge,0]),
        disc('union',gauge*4,gauge*4.8,[x,h,0],face)),
      hinge([x,h,0],[
        disc('can',2*r,size,[cx-x,cy,0],undefined,.818),
        segment('collar',top[0],top[1],post,.012),
        segment('grip',top[1],top[2],grip,.052),
        segment('collar',top[2],top[3],post,.012),
        disc('eye',grip*1.63,grip*1.33,canEye(p),face,.007),
        ...sections(spout,gauge,.054),...sections(back,rear,.045),
      ],[-1.475,.142])]
    }
    case 'screw':{
      const {s,hub,axis,orient,head,sleeve,line}=auger(p)
      const blade=(v:number):V3=>[v*axis[0],v*axis[1],0]
      const end=(pos:PipeStation):V3=>[pos[0],pos[1],0]
      const band=(l:number,t:number)=>disc('brace',w*1.04,t,sleeve(l),orient)
      return [base(disc('sleeve',w,s,hub,orient),
        band(-s*.5,.135*w),band(head,.147*w),band(.5*s,.118*w),
        disc('bearing',.804*w,.131*w,sleeve(.5*s+.117*w),orient),
        ...line.slice(1).map((b,i)=>segment('drip',end(line[i]),end(b),.105*w)),
        ...screwStand(p,standOffset)),
        hinge(hub,[
          disc('shaft',w*.326,s+.213*w,blade(.104*w),orient),
          disc('knob',.646*w,.124*w,blade(.5*s+.252*w),orient,0),
        ],undefined,0,axis)]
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
