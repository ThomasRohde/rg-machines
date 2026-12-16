import type { BodySpec,Part,Take } from '../model.ts'
import type { Group } from 'three/webgpu'
import { face,rotateX,sides,yaw } from '../props/rig.ts'
import { auger,capacity,ml,screwSeat,screwStand,waterHz } from '../props/water-layout.ts'
import { plumbing } from '../props/water-forms.ts'
import { reading } from '../props/water-recording.ts'
import { Turning } from '../props/turning.ts'
import type { Build } from './craft.ts'
import { layer } from './detail.ts'
import { inlaid } from './joinery.ts'
import { finishTurning } from './turning.ts'
import { sheet } from './water-pool.ts'

const pi=Math.PI,tau=2*pi
const clamp=(x:number,l:number,h:number)=>Math.min(h,Math.max(l,x))

/** One continuous three-turn winding. The stamped plate has a rolled
 * outside edge and a root let into the shaft. Separate the two sides
 * even on the shortest pitch and close the leading and trailing ends. */
export function flight(p:Part){
  const w=p.width,{base,pitch,plate}=auger(p)
  const s=new Turning(384),half=plate*.5
  const root=.158*w,outer=.469*w
  const path=[
    [root,-half],[root+.013*w,-half],[outer-.029*w,-half],
    [outer-.63*half,-half],[outer-.18*half,-.76*half],[outer,-.28*half],
    [outer,.28*half],[outer-.18*half,.76*half],[outer-.63*half,half],
    [outer-.029*w,half],[root+.013*w,half],[root,half],
  ]
  let last:number[]=[]
  for(let i=0;i<=s.steps;i++){
    const u=i/s.steps,theta=-3*u*tau,y=base+u*3*pitch
    const row=path.map(([r,dy])=>s.point([r*Math.sin(theta),y+dy,r*Math.cos(theta)],u,r/w))
    if(i)s.strip(last,row,p.material)
    if(i===0||i===s.steps){
      const o=s.point([w*.36*Math.sin(theta),y,w*.36*Math.cos(theta)])
      for(let j=0;j<row.length;j++){
        const a=row[j],b=row[(j+1)%row.length]
        if(i)s.triangle(a,b,o,'spunGold')
        else s.triangle(b,a,o,'spunGold')
      }
    }
    last=row
  }
  return s
}

function winding(b:Build,p:Part){
  const w=p.width,{s}=auger(p)
  const y=s*.5
  b.cylinder(.163*w,s+.252*w,[0,.126*w,0],'bronze',80)
  finishTurning(b,flight(p))
  b.at([0,y+.254*w,0],undefined,()=>{
    b.turn([[0,-.061*w],[w*.303,-.061*w],[w*.323,-.049*w],[w*.323,.039*w],
      [w*.306,.058*w],[w*.237,.058*w],[w*.23,.041*w],[0,.041*w]],'spunGold',80)
    for(let i=0;i<24;i++)b.at([0,0,0],yaw(i*tau/24),()=>{
      b.box([.023*w,.077*w,.028*w],[0,-.005*w,.32*w],'brassRim',.008*w,1)
    })
    b.cylinder(.233*w,.011*w,[0,.047*w,0],'teal',64)
    b.box([.063*w,.022*w,.125*w],[0,.06*w,.174*w],'scarlet',.009*w)
    b.screw([0,.053*w,0],w*.124,undefined,'steel')
  })
}

/** Sealed viewing barrel. Run the outside up the incline and the
 * inner wall back down it. Lands on either side take the gaskets. */
function barrel(b:Build,p:Part){
  const w=p.width,m=p.material,{s,head}=auger(p)
  const lo=-s*.5,hi=s*.5
  const low=lo+.067*w,end=head-.074*w
  b.turn([[.479*w,low],[.497*w,low],[.5*w,low+.003*w],[.5*w,end-.003*w],
    [.497*w,end],[.479*w,end],[.479*w,low]],'tubeGlass',112)
  // Open annular pickup around a bearing supported by three spokes.
  b.at([0,lo,0],undefined,()=>{
    b.turn([[.418*w,-.069*w],[.492*w,-.069*w],[.52*w,-.048*w],
      [.52*w,.047*w],[.502*w,.067*w],[.472*w,.067*w],[.418*w,-.069*w]],m,96)
    b.cylinder(.217*w,.087*w,[0,-.002*w,0],'bronze',64)
    b.screw([0,-.046*w,0],.139*w,rotateX(pi),'steel')
    for(let i=0;i<3;i++)b.at([0,0,0],yaw(i*tau/3),()=>{
      b.box([.057*w,.056*w,.268*w],[0,0,.331*w],m,w*.014)
    })
  })
  // The head is a stationary manifold. Its centre hole runs all
  // the way through to the winding knob.
  b.turn([[w*.178,end],[.501*w,end],[.52*w,end+.022*w],[.52*w,head+.062*w],
    [.488*w,head+.074*w],[.484*w,hi+.033*w],[.47*w,hi+.064*w],[.362*w,hi+.064*w],
    [.176*w,hi+.064*w],[.178*w,end]],m,96)
  b.turn([[.178*w,hi+.064*w],[.398*w,hi+.064*w],[.403*w,hi+.075*w],
    [.403*w,hi+.155*w],[.384*w,hi+.178*w],[.178*w,hi+.178*w],[.178*w,hi+.064*w]],'teal',88)
  for(const a of sides){
    const high=a<0?low:end
    b.turn([[w*.499,high-.015*w],[.518*w,high-.015*w],[w*.518,high+.015*w],
      [.499*w,high+.015*w],[.499*w,high-.015*w]],'bronze',96)
  }
  for(let i=0;i<6;i++)b.at([0,hi,0],yaw(i*tau/6),()=>{
    b.screw([0,.065*w,.436*w],.029*w,undefined,'bronze')
  })
}

export function spiral(b:Build,p:Part,body:BodySpec){
  const w=p.width,{hub,orient,line,tap}=auger(p)
  if(body.motion!=='fixed')return b.at([0,0,0],orient,()=>winding(b,p))
  b.at(hub,orient,()=>barrel(b,p))
  finishTurning(b,plumbing(line,.105*w,.079*w,'spunGold','bronze'))
  b.at(tap,undefined,()=>{
    b.turn([[.079*w,.002*w],[.079*w,-.006*w],[.118*w,-.006*w],[.133*w,.01*w],
      [.133*w,.049*w],[.115*w,.062*w],[.104*w,.062*w]],p.material,64)
  })
}

// The table contact is fixed even for takes with a lower bearing.
// Fit the two posts once on a seat change, without streaming a new
// mesh per exposure or changing the recorded spindle.
function pedestal(g:Group,p:Part,offset:number){
  const stock=layer(g,b=>{
    const w=p.width
    for(const {pos,size,tag} of screwStand(p,offset)){
      if(tag==='foot')inlaid(b,size,pos,'walnut',.018*w,{top:plate=>{
        for(const a of sides)plate.screw(a*.256*w,0,.051*w,'brass')
      }},3)
      if(tag==='upright')b.box(size,pos,'walnut',w*.018)
      if(tag==='bolt'){
        b.at(pos,face,()=>b.cylinder(.063*w,.264*w,[0,0,0],'bronze',56))
        const [x,y,z]=pos,a=Math.sign(z)
        b.screw([x,y,.686*w*a],.09*w,rotateX(a*pi*.5),p.material)
      }
    }
  })
  for(const mesh of stock.children)mesh.userData.rigid=true
  return stock
}

type Span={from:number,to:number}

/** The saved shaft supplies the travel, including stalls. The water
 * trace supplies the charge. Integrate the measured intake (change
 * in storage plus discharge) in turns, so an air gap between two
 * draws travels with the winding and survives a seek. */
export function transport(take:Take,p:Part){
  const k=take.keys.indexOf(p.id+':0'),stride=7*take.keys.length
  const samples=take.samples,[x,y]=auger(p).axis
  const c=Math.cos(p.yaw*.5),h=Math.sin(p.yaw*.5)
  const turns=new Float64Array(Math.round(take.duration*take.fps)+1)
  const forward=new Float64Array(turns.length)
  if(k>=0)for(let i=0,j=k*7+3;i<turns.length;i++,j+=stride){
    const sine=x*(c*samples[j]-h*samples[j+2])+y*(c*samples[j+1]-h*samples[j+3])
    const cosine=c*samples[j+3]+h*samples[j+1]
    const phase=Math.atan2(sine,cosine)/pi
    const prev=turns[i-1]??0
    const delta=phase-prev-Math.round(phase-prev)
    turns[i]=prev+delta
    forward[i]=(forward[i-1]??0)+Math.max(0,delta)
  }
  const at=(t:number,a=forward)=>{
    const f=clamp(t*take.fps,0,a.length-1),i=Math.floor(f)
    return a[i]+((a[i+1]??a[i])-a[i])*(f-i)
  }
  const spans:Span[]=[],factor=ml/(waterHz*capacity(p))
  let peak=0,start=0,last=0
  for(let i=1;i<=take.duration*waterHz+1e-6;i++){
    const t=i/waterHz,level=reading(take,p.id,t)
    const received=level-last+factor*reading(take,p.id,t,1)
    // Quantisation of two level samples and the rounded mL/s
    // discharge can otherwise create a new pocket after the supply
    // has dropped below the intake.
    const empty=level<=last&&received<=.0001+factor*.5+1e-10
    last=level
    if(empty)continue
    const from=at((i-1)/waterHz),to=at(t)
    const previous=spans.at(-1)
    // The outlet is quantised in 24ths of a turn. Within that
    // tolerance this is the same continuously supplied flight.
    if(previous&&from-previous.to<1/24)previous.to=to
    else spans.push({from,to})
    while(start<spans.length&&spans[start].to<from-3)start++
    peak=Math.max(peak,spans.length-start)
  }
  return {count:peak?3+2*peak:0,frame(t:number){
    const phase=at(t,turns),q=at(t)
    const held=3*reading(take,p.id,t)
    if(!held)return {phase,wet:[]}
    const wet:Span[]=[]
    for(const s of spans){
      if(s.from>=q)break
      if(s.to<=q-3)continue
      wet.push({from:Math.max(0,q-s.to),to:Math.min(3,q-s.from)})
    }
    wet.reverse()
    // Preserve the measured charge right down to the last partial
    // pocket. A 15 Hz sample can straddle the start or end of a draw.
    if(!wet.length&&peak)wet.push({from:Math.min(3-held,Math.max(0,q-held)),to:Math.max(held,Math.min(3,q))})
    let excess=wet.reduce((a,b)=>a+b.to-b.from,0)-held
    for(let i=0;i<wet.length&&excess>0;i++){
      const s=wet[i]
      if(s.from<=0)continue
      const used=Math.min(excess,s.to-s.from)
      s.from+=used
      excess-=used
    }
    for(let i=wet.length-1;i>=0;i--){
      const s=wet[i],n=wet[i+1]
      const shift=clamp(excess,s.to-(n?.from??3),s.to-s.from)
      s.to-=shift
      excess-=shift
    }
    if(excess<0&&wet.length){
      for(let i=0;i<wet.length;i++){
        const s=wet[i],before=wet[i-1]?.to??0
        const shift=Math.min(s.from-before,-excess)
        s.from-=shift
        excess+=shift
      }
    }
    return {phase,wet}
  }}
}

const radial=8,angles=64
type Pocket=ReturnType<typeof sheet>

/** Fill a section of the helical chamber up to a horizontal plane.
 * At a given polar angle the two flights bound a column parallel to
 * the axle. Its intersection with the level is linear in radius.
 * Integrate those columns to recover the head for the saved charge. */
function filling(p:Part){
  const w=p.width,{pitch,plate,base,alpha}=auger(p)
  const inner=w*.17,outer=w*.464,span=outer-inner
  const pad=.5*plate/pitch+.007
  const ratio=capacity(p)/(3*pi*(outer**2-inner**2)*pitch*(1-2*pad))
  const slope=1/(pitch*Math.tan(alpha))
  const columns=new Float64Array(angles*radial*3)
  function fill(pool:Pocket,from:number,to:number,a:number,b:number,left:number,right:number){
    let total=0,k=0
    for(let j=0;j<angles;j++){
      const angle=left+(right-left)*(j+.5)/angles
      const u=clamp(a+angle/tau,from,to),v=clamp(b+angle/tau,from,to)
      const gradient=slope*Math.cos(angle)
      for(let i=0;i<radial;i++){
        const r=inner+span*(i+.5)/radial
        columns[k++]=u-gradient*r
        columns[k++]=v-u
        columns[k++]=r
        total+=(v-u)*r
      }
    }
    // Each flat strip encloses a chord instead of a circular sector.
    // Correct that area before solving for the horizontal level.
    const arc=(right-left)/angles
    const charge=total*ratio*arc/Math.sin(arc)
    let low=from-outer*slope,high=to+outer*slope
    for(let step=0;step<18;step++){
      const mid=(low+high)*.5
      let held=0
      for(let n=0;n<k;n+=3)
        held+=clamp(mid-columns[n],0,columns[n+1])*columns[n+2]
      if(held<charge)low=mid
      else high=mid
    }
    const level=(low+high)*.5
    for(let j=0;j<=angles;j++){
      const angle=left+(right-left)*j/angles,c=Math.cos(angle),s=Math.sin(angle)
      const u=clamp(a+angle/tau,from,to),v=clamp(b+angle/tau,from,to)
      const gradient=c*slope
      // At the shoreline collapse each dry row to a single edge.
      // Two coincident dry faces would turn into a second glass sheet.
      let r0=inner,r1=outer
      if(Math.abs(gradient)<1e-12){
        if(u>level)r0=r1
      }else if(gradient>0)r0=clamp((u-level)/gradient,inner,outer)
      else r1=clamp((u-level)/gradient,inner,outer)
      for(let i=0;i<=radial;i++){
        const r=r0+(r1-r0)*i/radial
        const height=clamp(level+r*gradient,u,v)
        pool.set(i,j,r*c,base+pitch*u,base+pitch*height,r*s)
      }
    }
    pool.finish(true)
  }
  return {pad,fill}
}

export function raising(g:Group,p:Part){
  const {hub,orient}=auger(p)
  const pockets:Pocket[]=[]
  const {pad,fill}=filling(p)
  let record:Take|undefined,progress:ReturnType<typeof transport>|undefined
  let shift=0
  const standard=pedestal(g,p,0)
  let older:Group|undefined
  return (part:Part,take:Take|undefined,t:number)=>{
    if(record!==take){
      record=take
      progress=take?transport(take,part):undefined
      const offset=screwSeat(part,take)
      if(shift!==offset){
        shift=offset
        if(shift){
          standard.removeFromParent()
          if(!older)older=pedestal(g,p,shift)
          else g.add(older)
        }else{
          older?.removeFromParent()
          g.add(standard)
        }
      }
      while(pockets.length<(progress?.count??0)){
        const pool=sheet(g,'water',radial,angles)
        pool.group.position.set(...hub)
        pool.group.quaternion.fromArray(orient)
        pockets.push(pool)
      }
    }
    g.position.y=part.pos[1]+shift
    let used=0
    if(progress){
      const {phase,wet}=progress.frame(t)
      for(const {from,to} of wet){
        if(to-from<1e-7)continue
        // At angle theta from the bottom of the bore the back of
        // the next flight is exactly one pitch ahead of this one.
        for(let i=Math.floor(from-phase)-1;i<=Math.ceil(to-phase)+1;i++){
          const a=phase+i-.25+pad,b=phase+i+.75-pad
          const left=Math.max(-pi,tau*(from-b)),right=Math.min(pi,tau*(to-a))
          if(right-left<1e-6)continue
          fill(pockets[used++],from,to,a,b,left,right)
        }
      }
    }
    for(let i=used;i<pockets.length;i++)pockets[i].finish(false)
  }
}
