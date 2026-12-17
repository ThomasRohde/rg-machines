import type { Hit, Part, Q4, V3 } from '../model'
import type { PropWorld } from './world'
import { onBed } from './stops'
import { cupProfile,lidRings,mugRings } from './crockery'
import { ovoid } from './breakfast-layout'
import { rotated } from './anchors'

export class Kitchen {
  private used=new Map<string,number>()
  private w:PropWorld
  private beds:(()=>void)[]
  private cups:Part[]
  private sections=new Map<string,number[][]>()
  private eggs:{p:Part,profile:number[][]}[]=[]
  constructor(w:PropWorld){
    this.w=w
    this.cups=w.active.filter(p=>p.kind==='mug')
    this.beds=[]
    for(const p of w.active){
      if(p.kind==='egg'){
        const profile=ovoid(p,108)
        this.eggs.push({p,profile})
        this.beds.push(onBed(w,p,profile,[1,0,0],.000035))
      }
      if(p.kind==='lid'){
        const axis:V3=[0,Math.cos(p.angle),Math.sin(p.angle)]
        this.beds.push(onBed(w,p,lidRings(p),axis,.000035))
      }
      if(p.kind==='mug'){
        this.sections.set(p.id,cupProfile(p))
        this.beds.push(onBed(w,p,mugRings(p),[0,1,0],.000035))
      }
    }
  }
  settle(){
    for(const p of this.w.active){
      if(p.kind!=='spinner'&&p.kind!=='whisk')continue
      const body=this.w.moving(p),r=body.rotation(),scale=Math.hypot(r.w,r.y)
      const [x,y,z]=this.w.starts.get(p.id+':0')!.pos
      body.setRotation({x:0,y:r.y/scale,z:0,w:r.w/scale},false)
      body.setTranslation({x,y,z},false)
      body.setAngvel({x:0,y:body.angvel().y,z:0},false)
      body.setLinvel({x:0,y:0,z:0},false)
    }
    for(const solve of this.beds)solve()
    // A convex egg can cross a significant fraction of the fired base
    // between ticks. Support the actual meridian in the mug's frame.
    for(const cup of this.cups){
      const body=this.w.moving(cup),q=body.rotation(),a=body.translation()
      const [x,y,z]=rotated([0,1,0],[q.x,q.y,q.z,q.w])
      for(const {p,profile} of this.eggs){
        const egg=this.w.moving(p),b=egg.translation(),r=egg.rotation()
        const u=b.x-a.x,v=b.y-a.y,w=b.z-a.z,height=u*x+v*y+w*z
        const base=-.406*cup.height
        if(height<base||height>base+p.length+p.height||
          u*u+v*v+w*w-height*height>(.444*cup.length)**2)continue
        const [i,j,k]=rotated([1,0,0],[r.x,r.y,r.z,r.w])
        const tilt=i*x+j*y+k*z,side=Math.sqrt(Math.max(0,1-tilt*tilt))
        let rise=0
        for(const [radius,offset] of profile)
          rise=Math.max(rise,base-height-tilt*offset+side*radius-.000035)
        if(rise>0)egg.setTranslation({x:b.x+x*rise,y:b.y+y*rise,z:b.z+z*rise},false)
      }
    }
  }
  /** Nearest point on the glazed meridian. A circular opening needs
   * one radial query per ball, independent of the number of wall arcs. */
  seatCup(p:Part,balls:Part[]){
    const shell=this.w.moving(p),a=shell.translation(),q=shell.rotation()
    const pose:Q4=[q.x,q.y,q.z,q.w],inv:Q4=[-q.x,-q.y,-q.z,q.w]
    const profile=this.sections.get(p.id)!
    for(const ball of balls){
      const body=this.w.moving(ball),b=body.translation(),r=ball.length*.5
      if(Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z)>p.length+p.height+r)continue
      const [x,y,z]=rotated([b.x-a.x,b.y-a.y,b.z-a.z],inv)
      const axis=Math.hypot(x,z)
      let u=axis,v=y
      for(let step=0;step<4;step++){
        let best=Infinity,du=0,dv=0
        for(let i=1;i<profile.length;i++){
          const [s,t]=profile[i-1],dx=profile[i][0]-s,dy=profile[i][1]-t
          const k=Math.max(0,Math.min(1,((u-s)*dx+(v-t)*dy)/(dx*dx+dy*dy)))
          const dr=u-s-k*dx,dh=v-t-k*dy,d2=dr*dr+dh*dh
          if(d2>=best)continue
          best=d2
          const len=Math.sqrt(d2)
          const gap=(dr*dy-dh*dx<0?-1:1)*(r-.000032)
          du=len?dr*(gap/len-1):gap*dy/Math.hypot(dx,dy)
          dv=len?dh*(gap/len-1):-gap*dx/Math.hypot(dx,dy)
        }
        if(best>=(r-.000032)**2)break
        u+=du
        v+=dv
      }
      if(u!==axis||v!==y){
        const [i,j,k]=rotated([axis?x*u/axis:u,v,axis?z*u/axis:0],pose)
        body.setTranslation({x:a.x+i,y:a.y+j,z:a.z+k},false)
      }
    }
  }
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
        const inertia=1/body.effectiveWorldInvInertia().m22
        const stiffness=Math.min(bowl?.0028:.00051,inertia*.12/w.dt**2)
        const drive=Math.max(0,a-used)*stiffness
        // A slip clutch bounds centripetal acceleration at the rim.
        // Pulling harder turns the basket for longer, including when
        // the lightest basket is working against a much heavier load.
        const limit=bowl?Math.sqrt(4*9.81/p.length):Math.min(46,4.2/p.width)
        const reserve=inertia*Math.min(9,limit-s.y)/w.dt
        w.torque(body,p,Math.min(drive,reserve)-inertia*s.y*(bowl?1.24:2.9))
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
