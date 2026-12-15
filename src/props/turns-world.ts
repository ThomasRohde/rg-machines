import type { Hit, Part, V3 } from '../model'
import type { PropWorld } from './world'
import {isBall} from './rig'
import { tilt } from './turns-layout'
import { railSections } from './skin'

export class GuideWorld {
  private sent=new Set<string>()
  private passing=new Set<string>()
  private released=new Map<string,Part>()
  private exits=new Map<string,V3>()
  private cargo:Part[]
  private world:PropWorld
  constructor(world:PropWorld){
    this.world=world
    this.cargo=world.machine.parts.filter(isBall)
    for(const p of world.active)if(p.kind==='spiral') this.exits.set(p.id,railSections(p).at(-1)!.point)
  }
  /** Resolve the last fraction of penetration on the real track before
   * recording. A rolling ball otherwise cuts the corners of a tight curve.
   * Keep the solver's tangential speed, spin and rebound intact. */
  seat(p:Part){
    const vessel=p.kind==='lid'||p.kind==='ladle'||p.kind==='flywheel'
    const base=vessel?this.world.moving(p):this.world.bodies.get(p.id+':base')!
    const pieces=p.kind==='stairs'||p.kind==='pegboard'||p.kind==='flap'||p.kind==='switchtrack'
    const [x,y,z]=p.pos
    const loop=p.kind==='loop'
    const radius=loop?2.32*p.length+2*p.width:p.length+p.width
    const height=loop?Math.max(p.height,p.length):p.kind==='switchtrack'?2*p.height:p.height
    const count=pieces?base.numColliders():1
    for(const ball of this.cargo){
      const body=this.world.moving(ball),pos=body.translation(),r=ball.length/2
      if(vessel){
        const c=base.translation()
        if(Math.hypot(pos.x-c.x,pos.y-c.y,pos.z-c.z)>p.length+p.height+r)continue
      }else if(pos.y<y-r||pos.y>y+height+p.width+r||Math.hypot(pos.x-x,pos.z-z)>radius+r)continue
      let moved=false
      for(let i=0;i<5;i++){
        let corrected=false
        for(let j=0;j<count;j++){
          const hit=base.collider(j).projectPoint(pos,false)
          if(!hit)continue
          const point=hit.point
          const dx=pos.x-point.x,dy=pos.y-point.y,dz=pos.z-point.z
          const d=Math.hypot(dx,dy,dz)
          // Closed analytic solids can identify an interior centre.
          // The track mesh provides nearest surface points.
          const inside=pieces&&hit.isInside
          if((!inside&&d>=r-.00004)||d<1e-8)continue
          const scale=(inside?-1:1)*(r-.000039)/d-1
          pos.x+=dx*scale
          pos.y+=dy*scale
          pos.z+=dz*scale
          corrected=moved=true
        }
        if(!corrected)break
      }
      if(moved)body.setTranslation(pos,true)
    }
  }
  step(p:Part,t:number,hits:Hit[]) {
    const w=this.world
    const {length:l,width:b,height:h}=p
    if(p.kind==='flap'){
      const {angle,rate}=w.axle(p)
      if(angle>.16)w.signal(hits,t,p,undefined,Math.abs(rate))
      return
    }
    if(p.kind==='switchtrack'){
      const {angle,rate}=w.axle(p),k=p.tune!.spring
      const first=this.released.get(p.id)
      // Torsion spring, initially held at the lower stop by the trip.
      const torque=(first?tilt*2-angle:-angle)*k-rate*.57*Math.sqrt(k*p.mass*l*l/12)
      w.torque(w.moving(p),p,torque)
      if(first && angle>tilt*1.72)w.signal(hits,t,p,first,Math.abs(rate))
    }
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
    for(const ball of this.cargo){
      const key=p.id+':'+ball.id
      if(this.sent.has(key))continue
      const body=w.moving(ball),q=body.translation(),r=ball.length*.5
      const dx=q.x-p.pos[0],dz=q.z-p.pos[2],x=c*dx-s*dz,y=q.y-p.pos[1],z=s*dx+c*dz
      const v=body.linvel(),speed=Math.hypot(v.x,v.y,v.z)
      const emit=(result?:Hit['result'])=>{
        w.signal(hits,t,p,ball,speed,[q.x,q.y,q.z],true)
        if(result)hits[hits.length-1].result=result
        this.sent.add(key)
      }
      switch(p.kind){
        case 'loop':{
          // Compare the centre to the inside running radius after entry.
          // Losing radial support near the crown is an observation only.
          const r0=l*.5,dy=y-r0-b*.21,expected=r0-r
          const d=Math.hypot(x,dy)
          if(Math.abs(z)>1.62*b || Math.abs(x)>l*.7)break
          const tolerance=Math.max(.0016,r*.12)
          if(x>0 && dy<0 && Math.abs(d-expected)<tolerance) this.passing.add(key)
          if(!this.passing.has(key)) break
          if(d<expected-tolerance && dy>0)emit('lost')
          else if(x<0 && dy>r0*.64)emit()
          else if(x<0 && dy<0 && z<0 && c*v.x-s*v.z<0)emit('returned')
          break
        }
        case 'switchtrack': {
          if(Math.abs(z)>b*.5 || Math.abs(x)>l*.58 || y>h+.7*b || y<h-l*.25)break
          const {angle}=w.axle(p)
          const gap=y-h-x*Math.tan(angle-tilt)
          if(Math.abs(gap-r-h*.0565)>r*.42+.002)break
          if(x>l*.38 && !this.released.has(p.id)){
            this.released.set(p.id,ball)
            this.sent.add(key)
          }
          if(x<-l*.36 && this.released.has(p.id))emit('alternate')
          break
        }
        case 'spiral': {
          const endpoint=this.exits.get(p.id)!
          if(Math.abs(Math.hypot(x,z)-l*.5)<b*.5 && y>h*.64 && y<h+r+b) this.passing.add(key)
          if(this.passing.has(key) && Math.hypot(x-endpoint[0],z-endpoint[2])<b*.54 && Math.abs(y-endpoint[1]-r)<b*.32)
            emit()
          break
        }
        case 'pegboard':
          if(Math.abs(x)<l*.5 && Math.abs(z)<b*.5 && y>h*.64 && y<h) this.passing.add(key)
          if(this.passing.has(key) && y<r && Math.abs(x)<l*.5 && Math.abs(z)<b*.5)emit()
          break
        case 'stairs':
          if(x>l*.35 && x<l*.55 && y>0 && y<h*.39 && Math.abs(z)<b*.5 && c*v.x-s*v.z>0)emit()
      }
    }
  }
}
