import * as T from 'three/webgpu'
import type {Part, Take} from '../model.ts'
import { tray } from '../props/water-layout.ts'
import { layer, own, particles, releaseDetails } from './detail.ts'
import { surface } from './materials.ts'
import { bed, WheelFlow, type Runoff } from './wheel-flow.ts'
import { runoffSurface } from './water-surface.ts'
import { jets,trayArrival } from './water-jet.ts'

const limit=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v))

// Local X runs from the closed end to the spout. The mesh remains below
// the rim, including at the crest of the waves entering from the paddles.
function pool(group:T.Group,d:number,w:number){
  const cols=50,rows=18
  const mesh=new T.PlaneGeometry(1,1,cols,rows).rotateX(-Math.PI*.5)
  mesh.boundingSphere=new T.Sphere(new T.Vector3(d*tray.centre,d*bed,0),Math.hypot(d*tray.length*.51,w*.54))
  const sheet=layer(group,b=>b.add(mesh,'shallows'),true)
  const position=mesh.getAttribute('position') as T.BufferAttribute
  position.setUsage(T.DynamicDrawUsage)
  const unit=Math.sqrt(d/9.81)
  return (t:number,start:number,level:number,rate:number,splash:number,cx:number,cz:number)=>{
    const age=(t-start)/unit,time=t/unit
    const motion=Math.min(1,rate/460+splash*.041)
    const depth=.051*level+.006*motion
    sheet.visible=depth>.0001 && age>0
    if(!sheet.visible)return
    const amplitude=Math.min(depth*.55,.0082)*motion
    const coverage=Math.sqrt(Math.min(1,level*18+rate/460+splash*.005))
    // Open outwards from the impact before the first water spills over.
    const reach=2.31*age
    const near=Math.max(-w/d*.528,cz-reach)
    const far=Math.min(w/d*.528,cz+reach)
    for(let j=0;j<=rows;j++){
      const column=near+(far-near)*j/rows
      const arc=Math.sqrt(Math.max(0,reach*reach-(column-cz)**2))
      const left=Math.max(tray.centre-tray.length*.5+.013,cx-arc)
      const right=Math.min(tray.centre+tray.length*.5-.013,cx+arc)
      for(let i=0;i<=cols;i++){
        const x=left+(right-left)*i/cols
        // Once the stored water is gone, leave a narrowing runnel
        // between the last impacts and the mouth of the spillway.
        const tail=1-coverage
        const reachMouth=i/cols
        const width=coverage*(1+tail*(.156*Math.sin(x*25-time*2)+.32-.55*reachMouth))
        const meander=tail*coverage*(1-reachMouth)*(.41*cz+w/d*.087*Math.sin(x*16-time*3))
        const z=column*width+meander
        const r=Math.hypot(x-cx,z-cz)
        const wave=Math.sin(r*78-time*6.2)*Math.min(1,splash*.07)/(1+r*9)
        const current=Math.sin(x*28-time*3.58+z*6)*.19+Math.sin(x*46-time*5.61-z*16)*.15
        const ripple=wave+current+.19*Math.sin(x*81+z*52-time*5.177)
        const height=limit(depth+amplitude*ripple,.00005,.057)
        position.setXYZ(j*(cols+1)+i,x*d,d*(bed+height*limit((reach-r)*16,0,1)),z*d)
      }
    }
    position.needsUpdate=true
    mesh.computeVertexNormals()
  }
}

export function millWater(group:T.Group,wheel:Part){
  const {length:d,width:w,height:h}=wheel
  const origin=new T.Group()
  group.add(origin)
  own(group,()=>releaseDetails(origin))
  origin.position.y=h
  const surfaceLevel=pool(origin,d,w)
  const drops=particles(origin,new T.SphereGeometry(1,10,7),320,['foam'])
  drops.material=surface('cascade')
  const rotation=new T.Quaternion(),direction=new T.Vector3(),up=new T.Vector3(0,1,0)
  const m=new T.Matrix4(),point=new T.Vector3(),scale=new T.Vector3()
  let cached:Take|undefined,flow:WheelFlow|undefined,start=0
  let sheet:ReturnType<typeof runoffSurface>|undefined
  let streaming=false
  let impulse=0,cx=0,cz=0
  const out:Runoff={
    water(x,y,z,weight,u,v,q){
      if(!streaming){
        sheet!.reset()
        streaming=true
      }
      sheet!.water(x,y,z,weight,u,v,q)
    },
    spray(x,y,z,u,v,q,r){
      if(drops.count>=drops.instanceMatrix.count || r<.0017 || y<=bed)return
      direction.set(u,v,q)
      const stretch=Math.min(3,1+direction.length()*.9)
      rotation.setFromUnitVectors(up,direction.normalize())
      point.set(x*d,y*d,z*d)
      scale.set(r*d,r*d*stretch,r*d)
      drops.setMatrixAt(drops.count++,m.compose(point,rotation,scale))
    },
    splash(x,z,amount){
      impulse+=amount
      cx+=x*amount
      cz+=z*amount
    },
  }
  return (part:Part,take:Take|undefined,t:number,level:number,rate:number)=>{
    origin.visible=!!take
    if(!take){cached=flow=undefined;return}
    if(take!==cached){
      cached=take
      flow=new WheelFlow(take,part)
      // Bind the changing surface before sampling the first (often dry)
      // exposure. Wheels with no incoming stream do not need a volume.
      if(!sheet&&Array.from(jets(take).values()).some(r=>r.to?.id===part.id))
        sheet=runoffSurface(origin,d,w)
      start=trayArrival(take,part)
    }
    impulse=cx=cz=drops.count=0
    streaming=false
    flow!.sample(t,out)
    if(streaming)sheet!.draw()
    else if(sheet)sheet.shell.visible=false
    drops.visible=drops.count>0
    if(drops.visible)drops.instanceMatrix.needsUpdate=true
    surfaceLevel(t,start,level,rate,impulse,impulse?cx/impulse:0,impulse?cz/impulse:0)
  }
}
