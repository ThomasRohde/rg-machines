import * as T from 'three/webgpu'
import type { BodySpec,Part,V3 } from '../model.ts'
import { pulleyRoute } from '../props/cables.ts'
import { sides,yaw } from '../props/rig.ts'
import { basketEye,basketStock,cordRadius,looseCable,wheel } from '../props/wire-layout.ts'
import { Build,front,right } from './craft.ts'
import { drive,layer,strand } from './detail.ts'
import { inlaid,Plate } from './joinery.ts'
import { ribbonEnds } from './wish.ts'

const pi=Math.PI
const circle=(r:number,n=96):[number,number][]=>Array.from({length:n},(_,i)=>
  [r*Math.cos(2*pi*i/n),r*Math.sin(2*pi*i/n)])

/** The side rails and brass bands occupy separate cuts of the same
 * stock. Keep the handle eye at the recorded body-local position. */
export function drawBasket(b:Build,p:Part,body:BodySpec){
  const {length:l,width:w,height:h,material:m}=p
  const {d,base}=basketStock(p)
  const grip=basketEye(p)[1],bottom=base-h*.5,band=d*1.12
  const dark=m==='walnut'?'ebony':'walnut'
  const floor=body.shapes[0]
  b.box(floor.size,floor.pos,dark,d*.144)
  const planks=(span:number)=>Math.max(3,Math.min(17,Math.round(span/(2.91*d))))
  const rail=(plate:Plate,span:number)=>{
    for(const a of sides)plate.screw(a*(span*.5-d*.715),0,d*.317,'brassRim')
  }
  for(const s of sides){
    const x=s*(l-d)*.5,z=s*(w-d)*.5
    b.at([0,0,0],yaw(s<0?pi:0),()=>{
      for(const y of [bottom+band*.5,h*.5-band*.5]){
        inlaid(b,[l,band,d],[0,y,(w-d)*.5],'bronze',d*.088,{front:q=>rail(q,l)})
        inlaid(b,[d,band,w-2*d],[(l-d)*.5,y,0],'bronze',d*.088,{right:q=>rail(q,w-2*d)})
      }
    })
    const a=planks(l),c=planks(w-2*d)
    for(let i=0;i<a;i++)b.box([l/a,h-base-2*band,d],[(i+.5-a*.5)*l/a,base*.5,z],m,.144*d)
    for(let i=0;i<c;i++)b.box([d,h-base-2*band,(w-2*d)/c],[x,base*.5,(i+.5-c*.5)*(w-2*d)/c],m,.144*d)
    const low=h*.5,high=grip-d*.5
    for(const y of [low+d*.66,high-d*.66])b.box([d,1.32*d,d],[x,y,0],'bronze',.09*d)
    b.box([d*.72,high-low-2.64*d,d*.72],[x,(high+low)*.5,0],'brassRim',.122*d)
    const len=l*.5-d*1.5
    inlaid(b,[len,d,d],[s*(l*.5-len*.5),grip,0],dark,.097*d,{
      top:plate=>plate.screw(s*(len-d)*.5,0,d*.334,'brass'),
    })
  }
  b.at([0,grip,0],right,()=>{
    b.turn([[0,-1.5*d],[.61*d,-1.5*d],[.84*d,-1.37*d],[.84*d,-1.11*d],
      [.72*d,-.98*d],[.72*d,.98*d],[.84*d,1.11*d],[.84*d,1.37*d],[.61*d,1.5*d],[0,1.5*d]],'brass',64)
  })
}

type Profile=[number,number][]
const mirror=(profile:Profile):Profile=>profile.slice().reverse().map(([r,y])=>[r,-y])
export function machined(b:Build,p:Part){
  const w=p.width,root=wheel(p)-cordRadius(p),gap=1.32*cordRadius(p)
  const coat=p.material==='red'?'scarlet':p.material
  const offset=p.kind==='drum'?.184*w:0
  const rim=offset?.232*w:gap
  const edge:Profile=[[root,0],[root,offset?.225*w:gap*.84],[root+(offset?.004*w:gap*.2),rim],[w*.482,rim],
    [w*.496,rim+w*.008],[w*.5,rim+w*.016],[w*.5,.108*w+offset],[w*.497,.12*w+offset],
    [w*.487,.128*w+offset],[w*.48,.129*w+offset],[w*.378,.129*w+offset],
    [w*.362,.118*w+offset],[w*.356,.078*w+offset]]
  const hub:Profile=[[.148*w,.078*w+offset],[.14*w,.139*w+offset],
    [.124*w,.153*w+offset],[.061*w,.153*w+offset]]
  const steps=p.kind==='tackle'?72:96
  b.at([0,0,0],front,()=>{
    b.turn([...mirror(edge).slice(0,-1),...edge],coat,steps)
    b.turn([...hub,hub[3],...mirror(hub)],'brass',steps)
  })
}

/** Only the two engraved faces vary under rotation. Omit those faces
 * from the turned stock so they never fight with a second surface. */
export function faces(b:Build,p:Part){
  const w=p.width,coat=p.material==='red'?'scarlet':p.material
  const steps=p.kind==='tackle'?72:96
  for(const s of sides)b.at([0,0,(p.kind==='drum'?.262:.078)*w*s],yaw(s>0?0:pi),()=>{
    const plate=new Plate(b,0,0,circle(.356*w,steps))
    plate.circle(0,0,.148*w,steps)
    for(let i=0;i<6;i++){
      const a=i*pi/3,x=Math.cos(a),y=Math.sin(a)
      const point=(u:number,v:number):[number,number]=>[(u*x-v*y)*w,(u*y+v*x)*w]
      plate.insert([point(.158,-.033),point(.32,-.046),point(.338,0),
        point(.32,.046),point(.158,.033)],coat,q=>{
        if(!i)q.screw(...point(.285,0),w*.029,'satin')
        else q.disk(...point(.285,0),w*.018,'brassRim',undefined,20)
      })
    }
    plate.flat('bronze')
  })
}

export function drawStand(b:Build,p:Part,body:BodySpec){
  const w=p.width,h=p.height
  const [foot,post,carrier]=body.shapes
  inlaid(b,foot.size,foot.pos,'walnut',w*.018,{top:q=>{
    for(const s of sides)q.screw(s*.341*w,0,w*.048,'brass')
  }})
  const cuff=w*.088
  for(const s of sides)b.box([post.size[0],cuff,post.size[2]],
    [post.pos[0],post.pos[1]+s*(post.size[1]-cuff)*.5,post.pos[2]],'brass',w*.009)
  b.box([post.size[0]*.936,post.size[1]-2*cuff,post.size[2]*.94],post.pos,'maple',.017*w)
  inlaid(b,carrier.size,carrier.pos,'walnut',.025*w,{back:q=>{
    if(p.kind==='tackle')for(const s of sides)q.screw(1.5*wheel(p)*s,0,.078*w,'bronze')
    else q.screw(0,0,.078*w,'bronze')
  }})
  if(p.kind==='tackle'){
    const x=3*wheel(p)
    b.at([x,h,0],front,()=>{
      b.turn([[0,-.83*w],[.096*w,-.83*w],[.096*w,-.771*w],[.068*w,-.741*w],
        [.068*w,-.083*w],[.089*w,-.067*w],[.089*w,-.042*w],[.058*w,-.034*w],
        [.058*w,.034*w],[.089*w,.042*w],[.089*w,.071*w],[.075*w,.081*w],[0,.081*w]],'bronze',64)
    })
    b.screw([x,h,.081*w],w*.043,front,'brassRim')
  }
  const span=p.kind==='drum'?.184*w:0
  b.at([0,h,0],front,()=>{
    b.turn([[0,-.83*w],[.092*w,-.83*w],[.092*w,-.78*w],[.059*w,-.759*w],
      [.059*w,-.21*w-span],[.089*w,-.19*w-span],[.089*w,-.158*w-span],[.059*w,-.158*w-span],
      [.059*w,.158*w+span],[.088*w,.158*w+span],[.088*w,.171*w+span],[.077*w,.18*w+span],
      [0,.18*w+span]],'satin',72)
  })
  b.screw([0,h,.18*w+span],w*.049,front,'brassRim')
  if(p.kind!=='drum')b.at([0,h,0],undefined,()=>machined(b,p))
}

const steps=64,crown=80,count=2*steps+crown
/** Route a continuous strand from eye to eye. Leave the groove along
 * its tangent, flaring sideways only after clearing the flanges. */
export function runningLine(p:Part){
  const r=wheel(p),h=p.height,radius=cordRadius(p)
  const path=Array.from({length:count+1},()=>new T.Vector3())
  const clear=Math.sqrt((p.width*.5+radius)**2-r*r)
  return (a:V3,b:V3,axes:(T.Vector3|undefined)[]=[],floor=radius-p.pos[1])=>{
    const {left,right,arc,length}=pulleyRoute(p,a,b)
    const reserve=Math.max(0,p.length-length)/(left.length+right.length||1)
    const leg=(side:typeof left,s:number)=>{
      const [x,y]=side.contact,[u,v,z]=side.end
      const axis=axes[s<0?0:1]
      const d=Math.hypot(u-x,v-y)
      const hold=Math.min(.91,clear/Math.max(1e-8,d))
      // Give a long bight a hanging return instead of suspending an
      // inverted triangle in the air. Excess at bench level spreads out.
      const slack=reserve*side.length
      const target=side.length+slack
      const loop=slack/(slack+.061)
      const sample=(bow:number)=>{
        let total=0
        for(let i=0;i<=steps;i++){
          const t=i/steps,j=s<0?steps-i:steps+crown+i
          const flare=Math.max(0,(t-hold)/(1-hold))
          const bend=bow*Math.sin(flare*pi)**2
          const sag=bend*(.42+loop*2.43)*flare*flare*4*(1-flare)
          const dy=y+t*(v-y)
          const drop=Math.min(sag,Math.max(0,dy-floor))
          const spread=(sag-drop)+bend*.17
          const q=path[j].set(x+t*(u-x)+s*spread,dy-drop,z*flare+bend*(.91-loop*.42))
          if(axis&&t>hold&&t<1){
            // Lead away from a tilted eye before bending over a knob.
            const reach=Math.hypot(q.x-u,q.y-v,q.z-z)/radius
            const height=axis.x*(q.x-u)+axis.y*(q.y-v)+axis.z*(q.z-z)
            if(reach<7)q.addScaledVector(axis,Math.max(0,radius*Math.min(.58*reach,1.3,(7-reach)*.65)-height))
          }
          if(i)total+=q.distanceTo(path[j-s])
        }
        return total
      }
      if(sample(0)>=target-1e-7)return
      let lo=0,hi=target
      for(let i=0;i<20;i++){
        const mid=(lo+hi)*.5
        if(sample(mid)<target)lo=mid
        else hi=mid
      }
      sample((lo+hi)*.5)
    }
    leg(left,-1)
    leg(right,1)
    for(let i=1;i<crown;i++){
      const angle=left.angle-i*arc/(r*crown)
      path[steps+i].set(r*Math.cos(angle),h+r*Math.sin(angle),0)
    }
    return {path,angle:((left.length-right.length)/r+left.angle-pi+right.angle)*.5}
  }
}

export function playPulley(g:T.Group,p:Part){
  const wheelFace=layer(g,b=>faces(b,p))
  wheelFace.position.y=p.height
  const radius=cordRadius(p),line=strand(g,'scarlet',count,12),solve=runningLine(p)
  const ends=sides.map(()=>layer(g,b=>{
    b.turn([[0,0],[1.22*radius,0],[1.36*radius,.19*radius],[1.36*radius,2.7*radius],
      [1.13*radius,3*radius],[radius,3*radius],[radius,0]],'brass',32)
  }))
  const up=new T.Vector3(0,1,0),tangent=new T.Vector3()
  let initial=0
  drive(g,p,(part,groups,take)=>{
    const eyes=ribbonEnds(g,groups,part)
    eyes.forEach((v,i)=>{
      if(!groups.size||!part.ends?.[i])v.fromArray(looseCable(part,i))
    })
    const axes=part.ends?.map(e=>{
      if(!e||e.local[0]||e.local[2]||e.local[1]<=0)return
      const end=groups.get(e.part+':'+e.body)
      return end&&up.clone().applyQuaternion(end.quaternion).applyQuaternion(g.quaternion.clone().invert())
    })
    const {path,angle}=solve(eyes[0].toArray(),eyes[1].toArray(),axes,radius-g.position.y)
    if(!take)initial=angle
    wheelFace.rotation.z=angle-initial
    line(radius,(v,t)=>v.copy(path[Math.round(count*t)]))
    ends.forEach((sleeve,i)=>{
      sleeve.position.copy(eyes[i])
      tangent.subVectors(path[i?count-1:1],eyes[i])
      sleeve.quaternion.setFromUnitVectors(up,tangent.lengthSq()?tangent.normalize():up)
    })
  })
}
