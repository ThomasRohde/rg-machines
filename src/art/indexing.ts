import type { BodySpec,Part,V3 } from '../model.ts'
import type { Surface } from './materials.ts'
import { Build,front } from './craft.ts'
import { milled,mount } from './gears.ts'
import { layer,ring,solid } from './detail.ts'
import { inlaid } from './joinery.ts'
import { face,sides,turn } from '../props/rig.ts'
import { tau } from '../props/gearing.ts'
import { orbit } from '../props/clock-layout.ts'
import { beak,clickAngle,cutBlank,deadbeat,drivePin,indexingStar,laceWheel,palletEdges,raceway } from '../props/indexing.ts'
import type { Group } from 'three/webgpu'

const zero:V3=[0,0,0]
const metal=(coat:Surface)=>coat==='brass'?'steel':'brass'

function wheels(b:Build,p:Part,body:BodySpec){
  const d=p.length,click=p.kind==='ratchet',trim=metal(p.material)
  milled(b,laceWheel(p))
  for(let i=0;i<5;i++){
    const pitch=tau/p.tune!.teeth
    const a=click?Math.atan2(.392,.197):
      deadbeat(p.tune!.teeth).pins[0]-pitch/2
    b.at(zero,turn(a+tau*(i/5+3/140)),()=>{
      b.screw([.355*d,0,(click?.056:.038)*d],.013*d,front,trim)
    })
  }
  b.screw([0,0,.097*d],.052*d,front,trim)
  ring(b,[0,0,.097*d],d*.067,d*.004,'bronze',undefined,80)
  for(const s of body.shapes)if(s.tag==='pulse'){
    b.at(s.pos,front,()=>b.turn([[0,-.044*d],[.009*d,-.044*d],[.009*d,.042*d],
      [.0075*d,.0445*d],[0,.0445*d]],trim,32))
  }
}

function pawl(b:Build,p:Part){
  const d=p.length
  b.at(zero,front,()=>b.turn([[0,-.101*d],[.067*d,-.101*d],[.08*d,-.09*d],[.08*d,.077*d],
    [.059*d,.094*d],[.059*d,.183*d],[.075*d,.184*d],[.075*d,.21*d],[.062*d,.218*d],[0,.218*d]],'bronze',80))
  b.at(zero,turn(-.239),()=>{
    inlaid(b,[.633*d,.078*d,.038*d],[.332*d,0,.172*d],'brass',d*.008,{front:plate=>{
      plate.line(0,0,d*.387,.012*d,'forest')
      plate.screw(d*.25,0,.021*d,'bronze')
    }})
  })
  b.screw([0,0,.218*d],d*.038,front,metal(p.material))
}

/** The steel click rides on the same axis inside the outer spring arm.
 * Sample its nose directly on the ramp. Even a low-rate recording can
 * cross the short return face between two consecutive frames. */
export function innerClick(g:Group,p:Part){
  const d=p.length
  const blade=layer(g,b=>{
    milled(b,cutBlank(beak,-.042,.118,d,'steel'))
    b.at(zero,turn(-.239),()=>{
      b.box([d*.77,d*.068,d*.045],[d*.392,0,d*.12],'bronze',d*.007)
      b.screw([d*.747,0,d*.1425],d*.023,front,'steel')
    })
  })
  blade.position.set(-.5*d,p.height+(p.tune!.engaged?.67:.783)*d,0)
  return (angle:number)=>{
    blade.rotation.z=p.tune!.engaged?clickAngle(angle*p.tune!.teeth/tau):0
  }
}

function anchor(b:Build,p:Part,body:BodySpec){
  const d=p.length,coat=p.material,trim=metal(coat)
  for(const s of body.shapes){
    const [x,y,z]=s.pos
    switch(s.tag){
      case 'rod':
        inlaid(b,s.size,s.pos,'walnut',d*.0054,{front:plate=>{
          plate.line(0,0,.006*d,s.size[1]-.064*d,'brassRim')
        }})
        break
      case 'fork':
        b.at(s.pos,s.rot,()=>{
          const l=s.size[0]
          inlaid(b,s.size,zero,'bronze',d*.0075,{front:plate=>{
            plate.line(0,0,l*.56,.009*d,'brassRim')
            plate.screw(l/2-.022*d,0,.012*d,'brass')
          }})
        })
        break
      case 'entry':case 'exit':{
        const path=palletEdges(p)[s.tag==='entry'?0:1]
        milled(b,cutBlank(path,-.225,-.139,d,'scarlet',false,'satin'))
        break
      }
      case 'anchor-hub':
        b.at([x,y,z],front,()=>b.turn([[0,-.113*d],[d*.054,-.113*d],[.074*d,-.104*d],
          [.074*d,.101*d],[.069*d,.113*d],[.051*d,.118*d],[0,.118*d]],'bronze',72))
        b.screw([0,0,.047*d],.037*d,front,trim)
        break
      case 'bob':{
        const r=s.size[0]*.5,t=s.size[1]*.5
        b.at(s.pos,front,()=>b.turn([[0,-t],[r*.65,-t],[r*.87,-t*.77],[r*.985,-t*.37],[r,0],
          [r*.985,t*.37],[r*.87,t*.77],[r*.71,t],[0,t]],coat,104))
        ring(b,[x,y,t],r*.618,r*.029,trim,undefined,88)
        b.screw([x,y,t],r*.24,front,'bronze')
        break
      }
    }
  }
}

export function indexingStock(b:Build,p:Part,body:BodySpec) {
  if(p.kind==='geneva')return carousel(b,p,body)
  if(body.motion==='fixed')return mount(b,p,body)
  if(body.key.endsWith(':0'))return wheels(b,p,body)
  if(p.kind==='ratchet')return pawl(b,p)
  return anchor(b,p,body)
}

function carousel(b:Build,p:Part,body:BodySpec){
  const k=p.tune!,d=p.length,h=p.height,axle=d*.5
  const n=k.slots,pitch=tau/n
  const {feedX}=orbit(p)
  if(body.motion==='fixed'){
    for(const tag of ['shelf','rim','keeper'])milled(b,raceway(p,tag)!)
    for(const s of body.shapes){
      const [x,y,z]=s.pos
      switch(s.tag){
        case 'pillar':
          b.cylinder(d*.0955,s.size[1],s.pos,'brass',88)
          b.cylinder(d*.072,d*.041,[x,h-.121*d,z],'steel',64)
          if(h>.46*d)for(const v of [.14*d,h-.25*d])
            ring(b,[x,v,z],d*.098,d*.014,'bronze',face,80)
          break
        case 'foot':
          b.at([x,0,z],undefined,()=>b.turn([[0,0],[.533*d,0],[.554*d,.018*d],
            [.554*d,.084*d],[.542*d,.102*d],[.508*d,.112*d],[0,.112*d]],'walnut',120))
          ring(b,[x,d*.042,z],d*.554,d*.009,'brass',face,112)
          for(let j=0;j<4;j++)b.screw([x+.428*d*Math.cos(j*tau/4),.112*d,z+.428*d*Math.sin(j*tau/4)],d*.037)
          break
        case 'crown':
          b.cylinder(s.size[0]*.5,s.size[1],s.pos,'walnut',160)
          break
        case 'shoe':
          inlaid(b,s.size,s.pos,'maple',d*.018,{top:plate=>{
            for(const a of sides)plate.screw(d*.166*a,0,.037*d,'bronze')
          }})
          break
        case 'mast':case 'bridge':
          solid(b,s,'walnut',.09)
          if(s.tag==='mast'){
            for(const v of [.141*d,h+.341*d])b.box([d*.153,d*.043,d*.143],[x,v,z],'brass',d*.006)
          }else{
            b.screw([x,y+s.size[1]/2,-d*1.23],d*.043)
            for(const a of sides)b.box([d*.011,d*.017,.93*d],[x+a*.062*d,y,z],'brass',d*.004)
          }
          break
        case 'bearing':
          b.cylinder(d*.0965,d*.163,s.pos,'brass',64)
          ring(b,[x,y-.051*d,z],d*.097,d*.006,'bronze',face,64)
          break
        case 'glass':case 'guide':solid(b,s,'clear',.056);break
      }
    }
    // A brass frame stands on the outboard side of the stationary rim.
    // The inside rail and the clear panes bridge the moving pockets.
    for(const side of sides)for(const j of sides){
      const x=feedX+side*d*.139,z=j*d*.135
      b.cylinder(.0175*d,1.098*d,[x,h+.674*d,z],'brass',32)
      b.screw([x,h+1.223*d,z],.017*d,undefined,'steel')
      for(const u of [.165,1.195]){
        if(side>0)b.box([d*.277,.032*d,.022*d],[feedX,h+d*u,z],'bronze',.004*d)
        if(j>0)b.box([.022*d,.032*d,.269*d],[x,h+d*u,0],'bronze',.004*d)
      }
    }
    ring(b,[axle,h-.065*d,0],d*1.256,d*.014,'bronze',face,192)
    ring(b,[axle,h+.064*d,0],d*1.256,d*.009,'brassRim',face,192)
    return
  }
  if(body.key.endsWith(':0')){
    const r=d*Math.sin(pitch*.5)
    b.turn([[0,-d*.0365],[r+.022*d,-d*.0365],[r+d*.036,-.024*d],
      [r+d*.036,.024*d],[r+d*.022,.0365*d],[0,d*.0365]],'walnut',136)
    ring(b,[0,d*.0365,0],r-.057*d,.009*d,'brass',face,128)
    b.turn([[0,-.052*d],[.068*d,-.052*d],[.091*d,-.04*d],[.091*d,.056*d],
      [.074*d,.076*d],[.074*d,.324*d],[.059*d,.336*d],[0,.336*d]],'brass',80)
    for(let i=0;i<4;i++){
      const a=tau*i/4
      b.screw([Math.cos(a)*r*.658,.0365*d,Math.sin(a)*r*.658],.029*d,undefined,'steel')
    }
    if(!k.engaged)b.cylinder(d*.025,.004*d,[-r,.038*d,0],'ebony')
    return
  }
  b.cylinder(.9255*d,.217*d,zero,'forest',160)
  for(let i=0;i<n;i++)milled(b,raceway(p,'pocket-'+i)!)
  ring(b,[0,.108*d,0],.854*d,.008*d,'brassRim',face,176)
  b.turn([[0,.103*d],[.124*d,.103*d],[.1*d,.138*d],[.1*d,.307*d],[0,.307*d]],'bronze',80)
  milled(b,indexingStar(p))
  b.turn([[0,.338*d],[.147*d,.338*d],[.135*d,.363*d],[.093*d,.377*d],[0,.377*d]],'brass',104)
  b.screw([0,d*.377,0],d*.05,undefined,'steel')
  for(let i=0;i<n;i++){
    const a=Math.PI+i*pitch,r=d*(.37+(n-4)*.073)
    b.screw([Math.cos(a)*r,.342*d,-Math.sin(a)*r],.031*d)
    b.at([.237*d*Math.cos(a),.342*d,-.237*d*Math.sin(a)],[0,Math.sin(a/2),0,Math.cos(a/2)],()=>{
      b.box([d*.099,d*.006,d*.026],zero,'brassRim',d*.002)
    })
  }
}

export function indexingPin(g:Group,p:Part){
  const d=p.length
  const pin=layer(g,b=>{
    b.turn([[0,.034*d],[.028*d,.034*d],[.028*d,.052*d],[.023*d,.057*d],
      [.023*d,.155*d],[.018*d,.164*d],[0,.164*d]],'steel',56)
    b.cylinder(d*.029,d*.015,[0,d*.17,0],'scarlet',48)
  })
  return (a:number,wheel:number)=>{
    const [x,y]=drivePin(a,wheel,p.tune!.slots)
    pin.position.set((x-.5)*d,p.height+.206*d,-y*d)
  }
}
