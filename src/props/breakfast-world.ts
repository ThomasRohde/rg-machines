import type { Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'
import { rotated } from './anchors'

export class Kitchen {
  private used=new Map<string,number>()
  private w:PropWorld
  constructor(w:PropWorld){this.w=w}
  step(p:Part,t:number,hits:Hit[]){
    const w=this.w,body=w.moving(p),c=body.translation()
    const pos:V3=[c.x,c.y,c.z]
    const v=body.linvel(),s=body.angvel(),k=p.tune!
    const h=p.height,m=p.mass
    switch(p.kind){
      case 'toaster':{
        const rest=p.pos[1]+h*.901
        const rate=Math.min(k.rate,.36*m/w.dt**2)
        // The spring is captive. At the top only the carriage stops.
        w.force(body,0,(rest-c.y)*rate-v.y*.088*Math.sqrt(rate*m),0)
        if(c.y-w.starts.get(p.id+':0')!.pos[1]>h*.23)
          w.signal(hits,t,p,undefined,v.y,pos)
        break
      }
      case 'ladle':{
        const {angle,rate}=w.axle(p)
        if(Math.abs(angle)>.096){
          const [x,y,z]=rotated([0,-p.length,0],[0,0,Math.sin(angle/2),Math.cos(angle/2)])
          w.signal(hits,t,p,undefined,rate,[c.x+x*Math.cos(p.yaw),c.y+y,c.z+z-x*Math.sin(p.yaw)])
        }
        break
      }
      case 'spinner':case 'whisk':{
        const bowl=p.kind==='spinner',a=(bowl?k.turns:k.power)*2*Math.PI
        // One-way clutch. Back-driving the basket cannot recharge the cord.
        const used=(this.used.get(p.id)??0)+Math.max(0,s.y)*w.dt
        this.used.set(p.id,used)
        const inertia=m*(bowl?.169*p.length**2:.101*p.width**2)
        const stiffness=Math.min(bowl?.0028:.00051,inertia*.12/w.dt**2)
        const drive=Math.max(0,a-used)*stiffness
        w.torque(body,p,Math.min(drive,inertia*9/w.dt)-inertia*s.y*(bowl?1.24:2.9))
        if(Math.abs(s.y)>2)w.signal(hits,t,p,undefined,s.y,pos)
        break
      }
      case 'mug':{
        if(w.fired.has(p.id))break
        const r=body.rotation()
        for(const other of w.machine.parts){
          if(!['egg','ice','marble','coin','weight'].includes(other.kind))continue
          const cargo=w.moving(other)
          const b=cargo.translation()
          const [x,y,z]=rotated([b.x-c.x,b.y-c.y,b.z-c.z],[-r.x,-r.y,-r.z,r.w])
          if(Math.hypot(x,z)<.438*p.length && y<h*.27 && y>-h*.43){
            w.signal(hits,t,p,other,cargo.linvel().y-v.y,[b.x,b.y,b.z])
            break
          }
        }
        break
      }
      case 'egg':case 'lid':{
        const speed=Math.hypot(s.x,s.y,s.z)
        if(speed>(p.kind==='egg'?3.2:1.55))w.signal(hits,t,p,undefined,speed,pos)
        break
      }
      case 'ice':{
        const speed=Math.hypot(v.x,v.z)
        if(speed>.05 && Math.hypot(c.x-p.pos[0],c.z-p.pos[2])>.015)w.signal(hits,t,p,undefined,speed,pos)
      }
    }
  }
}
