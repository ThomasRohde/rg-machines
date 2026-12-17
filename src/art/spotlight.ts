import * as T from 'three/webgpu'
import type { Part } from '../model.ts'
import { face,rotateX,sides,yaw } from '../props/rig.ts'
import { baseplate,focus } from '../props/spotlight.ts'
import { powerAt } from '../props/power-recording.ts'
import type { Build } from './craft.ts'
import { board,terminals } from './circuit.ts'
import { drive,filament,own,ring } from './detail.ts'

const tau=2*Math.PI

function yoke(b:Build,p:Part){
  const {h,d,mast,post,drop,heel,side,arm,truss}=focus(p),m=p.material
  const shoulder=.012+.039*d,joint=(shoulder+post)*.5
  b.at([mast,0,0],undefined,()=>{
    b.turn([[0,.012],[d*.095,.012],[d*.101,.012+d*.006],
      [d*.101,.012+d*.019],[d*.096,.012+d*.023],
      [d*.076,.012+d*.029],[d*.068,shoulder],[d*.055,shoulder]],m,56)
    b.cylinder(d*.055,joint-shoulder,[0,(joint+shoulder)*.5,0],'green',48)
    b.cylinder(d*.043,post-joint,[0,(post+joint)*.5,0],m,48)
    const cuff=Math.min(d*.062,(post-shoulder)*.43)
    b.cylinder(d*.064,cuff,[0,joint,0],'bronze',48)
    for(const s of sides)ring(b,[0,joint+s*cuff*.36,0],d*.063,d*.0024,m,face)
    b.box([d*.106,d*.064,side*2],[0,heel,0],m,d*.008)
  })
  for(const s of sides){
    const out=s>0?face:rotateX(-Math.PI*.5)
    b.at([mast*.5,h-drop*.5,s*side],arm,()=>{
      b.box([d*.079,truss,d*.058],[0,0,0],m,d*.008)
      b.box([d*.031,truss-d*.176,d*.004],[0,-d*.028,s*d*.028],'green',.0016*d)
    })
    b.at([mast,heel,s*side],out,()=>{
      b.cylinder(.0545*d,.077*d,[0,0,0],'green',48)
      b.screw([0,.0385*d,0],.033*d,undefined,m)
    })
    b.at([0,h,s*.489*d],out,()=>{
      b.cylinder(.102*d,.058*d,[0,.029*d,0],'green',64)
      b.cylinder(.052*d,.074*d,[0,.095*d,0],'bronze',48)
      b.cylinder(.094*d,.025*d,[0,.135*d,0],'green',64)
      ring(b,[0,.142*d,0],d*.094,d*.004,m,face)
      b.screw([0,.1475*d,0],d*.052,undefined,m)
    })
  }
}

// The vent bed closes the back of the can. Each louvre and end of
// the heat sink lands in solid stock, clear of the two pivot bosses.
function housing(b:Build,p:Part){
  const d=p.length,m=p.material
  b.turn([[0,-.653],[.272,-.653],[.308,-.648],[.379,-.602],
    [.446,-.535],[.483,-.483],[.5,-.415],[.5,.539],[.496,.56],
    [.48,.592],[.456,.63],[.42,.63],[.41,.626],[.41,.525],[0,.525]]
    .map(([r,y])=>[r*d,y*d]),'midnight',96)
  b.cylinder(.267*d,.012*d,[0,-.659*d,0],'soot',72)
  ring(b,[0,-.662*d,0],.266*d,.013*d,m,face,80)
  for(let i=-5;i<=5;i++){
    const z=i*.042*d,span=2*Math.sqrt((.266*d)**2-z*z)
    b.box([span,d*.023,.022*d],[0,-.674*d,z],'green',d*.005)
  }
  for(const y of [-.383,.513]){
    b.cylinder(.516*d,.042*d,[0,y*d,0],m,96)
    for(const s of sides)ring(b,[0,(y+s*.018)*d,0],.514*d,.005*d,m,face,96)
  }
  for(let i=0;i<20;i++)if(i%10!==0)b.at([0,0,0],yaw(i*tau/20),()=>{
    b.box([d*.037,d*.721,d*.026],[0,.058*d,d*.505],'green',d*.005)
  })
}

// A continuous glass blank with a flat back and a series of shallow
// annular prisms on its front. Each outer wall returns to the valley
// of the previous ring, leaving a round central bull's-eye.
export function fresnel(){
  const profile:[number,number][]=[[0,.59],[.407,.59],[.408,.592],[.408,.624],[.405,.626],[.399,.626]]
  for(let i=8;i>=1;i--){
    const r=.079+.04*(i-1),rise=.0014*i
    profile.push([r+.003,.626+rise],[r+.001,.626+rise*.86],[r,.626])
  }
  for(let j=1;j<=10;j++){
    const u=j/10
    profile.push([.079*(1-u),.626+.006*(2*u-u*u)])
  }
  return profile
}

/** Revolve the optical section with a real fan at each pole. Repeated
 * points in the middle of a lathe create zero-area faces. They can
 * corrupt the custom split normals on the flat exit face in Cycles. */
export function lensBlank(d:number,line=fresnel()){
  const n=112,xyz:number[]=[],normals:number[]=[],faces:number[]=[]
  for(let i=1;i<line.length;i++){
    const [a,y]=line[i-1],[b,z]=line[i]
    const len=Math.hypot(b-a,z-y),nx=(z-y)/len,ny=(a-b)/len
    const base=xyz.length/3
    for(let j=0;j<n;j++){
      const u=Math.sin(tau*j/n),v=Math.cos(tau*j/n)
      for(const [r,h] of [line[i-1],line[i]]){
        xyz.push(d*r*u,d*h,d*r*v)
        normals.push(nx*u,ny,nx*v)
      }
      const k=base+2*j,l=base+2*((j+1)%n)
      if(a)faces.push(k,l,k+1)
      if(b)faces.push(l+1,k+1,l)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  geo.setIndex(faces)
  return geo
}

function lens(b:Build,p:Part){
  const d=p.length,m=p.material
  b.turn([[.4105,.524],[.4105,.59],[.397,.59],[.394,.579],[0,.579]]
    .map(([r,y])=>[r*d,y*d]),'satin',80)
  // Turned nickel lips seat the three concentric reflector shells.
  // Leave the crescents visible through the glass even when cold.
  for(const r of [.166,.302,.39])ring(b,[0,.58*d,0],r*d,.0035*d,'satin',face,112)
  b.add(lensBlank(d),'tubeGlass')
  b.turn([[.396,.626],[.447,.626],[.457,.632],[.457,.655],[.443,.671],
    [.402,.671],[.396,.665],[.396,.626]].map(([r,y])=>[r*d,y*d]),m,96)
  ring(b,[0,.652*d,0],.401*d,.008*d,'bronze',face,96)
  for(let j=0;j<8;j++)b.at([0,0,0],yaw(j*tau/8),()=>
    b.screw([0,.671*d,.422*d],.012*d,undefined,'steel'))
}

export function lamp(b:Build,p:Part){
  const {h,d,axis}=focus(p)
  const {x,length}=baseplate(d)
  b.at([x,0,0],undefined,()=>board(b,{...p,length,width:.094}))
  terminals(b)
  yoke(b,p)
  b.at([0,h,0],axis,()=>{
    housing(b,p)
    lens(b,p)
  })
}

export function shine(g:T.Group,p:Part){
  const {h,d,tilt,reach}=focus(p),x=Math.cos(tilt),y=-Math.sin(tilt)
  const light=new T.SpotLight(0xffdf9d,0,reach,p.tune!.focus*Math.PI/360,.356,2)
  // Three's default half-metre near plane misses the whole toy.
  // The lens is just behind the light. Resolve shadows from its lip
  // all the way to the end of the throw, including a nearby flag.
  g.userData.spot=light
  light.shadow.camera.near=.002
  light.shadow.mapSize.setScalar(768)
  light.shadow.normalBias=.00031
  light.shadow.bias=-.000002
  light.shadow.radius=1.2
  light.position.set(d*x*.68,h+d*y*.68,0)
  light.target.position.set(x,h+y,0)
  g.add(light,light.target)
  own(g,()=>light.dispose())
  // Light the reflector behind the glass from the same recorded
  // circuit as the beam. A partly powered lamp stays partly lit.
  const peak=9.2*Math.max(.081,h*h)
  const zones=[[0,.164,11],[.168,.3,6],[.304,.388,3]]
  const update=zones.map(([inner,outer,energy])=>{
    const profile:[number,number][]=[[outer,.578],[outer,.58],[inner,.58]]
    if(inner)profile.push([inner,.578])
    const disk=lensBlank(d,profile)
    disk.rotateZ(-Math.PI*.5-tilt).translate(0,h,0)
    return filament(g,disk,light,energy/peak,'reflector')
  })
  drive(g,p,(part,_,take,t)=>{
    light.intensity=peak*powerAt(take,part.id,t)
    light.visible=light.intensity>0
    for(const zone of update)zone()
  })
}
