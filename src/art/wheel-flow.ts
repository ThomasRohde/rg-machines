import type { Part, Take } from '../model.ts'
import { ml, paddle, tray, vanes } from '../props/water-layout.ts'
import { aperture, freeFall, jets, jetRadius } from './water-jet.ts'

const pi=Math.PI,step=2*pi/vanes,g=9.81
const inside=paddle.centre-paddle.length*.5,outside=paddle.centre+paddle.length*.5
export const bed=tray.floor+tray.base
const limit=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))

interface Feed {
  rate:(t:number)=>number
  x:number
  z:number
  start:number
  fall:number
  bore:number
  history:Float64Array
}

export interface Runoff {
  // Position relative to the axle in diameters. Time in sqrt(diameter/g).
  water(x:number,y:number,z:number,weight:number,u:number,v:number,w:number):void
  spray(x:number,y:number,z:number,dx:number,dy:number,dz:number,r:number):void
  splash(x:number,z:number,impulse:number):void
}

// Read the signed axle angle in the wheel's own frame. Unwrap the
// recording once, including quaternion sign changes and backwards turns.
function rotation(take:Take,wheel:Part){
  const index=take.keys.indexOf(wheel.id+':0')
  const stride=7*take.keys.length,s=take.samples
  const c=Math.cos(wheel.yaw*.5),h=Math.sin(wheel.yaw*.5)
  const angles=new Float64Array(Math.round(take.duration*take.fps)+1)
  if(index>=0)for(let i=0,k=index*7+3;i<angles.length;i++,k+=stride){
    const a=2*Math.atan2(c*s[k+2]+h*s[k],c*s[k+3]+h*s[k+1])
    const last=angles[i-1]??0
    angles[i]=last+Math.atan2(Math.sin(a-last),Math.cos(a-last))
  }
  return (t:number)=>{
    const frame=limit(t*take.fps,0,angles.length-1)
    const i=Math.floor(frame)
    return angles[i]+((angles[i+1]??angles[i])-angles[i])*(frame-i)
  }
}

// Reconstruct only a short history of the falling water. Absolute birth
// times and saved rotor poses make random seeks identical to playback.
// No forces or volume changes feed back from these visual parcels.
const ticks=112,dt=.026,lanes=8,fields=9
export class WheelFlow {
  private feeds:Feed[]=[]
  private angle:ReturnType<typeof rotation>
  private previous=-Infinity
  private phase=new Float64Array(ticks+2)
  private cos=new Float64Array((ticks+2)*vanes)
  private sin=new Float64Array((ticks+2)*vanes)
  private speed=new Float64Array(ticks+2)
  private d:number
  private half:number
  private seconds:number

  constructor(take:Take,wheel:Part){
    this.d=wheel.length
    this.half=wheel.width*.5/this.d
    this.seconds=Math.sqrt(this.d/g)
    this.angle=rotation(take,wheel)
    for(const {source,to,arm,offset,fall,rate} of jets(take).values()){
      if(to?.id!==wheel.id)continue
      const above=freeFall(fall,wheel,arm)
      const start=Math.sqrt(.25-(arm/this.d)**2)+(fall-above)/this.d
      this.feeds.push({rate,x:arm/this.d,z:offset/this.d,start,fall:above,bore:aperture(source),
        history:new Float64Array(ticks*lanes*fields)})
    }
  }

  sample(t:number,out:Runoff){
    if(!this.feeds.length)return
    const tick=this.seconds*dt
    const n=Math.floor(t/tick),part=t/tick-n
    const advance=n>=this.previous?Math.min(ticks,n-this.previous):ticks
    this.previous=n
    const {phase,cos,sin,speed}=this
    // Index zero is the requested instant. Higher indices are fixed
    // steps back along the take, shared by all the incoming streams.
    for(let i=0;i<=advance+1;i++){
      const a=phase[i]=this.angle(i?(n+1-i)*tick:t)
      if(i)speed[i-1]=(phase[i-1]-a)/Math.max(1e-10,i===1?part*dt:dt)
      for(let j=0;j<vanes;j++){
        cos[i*vanes+j]=Math.cos(a+j*step)
        sin[i*vanes+j]=Math.sin(a+j*step)
      }
    }
    for(const feed of this.feeds){
      const lag=Math.sqrt(2*feed.fall/g)
      const inlet=lag*g*this.seconds/this.d
      for(let i=1;i<=ticks && i<=n+1;i++){
        const birth=n+1-i
        const rate=feed.rate(birth*tick-lag)
        if(!rate)continue
        const radius=jetRadius(feed.bore,rate,feed.fall)/this.d
        const pressure=rate*ml/(pi*feed.bore**2)*this.seconds/this.d
        const v=Math.min(1.5,Math.hypot(inlet,Math.min(1.14,pressure*.51)))
        const strength=Math.min(1.4,(rate/525)**.68*(.152/this.d)**1.7)
        const weight=strength*(6/lanes)*Math.min(1,(ticks-i)/13)
        // Pressure ripples travel down the jet with the water. As it
        // dwindles, emit separate drops instead of a stationary thread.
        const x=feed.x+radius*(.154*Math.sin(birth*.316)+.09*Math.cos(birth*.427))
        const z=feed.z+radius*.163*Math.sin(birth*.234)
        if(strength<.14 && birth%3!==0)continue
        for(let j=strength<.14?lanes-1:0;j<lanes;j++){
          const a=j*2*pi/(lanes-1)+birth*.117
          const offset=j===lanes-1?0:radius*(.62+.13*Math.sin(birth*.41+j*3))
          this.parcel(x+offset*Math.cos(a),feed.start,z+offset*Math.sin(a),
            v,i,part,weight,birth*lanes+j,out,feed.history,advance,n)
        }
      }
    }
  }

  private parcel(x:number,y:number,z:number,fall:number,age:number,part:number,weight:number,seed:number,
    out:Runoff,state:Float64Array,advance:number,n:number){
    const {phase,speed,cos,sin,half}=this
    const strand=seed%lanes*(2*pi/(lanes-1))+seed*.016
    const noise=.81*Math.sin(strand)+.19*Math.sin(seed*17.139)
    let u=0,v=-fall,w=0,wet=false,loose=false
    const pad=Math.min(.012,half*.135)
    const margin=half-pad
    z=limit(z,-margin,margin)
    // Cache the last *whole* step in a ring indexed by birth, never a
    // partial frame. A backwards seek simply rebuilds the short window.
    const k=seed%(ticks*lanes)*fields
    if(age>advance){
      x=state[k];y=state[k+1];z=state[k+2]
      u=state[k+3];v=state[k+4];w=state[k+5]
      wet=!!state[k+6];loose=!!state[k+7]
      if(y<=bed){
        this.landed(out,x,z,weight,v,seed,n-state[k+8]+part)
        return
      }
    }
    for(let i=Math.min(advance,age-1);i>=0;i--){
      if(!i){
        state[k]=x;state[k+1]=y;state[k+2]=z
        state[k+3]=u;state[k+4]=v;state[k+5]=w
        state[k+6]=+wet;state[k+7]=+loose
      }
      const h=i?dt:dt*part
      if(!h)break
      v-=h
      x+=u*h
      y+=v*h
      z+=w*h
      if(y<=bed){
        if(i){
          state[k]=x;state[k+1]=y;state[k+2]=z
          state[k+4]=v;state[k+8]=n-i+1
        }
        this.landed(out,x,z,weight,v,seed,i?i-1+part:0)
        return
      }
      const rr=x*x+y*y
      if(rr<.135**2){
        // A central feed runs down both sides of the brass hub.
        const r=Math.sqrt(rr)||.001,c=x/r,s=y/r
        const hit=Math.min(0,u*c+v*s)
        x=c*.135;y=s*.135
        u-=hit*c;v-=hit*s
        wet=true
      }else if(rr>(inside-pad)**2 && rr<(outside+pad)**2){
        const blade=Math.round((Math.atan2(y,x)-phase[i])/step)
        const k=i*vanes+((blade%vanes)+vanes)%vanes
        const c=cos[k],s=sin[k],radial=x*c+y*s,normal=y*c-x*s
        const thickness=(radial>paddle.shoulder?.02:paddle.thickness*.5)+pad
        const approach=v*c-u*s-speed[i]*radial
        const crossed=normal*(normal-approach*h)<0
        if(radial>=inside-pad && radial<=outside+pad && (crossed || Math.abs(normal)<thickness)){
          // Project in the moving frame. Keep the sliding component,
          // including gravity along a tilted blade, and shed the rest.
          const sign=Math.sign(normal-approach*h)||1
          const push=sign*thickness-normal
          x-=push*s;y+=push*c
          if(sign*approach<0){
            const kick=Math.min(1,Math.abs(approach))
            if(!wet){
              loose=seed%7===0 && kick>.14
              w=kick*noise*(loose?.65:.469)
              const slide=kick*(.17+.54*Math.cos(strand)+.132*Math.sin(seed*5.87))
              u+=c*slide;v+=s*slide
            }
            const impulse=-approach*(loose?1.38:1.04)
            u-=s*impulse;v+=c*impulse
            wet=true
          }
        }
      }
      if(wet){
        // Surface drag damps sideways scatter. The blade ends are open.
        u*=1-h*4.55
        w*=1-h*1.63
        if(!loose && Math.abs(z)>margin){
          z=Math.sign(z)*margin
          w*=-.26
        }
      }
    }
    if(!weight)return
    if(!loose && weight>=.14*6/lanes)out.water(x,y,z,weight,u,v,w)
    const strandTip=seed%lanes===lanes-1 && weight<.28
    const trailing=wet && y<-.22 && seed%5===1
    if(loose || weight<.14*6/lanes || strandTip || trailing){
      out.spray(x,y,z,u,v,w,(loose||trailing?.0081:.016)*Math.sqrt(weight)*(.94+.32*noise))
    }
  }

  get currentAngle(){return this.phase[0]}

  private landed(out:Runoff,x:number,z:number,weight:number,v:number,seed:number,steps:number){
    const since=steps*dt
    if(since>=.48 || Math.abs(x-tray.centre)>=tray.length*.5 || Math.abs(z)>=this.half*1.064)return
    if(since<.18)out.splash(x,z,weight*Math.abs(v)*(1-since/.18))
    // A few of the fastest impacts kick up a short-lived crown. Its
    // direction and speed are attached to a parcel, not to the frame.
    if(seed%8!==2 || v>-.64 || weight<.2)return
    const a=seed*2.39
    const kick=Math.min(.341,-v*(.194+.095*Math.sin(a*7)))
    const rise=since*(kick-.5*since)
    if(rise<=0)return
    const u=.192*Math.cos(a),w=.17*Math.sin(a)
    out.spray(x+u*since,bed+.018+rise,z+w*since,u,kick-since,w,.005*Math.sqrt(weight))
  }
}
