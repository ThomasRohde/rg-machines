import * as T from 'three/webgpu'
import type { BodySpec,Part } from '../model.ts'
import { drumhead,springTop,springWire,stopStock } from '../props/wire-layout.ts'
import { sides,yaw } from '../props/rig.ts'
import { Build,front } from './craft.ts'
import { Plate } from './joinery.ts'
import { drive,strand } from './detail.ts'
import type { Surface } from './materials.ts'

type Curve=[number,number][]
const pi=Math.PI,tau=2*pi
const top=(b:Build,y:number,r:number,m:Surface,fn:(plate:Plate)=>void,n=96)=>{
  b.at([0,y,0],[-Math.SQRT1_2,0,0,Math.SQRT1_2],()=>{
    const edge:Curve=Array.from({length:n},(_,i)=>[r*Math.cos(tau*i/n),r*Math.sin(tau*i/n)])
    const plate=new Plate(b,0,0,edge)
    fn(plate)
    plate.flat(m)
  })
}

/** The plunger and base are turned from stock in the actual contact
 * envelopes. The tread, trim and countersunk fasteners divide the face. */
export function drawSpring(b:Build,p:Part,body:BodySpec){
  const fixed=body.motion==='fixed'
  const {size:[d,h],pos}=body.shapes[0]
  const coat=p.material==='red'?'scarlet':'satin'
  const lip=Math.min(h*.18,d*.021)
  b.at([0,pos[1]-h*.5,0],undefined,()=>{
    b.turn([[0,0],[d*.5-lip,0],[d*.5-lip*.31,lip*.28],[d*.5,lip],
      [d*.5,.236*h]],fixed?'rubber':coat,96)
    b.turn([[d*.5,.236*h],[d*.5,.364*h]],'bronze',96)
    b.turn([[d*.5,.364*h],[d*.5,.471*h]],'brassRim',96)
    b.turn([[d*.5,.471*h],[d*.5,h-lip],[d*.5-lip*.31,h-lip*.28],[d*.5-lip,h]],coat,96)
    top(b,h,d*.5-lip,coat,face=>{
      for(let i=0;i<4;i++){
        const a=tau*(i+.5)/4
        face.screw(.435*d*Math.cos(a),.435*d*Math.sin(a),.024*d,'bronze')
      }
      if(fixed)face.disk(0,0,.389*d,'bronze',q=>q.disk(0,0,.26*d,coat,undefined,72),96)
      else face.disk(0,0,.394*d,'brassRim',q=>q.disk(0,0,.378*d,'rubber',r=>{
        for(let i=0;i<24;i++){
          const a=tau*i/24
          r.disk(.331*d*Math.cos(a),.331*d*Math.sin(a),.009*d,'soot',undefined,12)
        }
      },96),96)
    })
  })
}

export function playSpring(g:T.Group,p:Part){
  const d=p.length,h=p.height,r=springWire(p)
  const wire=strand(g,'steel',350,12)
  const centre=new T.Vector3(),inverse=new T.Quaternion()
  drive(g,p,(part,groups)=>{
    const cap=groups.get(part.id+':0')
    const y=cap?centre.copy(cap.position).sub(g.position).applyQuaternion(inverse.copy(g.quaternion).invert()).y:springTop(part)
    const start=.137*h-r*1.12,end=y-.049*h+r*1.12
    wire(r,(v,u)=>{
      const a=u*tau*7
      v.set(.322*d*Math.cos(a),start+(end-start)*u,.322*d*Math.sin(a))
    })
  })
}

/** A real swivelling knuckle spans the two ears. Turning the rubber
 * and ferrule to a shared radius removes the ragged sphere-cylinder join. */
export function drawStop(b:Build,p:Part,body:BodySpec){
  const {d,foot,pivot,arm}=stopStock(p)
  const l=p.length
  if(body.motion==='fixed'){
    b.turn([[0,0],[l*.46,0],[l*.491,.145*foot],[l*.5,.26*foot],[l*.5,.63*foot]],'walnut',96)
    b.turn([[l*.5,.63*foot],[l*.5,.788*foot]],'brassRim',96)
    b.turn([[l*.5,.788*foot],[l*.489,.93*foot],[l*.465,foot]],'walnut',96)
    top(b,foot,l*.465,'walnut',q=>{
      for(const s of sides)q.screw(s*.357*l,0,.061*l,'brass')
      q.disk(0,0,.276*d,'bronze',undefined,72)
    })
    for(const s of sides)b.at([0,pivot,.211*d*s],yaw(s<0?pi:0),()=>{
      b.box([.218*d,.237*d,.062*d],[0,-.0285*d,0],'brass',.024*d)
      b.screw([0,0,.031*d],.066*d,front,'satin')
    })
    b.at([0,pivot,0],front,()=>b.cylinder(.057*d,.36*d,[0,0,0],'satin',48))
    return
  }
  b.at([0,0,0],front,()=>{
    const profile:Curve=[[.059,-.157],[.115,-.157],[.129,-.141],
      [.129,.141],[.115,.157],[.059,.157],[.059,-.157]]
    b.turn(profile.map(([r,y])=>[r*d,y*d]),'bronze',64)
  })
  b.turn([[.057*d,.084*d],[.107*d,.097*d],[.139*d,.13*d],[.168*d,.151*d],
    [.168*d,.181*d],[.166*d,.194*d],[0,.194*d]],p.material,64)
  const base=-.172*d,join=Math.sqrt((.275*d)**2-base**2)
  b.at([0,arm,0],undefined,()=>{
    b.turn([[0,-.274*d],[.161*d,-.274*d],[.181*d,-.26*d],[.181*d,-.238*d]],'bronze',72)
    b.turn([[.181*d,-.238*d],[.193*d,-.222*d],[join,base]],'ivory',72)
    // Start the meridians at +Z to meet the turned ferrule. A spherical
    // cap has an exact pole and radial normals right up to the join.
    const r=.275*d
    b.add(new T.SphereGeometry(r,72,31,pi*.5,tau,0,Math.acos(base/r)),'rubber')
  })
}

/** A small amount of spring flex between the two rotating sockets.
 * Taper the deflection to a zero slope and zero offset at both ends. */
export function playStop(g:T.Group,p:Part){
  const {start,end,turns,wire,radius,d}=stopStock(p)
  const coil=strand(g,p.material,turns*40,11)
  const rotation=new T.Quaternion()
  drive(g,p,(part,groups)=>{
    const q=groups.get(part.id+':0')?.quaternion
    if(q)rotation.set(0,-Math.sin(part.yaw*.5),0,Math.cos(part.yaw*.5)).multiply(q)
    else rotation.identity()
    const offset=.016*d*2*rotation.z*rotation.w
    coil(wire,(v,u)=>{
      const a=tau*turns*u
      const x=radius*Math.cos(a)+offset*Math.sin(pi*u)**2
      v.set(x,start+(end-start)*u,radius*Math.sin(a))
    })
  })
}

/** Printed rings and centre star share the single striking plane.
 * Keep lace positions between the six legs. */
const laceCount=24
const laceAngle=(i:number)=>tau*(i+.5)/laceCount
export function drawMat(b:Build,p:Part,body:BodySpec){
  const d=p.length,h=p.height
  const {band,radius,inside,section,segments}=drumhead(p)
  if(body.motion==='fixed'){
    const coat=p.material==='red'?'scarlet':'maple'
    const edge=(start:number,end:number,material:Surface)=>b.turn(section.slice(start,end+1),material,segments)
    edge(0,4,coat)
    edge(4,5,'bronze')
    edge(5,9,coat)
    edge(9,10,'brassRim')
    b.turn([...section.slice(10),section[0]],coat,segments)
    const r=.027*d,leg=h-band,heel=Math.min(leg*.19,r*.964)
    for(const s of body.shapes)b.at([s.pos[0],0,s.pos[2]],undefined,()=>{
      b.turn([[0,0],[.85*r,0],[r,.17*heel],[r,.91*heel],[r*.89,heel]],'rubber')
      b.turn([[r*.89,heel],[r*.827,heel*1.22],[r*.827,leg-1.11*heel],[r*.914,leg-heel]],'walnut')
      b.turn([[r*.914,leg-heel],[r*.98,leg-.86*heel],[r*.98,leg-.161*heel],[r*.88,leg],
        [0,leg]],'brass')
    })
    for(let i=0;i<6;i++)b.at([0,h+band,0],yaw(i*pi/3),()=>{
      b.screw([radius,0,0],.011*d,undefined,'satin')
    })
    // The crimp runs into the inner wall. No ties share a leg.
    for(let i=0;i<laceCount;i++)b.at([0,h,0],yaw(laceAngle(i)),()=>{
      b.cylinder(.0051*d,Math.min(.013*d,1.14*band),[inside,0,0],'bronze',24)
    })
    return
  }
  const thick=.013*d
  b.turn([[0,-thick],[.481*d,-thick],[.494*d,-.824*thick],[d*.5,-.511*thick],
    [d*.5,.511*thick],[.494*d,.824*thick],[.481*d,thick]],'ink',144)
  top(b,thick,.481*d,'linen',plate=>{
    plate.disk(0,0,.465*d,'ink',mat=>{
      mat.disk(0,0,.191*d,'sunflower',lip=>lip.disk(0,0,.174*d,'ink',mark=>{
        const star:Curve=Array.from({length:10},(_,i)=>{
          const a=pi*.5+pi*i/5,r=d*(i%2?.057:.124)
          return [r*Math.cos(a),r*Math.sin(a)]
        })
        mark.insert(star,'sunflower')
      },96),96)
      for(let i=0;i<60;i++){
        const a=tau*i/60,x=Math.cos(a),y=Math.sin(a)
        mat.insert([[.419,-.013],[.425,-.013],[.425,.013],[.419,.013]]
          .map(([u,v])=>[d*(x*u-y*v),d*(y*u+x*v)]),'linen')
      }
    },144)
  },144)
}
export function playMat(g:T.Group,p:Part){
  const {inside}=drumhead(p)
  const d=p.length,h=p.height
  const ties=Array.from({length:laceCount},(_,i)=>({
    x:Math.cos(laceAngle(i)),z:-Math.sin(laceAngle(i)),lace:strand(g,'linen',4,10),
  }))
  const centre=new T.Vector3(),inverse=new T.Quaternion()
  drive(g,p,(part,groups)=>{
    const mat=groups.get(part.id+':0')
    const y=mat?centre.copy(mat.position).sub(g.position).applyQuaternion(inverse.copy(g.quaternion).invert()).y:h
    for(const {x,z,lace} of ties)lace(.00347*d,(v,u)=>{
      const r=.5*d+(inside-.5*d)*u
      v.set(x*r,y+(h-y)*u,z*r)
    })
  })
}
