import * as T from 'three/webgpu'
import type { BodySpec, Part, V3 } from '../model.ts'
import { face, sides, turn, yaw } from '../props/rig.ts'
import { wheel, springTop, pegPivot, carriage, fixedPath, looseCable, ringHeight, peakForce } from '../props/wire-layout.ts'
import { line } from '../props/cables.ts'
import { Build, front } from './craft.ts'
import { drive, layer, ring, solid, stock, strand, tube } from './detail.ts'
import { ribbonEnds } from './wish.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)

/** Raised numeral strokes for small workshop scales. The three significant
 * positions use the authored full-scale value, rounded to the visible precision. */
function reading(b:Build,value:number,x:number,y:number,z:number,l:number){
  const marks=['abcefg','cf','acdeg','acdfg','bcdf','abdfg','abdefg','acf','abcdefg','abcdfg']
  const text=String(Number(value.toFixed(value>=10?1:2)))
  const w=Math.min(l*.034,l*.137/text.length),d=w*.153
  const lines=[[0,1],[ -.43,.5],[.43,.5],[0,0],[-.43,-.5],[.43,-.5],[0,-1]]
  let u=x-(text.length-1)*w*.67
  for(const digit of text){
    if(digit==='.')b.box([d*1.52,d*1.52,d],[u,y-w,z],'ink',0)
    else for(const stroke of marks[Number(digit)]){
      const [a,c]=lines[stroke.charCodeAt(0)-97]
      b.box([a?d:w,a?w:d,d],[u+w*a,y+w*c,z],'ink',0)
    }
    u+=w*1.34
  }
}

function sheave(b:Build,p:Part,drum=false){
  const r=wheel(p),w=p.width
  const shade=p.material==='red'?'scarlet':p.material
  b.at([0,0,0],front,()=>{
    b.cylinder(r*.946,w*(drum?.544:.153),[0,0,0],drum?'cord':'ebony')
    for(const a of sides){
      const offset=a*w*(drum?.261:.103)
      b.cylinder(r*1.155,w*.048,[0,offset,0],shade)
      b.cylinder(r*.845,w*.053,[0,offset,0],'bronze')
      b.cylinder(r*.359,w*.084,[0,offset,0],shade)
      for(let i=0;i<6;i++)b.at([0,offset,0],yaw(i*pi/3),()=>{
        b.box([r*.161,w*.072,r*.582],[0,0,r*.559],shade,r*.021)
      })
    }
    if(drum) for(let i=0;i<8;i++)ring(b,[0,w*(i-3.5)*.056,0],r*.978,w*.025,'linen',front)
    b.cylinder(r*.214,w*(drum?.672:.395),[0,0,0],'brass')
  })
  b.screw([0,0,w*(drum?.336:.196)],r*.141,front,'steel')
  b.screw([r*.67,0,w*(drum?.296:.14)],r*.083,front,'brassRim')
}

export function drawWire(b:Build,p:Part,body:BodySpec) {
  const {length:l,width:w,height:h,material:m}=p
  const fixed=body.motion==='fixed'
  switch(p.kind){
    case 'cord':break
    case 'pulley':case 'drum':case 'tackle': {
      if(!fixed){sheave(b,p,true);break}
      stock(b,p,body,{post:'maple',foot:'walnut',wheel:false,axle:'brass',carrier:'walnut',tie:'bronze'})
      const x=p.kind==='tackle'?1.5*wheel(p):0
      for(const y of [.088,.92]) b.box([.264*w,.119*w,.253*w],[x,y*h,-.93*w],'brass',.011*w)
      for(const a of sides) b.screw([x+a*w*.342,w*.13,-w*.892],w*.043)
      if(p.kind==='tackle')ring(b,[wheel(p)*3,h,0],.083*w,.021*w,'brassRim',front)
      break
    }
    case 'basket':{
      const d=Math.min(l,w,h)*.081
      stock(b,p,body,{slats:false,end:false,handle:'walnut',strap:'brass'})
      for(const a of sides) {
        for(let i=0;i<7;i++)
          b.box([l*.14,h-d,d],[(i-3)*l/7,d*.5,a*(w-d)*.5],m,d*.22)
        for(let i=0;i<5;i++)
          b.box([d,h-d,(w-2*d)*.196],[a*(l-d)*.5,d*.5,(i-2)*(w-2*d)/5],m,d*.17)
        for(const y of [-.36,.41]){
          b.box([l+d*.23,d*.98,d*.38],[0,y*h,a*(w*.5+d*.13)],'bronze')
          b.box([d*.38,d*.98,w+d*.26],[a*(l*.5+d*.1),y*h,0],'bronze')
          for(const k of sides)b.screw([k*l*.432,y*h,a*(w*.5+d*.27)],d*.338,a>0?front:[-.707107,0,0,.707107])
        }
      }
      tube(b,[[-d,h*1.22,0],[d,h*1.22,0]],d*.815,'brass',6)
      break
    }
    case 'measure':
      if(fixed){
        b.box([h*1.1,h,w],[0,h*.5,0],m==='red'?'scarlet':'sunflower',Math.min(h*.252,w*.45),5)
        b.box([h*1.116,h*.18,w*.942],[0,h*.115,0],'rubber',h*.054)
        b.box([h*.312,h*.157,w*.42],[h*.29,h*.933,0],'ebony',h*.038)
        b.at([0,h*.515,w*.486],face,()=>{
          b.cylinder(h*.345,w*.103,[0,0,0],'rubber')
          b.cylinder(h*.25,w*.117,[0,0,0],'sunflower')
          for(let i=-1;i<=1;i++)b.box([h*.042,w*.133,h*(i?.133:.234)],[i*h*.097,0,0],'ink',0)
        })
      }else {
        stock(b,p,body,{stop:'steel'})
        b.screw([0,0,w*.319],w*.069,front)
      }
      break
    case 'trampoline':{
      if(fixed){
        stock(b,p,body,{leg:'walnut'})
        ring(b,[0,h,0],l*.548,l*.035,m==='red'?'scarlet':'maple',front)
        for(const s of body.shapes)b.cylinder(l*.041,h*.103,[s.pos[0],h*.052,s.pos[2]],'rubber')
      }else{
        solid(b,body.shapes[0],'ink')
        ring(b,[0,l*.013,0],l*.463,l*.009,'linen',front)
        ring(b,[0,l*.013,0],l*.148,l*.008,'sunflower',front)
        b.cylinder(l*.047,l*.005,[0,l*.013,0],'sunflower')
      }
      break
    }
    case 'spring':{
      const d=body.shapes[0]
      solid(b,d,m==='steel'?'steel':'scarlet')
      ring(b,[0,d.pos[1],0],l*.483,Math.min(h*.036,l*.039),'bronze',front)
      if(!fixed)b.cylinder(l*.404,h*.025,[0,h*.041,0],'rubber')
      break
    }
    case 'springscale':
      if(fixed){
        stock(b,p,body,{tube:'steel',dial:m==='red'?'scarlet':'brass'})
        b.at([0,h-l*.57,l*.267],face,()=>{
          b.cylinder(l*.455,l*.024,[0,0,0],'parchment')
          for(let i=0;i<=24;i++)b.at([0,0,0],yaw((i/24-.5)*pi*1.5+pi),()=>{
            b.box([l*(i%4?.009:.027),l*.009,l*(i%4?.037:.081)],[0,l*.015,l*.389],i>19?'scarlet':'ink',0)
          })
        })
        ring(b,[0,h-l*.57,l*.281],l*.465,l*.024,'bronze')
        for(const a of [-1,0,1]){
          const x=l*a*.199,y=h-l*.57+(a?-.186:.255)*l
          reading(b,(a+1)*peakForce(p)*.5,x,y,l*.284,l)
        }
        for(const a of sides)b.box([l*.007,l*.063,l*.006],[l*.021*a,h-l*.704,l*.284],'ink',0)
        b.at([0,h-l*.704,l*.284],turn(.61),()=>b.box([l*.007,l*.072,l*.006],[0,0,0],'ink',0))
        ring(b,[0,h+l*.039,0],l*.116,l*.021,'steel')
      }else{
        solid(b,body.shapes[0],'brass')
        ring(b,[0,0,0],l*.112,l*.03,'steel')
      }
      break
    case 'doorstop':
      if(fixed){
        stock(b,p,body,{socket:'bronze'})
        for(const side of sides)b.screw([side*l*.33,pegPivot(p),0],l*.083)
      }else{
        solid(b,body.shapes[1],'rubber')
        b.cylinder(l*.232,l*.113,[0,h-pegPivot(p)-l*.156,0],'ivory')
      }
      break
  }
}

/** Fit the sampled centreline to the paid length. The previous sine bow
 * shortened a slack cord and snapped sideways near vertical. Open the two
 * legs of a deep loop, and let excess cord spread across the bench. No
 * dependence on the previous frame, even when starting halfway through. */
const divisions=48
export function cableCurve(){
  const path=Array.from({length:divisions+1},()=>vec())
  const across=vec(),along=vec()
  return (a:T.Vector3,b:T.Vector3,extra:number,sign:number,floor:number)=>{
    const d=a.distanceTo(b),total=d+extra
    const horizontal=Math.hypot(b.x-a.x,b.z-a.z)
    along.set(b.x-a.x,0,b.z-a.z)
    if(horizontal<1e-8)along.set(1,0,0)
    else along.divideScalar(horizontal)
    across.set(-along.z*sign,0,along.x*sign)
    const deep=Math.max(0,1-3*horizontal/Math.max(1e-7,total))
    const sample=(height:number)=>{
      let length=0
      for(let i=0;i<=divisions;i++){
        const u=i/divisions,v=path[i].lerpVectors(a,b,u)
        if(i && i<divisions){
          const sag=height*Math.sin(pi*u)
          const drop=Math.min(sag,Math.max(0,v.y-floor))
          v.y-=drop
          // The floor is local to this part. Keep all remaining length
          // in the plane of the table instead of clipping it off.
          v.addScaledVector(across,sag-drop)
          v.addScaledVector(along,-deep*sag*.35*Math.cos(pi*u))
        }
        if(i)length+=v.distanceTo(path[i-1])
      }
      return length
    }
    let lo=0,hi=total
    if(extra>1e-8)for(let i=0;i<19;i++){
      const mid=(lo+hi)/2
      if(sample(mid)<total)lo=mid
      else hi=mid
    }
    sample(extra>1e-8?(lo+hi)/2:0)
    return path
  }
}

function rope(g:T.Group,shade:Surface,r:number) {
  const update=strand(g,shade,divisions,12)
  const curve=cableCurve()
  return (a:T.Vector3,b:T.Vector3,extra:number,sign=1)=>{
    const path=curve(a,b,extra,sign,r-g.position.y)
    update(r,(v,u)=>v.copy(path[Math.round(u*divisions)]))
    return path
  }
}

function rigLines(g:T.Group,p:Part) {
  const {height:h,width:w,material:m}=p
  if(p.kind==='cord'){
    const line=rope(g,m==='red'?'scarlet':'cord',w*.5)
    const cap=Math.min(1.82*w,p.length*.208)
    const ends=sides.map(()=>layer(g,b=>{
      b.cylinder(w*.694,cap,[0,cap*.345,0],'brass',28)
      for(const f of [.06,.65])b.cylinder(w*.737,cap*.106,[0,cap*f,0],'bronze',28)
      b.cylinder(w*.61,cap*.145,[0,cap*.871,0],'brassRim',28)
    }))
    const up=vec(0,1,0)
    drive(g,p,(part,groups)=>{
      const [a,b]=ribbonEnds(g,groups,part)
      if(!part.ends?.[0])a.y=w*.745
      if(!part.ends?.[1])b.y=w*.745
      const path=line(a,b,Math.max(0,p.length-a.distanceTo(b)))
      ends.forEach((sleeve,i)=>{
        sleeve.position.copy(i?b:a)
        const tangent=vec().subVectors(path[i?divisions-1:1],sleeve.position)
        sleeve.quaternion.setFromUnitVectors(up,tangent.lengthSq()?tangent.normalize():up)
      })
    })
    return
  }
  const r=wheel(p),drum=p.kind==='drum',tackle=p.kind==='tackle'
  const first=rope(g,'scarlet',w*.024)
  const second=drum?null:rope(g,'scarlet',w*.024)
  const third=tackle?rope(g,'scarlet',w*.024):null
  const head=drum?null:layer(g,b=>sheave(b,p))
  if(head)head.position.y=h
  if(!drum)layer(g,b=>tube(b,Array.from({length:29},(_,i)=>
    [r*Math.cos(pi*i/28),h+r*Math.sin(pi*i/28),0] as V3),w*.024,'scarlet',32))
  const lower=tackle?layer(g,b=>sheave(b,p)):null
  const link=tackle?layer(g,b=>{
    b.box([r*.148,1.35*r,w*.07],[0,r*.675,w*.18],'bronze')
    ring(b,[0,0,w*.098],r*.165,r*.052,'steel',front)
    tube(b,Array.from({length:29},(_,i)=>[r*Math.cos(pi*i/28),r*(1.35-Math.sin(pi*i/28)),0] as V3),
      w*.024,'scarlet',32)
  }):null
  const loose=[vec(...looseCable(p,0)),vec(...looseCable(p,1))]
  const start=vec(-r,h),other=vec(r,h),fixed=vec(r*3,h)
  const initial=new Map<string,number>()
  drive(g,p,(part,groups,take,t)=>{
    const [a,b]=ribbonEnds(g,groups,part)
    if(!part.ends![0]||!groups.size)a.copy(loose[0])
    if(!part.ends![1]||!groups.size)b.copy(loose[1])
    const paid=a.distanceTo(start)
    if(drum){
      // Accumulate turns from the recording so rewind and direct seek agree.
      const k=take?.keys.indexOf(part.id+':0')??-1
      let angle=0
      if(take && k>=0) {
        const c=Math.cos(part.yaw*.5),s=Math.sin(part.yaw*.5)
        for(let i=0;i<=Math.min(Math.round(take.fps*t),take.samples.length/(take.keys.length*7)-1);i++){
          const j=(i*take.keys.length+k)*7+3,q=take.samples
          const a=2*Math.atan2(q[j+2]*c+q[j]*s,q[j+3]*c+q[j+1]*s)
          angle+=Math.atan2(Math.sin(a-angle),Math.cos(a-angle))
        }
      }
      first(start,a,Math.max(0,p.length+r*angle-paid),-1)
      return
    }
    const key=part.id
    if(!take||!initial.has(key))initial.set(key,paid)
    head!.rotation.z=(paid-initial.get(key)!)/r
    if(tackle){
      link!.position.copy(b)
      b.y+=1.35*r
      lower!.position.copy(b)
      lower!.rotation.z=-head!.rotation.z*.5
      b.x-=r
    }
    const n=tackle?2:1,slack=Math.max(0,p.length-fixedPath(p)-paid-n*b.distanceTo(other))/(n+1)
    first(start,a,slack,-1)
    second!(other,b,slack)
    if(third)third(fixed,b.add(vec(2*r)),slack,-1)
  })
}

export function playWire(g:T.Group,p:Part,body:BodySpec) {
  if(body.motion!=='fixed')return
  const {length:l,width:w,height:h}=p
  if(line(p))return rigLines(g,p)
  const frame=(groups:Map<string,T.Group>,part:Part,fallback:V3)=>{
    const partGroup=groups.get(part.id+':0')
    return partGroup?partGroup.position.clone().sub(g.position).applyQuaternion(g.quaternion.clone().invert()):vec(...fallback)
  }
  if(p.kind==='spring'||p.kind==='doorstop'){
    const stop=p.kind==='doorstop'
    const spring=strand(g,stop?p.material:'steel',144,9)
    const base=stop?pegPivot(p):h*.126
    const radius=stop?l*.154:l*.337
    drive(g,p,(part,groups)=>{
      const centre=frame(groups,part,[0,stop?pegPivot(p):springTop(p),0])
      const arm=groups.get(part.id+':0')
      const axis=vec(0,1,0)
      if(stop && arm)axis.applyQuaternion(arm.quaternion).applyQuaternion(g.quaternion.clone().invert())
      const tip=stop?centre.clone().addScaledVector(axis,h-pegPivot(p)-l*.154):centre.add(vec(0,-h*.047))
      const q=new T.Quaternion(),plane=vec()
      spring(Math.min(stop?l*.045:l*.044,h*(stop?.032:.014)),(v,u)=>{
        const a=u*pi*(stop?22:14)
        const ease=stop?u*u*(2-u):u
        q.setFromUnitVectors(vec(0,1),plane.lerpVectors(vec(0,1),axis,u).normalize())
        v.set(radius*Math.cos(a),0,radius*Math.sin(a)).applyQuaternion(q)
        v.x+=tip.x*ease
        v.z+=tip.z*ease
        v.y+=base+u*(tip.y-base)
      })
    })
  }
  if(p.kind==='springscale'){
    const needle=layer(g,b=>{
      b.box([l*.023,l*.384,l*.02],[0,l*.149,0],'scarlet')
      b.screw([0,0,l*.012],l*.052,front)
    })
    needle.position.set(0,h-l*.57,l*.307)
    drive(g,p,(part,groups)=>{
      const y=frame(groups,part,[0,ringHeight(p),0]).y
      needle.rotation.z=(.5-(ringHeight(p)-y)/(h*.304))*1.5*pi
    })
  }
  if(p.kind==='trampoline'){
    const ties=Array.from({length:18},(_,i)=>({x:Math.cos(i*pi/9)*l,z:Math.sin(i*pi/9)*l,
      update:strand(g,'linen',2,5)}))
    drive(g,p,(part,groups)=>{
      const y=frame(groups,part,[0,h,0]).y
      for(const {x,z,update} of ties)update(.007*l,(v,u)=>v.set(x*(.49+u*.06),y+(h-y)*u,z*(.49+u*.06)))
    })
  }
  if(p.kind==='measure'){
    const blade=layer(g,b=>b.box([1,w*.027,w*.484],[.5,0,0],'sunflower',0))
    const marks=Array.from({length:Math.floor(l/.005)},(_,i)=>layer(g,b=>{
      b.box([.0008,w*.009,w*(i%2?.13:.245)],[0,w*.016,w*.096],'ink',0)
    }))
    drive(g,p,(part,groups)=>{
      const tip=frame(groups,part,[carriage(p)+l,h*.259,0])
      blade.position.set(h*.47,h*.291,0)
      blade.scale.x=Math.max(.001,tip.x-h*.47)
      marks.forEach((g,i)=>{
        const x=tip.x-(i+1)*.005
        g.position.set(x,h*.291,0)
        g.visible=x>h*.55
      })
    })
  }
}
