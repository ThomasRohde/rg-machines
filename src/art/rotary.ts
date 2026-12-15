import * as T from 'three/webgpu'
import type { BodySpec,Part,Take,V3 } from '../model.ts'
import { Build,front } from './craft.ts'
import { layer,drive,solid,ring } from './detail.ts'
import { mount } from './gears.ts'
import { inlaid,Plate } from './joinery.ts'
import { finishTurning } from './turning.ts'
import { sides,turn } from '../props/rig.ts'
import { tau } from '../props/gearing.ts'
import { eccentric,flyCasting } from '../props/rotary.ts'

const zero:V3=[0,0,0]
const metal=(p:Part)=>p.material==='brass'?'steel':'brass'

function fixed(b:Build,p:Part,body:BodySpec){
  mount(b,p,body)
  const d=p.length
  for(const s of body.shapes){
    const [x,y,z]=s.pos
    switch(s.tag){
      case 'pedestal':case 'tower':
        solid(b,s,'walnut',.08)
        if(s.tag==='pedestal')for(const a of sides)b.box([d*.16,.046*d,.188*d],
          [x,y+a*(s.size[1]*.5-.061*d),z],'brass',d*.005)
        break
      case 'liner':case 'lip':solid(b,s,'bronze',.052);break
      case 'slideway':
        solid(b,s,'brass',.063)
        b.screw([x,y,z+d*.0645],d*.013,front,'steel')
        break
      case 'deck':
        inlaid(b,s.size,s.pos,'bronze',.005*d,{top:plate=>{
          for(const a of sides)plate.line(0,d*.036*a,s.size[0]-d*.052,.017*d,'steel')
        },front:plate=>{
          const end=s.size[0]/2-.069*d
          for(const a of sides)plate.screw(a*end,0,.022*d,'brass')
          plate.line(0,0,end*2-.147*d,.011*d,'brassRim')
        }})
        break
    }
  }
}

function flywheel(b:Build,p:Part){
  const d=p.length
  finishTurning(b,flyCasting(p))
  for(let i=0;i<7;i++){
    const a=tau*(i+.5)/7+.145
    for(const side of sides)b.at(zero,turn(a),()=>{
      b.screw([0,d*.441,d*.068*side],d*.019,side===1?front:[-Math.SQRT1_2,0,0,Math.SQRT1_2],metal(p))
    })
  }
  b.screw([0,0,d*.136],d*.038,front,metal(p))
  ring(b,[0,0,d*.136],d*.056,.004*d,'brassRim',undefined,80)
}

function faceWheel(b:Build,p:Part){
  const d=p.length,cam=p.kind==='cam',off=cam?eccentric(p,0).y:0
  const r=d*(cam?.5:.556),z=d*(cam?.067:.052),coat=p.material==='red'?'scarlet':p.material
  const end=r-.018*d
  b.at([0,off,0],front,()=>{
    b.turn([[end,-z],[r-.009*d,-z+.002*d],[r-.002*d,-z+.008*d],[r,-z+.017*d],
      [r,z-.017*d],[r-.002*d,z-.008*d],[r-.009*d,z-.002*d],[end,z]],cam?'satin':coat,144)
  })
  for(const side of sides)b.at([0,off,z*side],side<0?[0,1,0,0]:undefined,()=>{
    const blank=new Plate(b,0,0,Array.from({length:144},(_,i)=>[Math.cos(tau*i/144)*end,Math.sin(tau*i/144)*end]))
    const radius=cam?.464:.423
    blank.disk(0,0,radius*d,metal(p),field=>{
      field.disk(0,0,(radius-.016)*d,coat,inner=>{
        if(cam){
          for(let i=0;i<3;i++){
            const t=(i+1)*Math.PI/2
            inner.screw(.36*d*Math.sin(t),.36*d*Math.cos(t),d*.025,'bronze')
          }
        }else{
          // A flush segment of dense metal balances the eccentric pin.
          const strip=(t:number,u:number):[number,number]=>[side*d*u*Math.cos(t),d*u*Math.sin(t)]
          const arc=Array.from({length:33},(_,i)=>(i-16)*.056)
          inner.insert([...arc.map(t=>strip(t,.368)),...arc.reverse().map(t=>strip(t,.264))],metal(p),counter=>{
            for(const a of sides)counter.screw(...strip(a*.65,.316),d*.023,'bronze')
          })
        }
      },128)
    },128)
    blank.flat(coat)
  })
  b.at(zero,front,()=>b.turn([[0,-.106*d],[.063*d,-.106*d],[.093*d,-.087*d],
    [.105*d,-.068*d],[.105*d,.071*d],[.084*d,.091*d],[.062*d,.111*d],[0,.111*d]],'bronze',96))
  b.screw([0,0,.111*d],.034*d,front,metal(p))
}

/** The crosshead and wheel pins carry the rod clear of both faces. */
function journalPin(b:Build,d:number,x:number,start:number,base:number){
  b.at([x,0,-base],front,()=>{
    b.turn([[0,start],[.048*d,start],[.048*d,start+d*.016],[.0345*d,start+d*.024],
      [.0345*d,.335*d],[.061*d,.336*d],[.061*d,.35*d],[.048*d,.358*d],[0,.358*d]],'bronze',72)
  })
  b.screw([x,0,d*.358-base],.038*d,front,'steel')
}

export function rotaryStock(b:Build,p:Part,body:BodySpec) {
  const d=p.length
  if(body.motion==='fixed')return fixed(b,p,body)
  if(p.kind==='flywheel')return flywheel(b,p)
  if(body.key.endsWith(':0')){
    faceWheel(b,p)
    if(p.kind==='crank')journalPin(b,d,-d*.5,d*.05,0)
    return
  }
  if(p.kind==='crank'){
    const block=body.shapes[0]
    inlaid(b,block.size,zero,'walnut',d*.017,{front:plate=>{
      for(const a of sides){
        const x=a*d*.131,w=d*.0205,h=d*.1255
        plate.insert([[x-w,-h],[x+w,-h],[x+w,h],[x-w,h]],'brass',strap=>{
          for(const j of sides)strap.screw(x,j*d*.097,d*.012,'bronze')
        })
      }
    },back:plate=>{
      for(const a of sides)plate.screw(a*d*.131,0,d*.028,'bronze')
    }})
    journalPin(b,d,0,d*.176,d*.124)
    return
  }
  for(const s of body.shapes){
    if(s.tag==='anvil')inlaid(b,s.size,s.pos,'maple',d*.019,{top:plate=>{
      for(const a of sides)plate.screw(a*d*.237,-.172*d,.027*d,'bronze')
      plate.line(0,d*.173,.521*d,.014*d,'walnut')
    }})
    if(s.tag==='flange')solid(b,s,'bronze')
    if(s.tag==='shaft')solid(b,s,'brass')
  }
  b.at([0,0,-d*.151],front,()=>b.turn([[0,0],[.041*d,0],[.041*d,.085*d],[.023*d,.09*d],
    [.023*d,.205*d],[.035*d,.207*d],[.035*d,.213*d],[0,.213*d]],'bronze',72))
  b.screw([0,0,.062*d],.019*d,front,'brass')
}

export function connectingRod(g:T.Group,p:Part) {
  const d=p.length,L=d*p.tune!.rod,r=d*.078,w=d*.038,h=d*.025
  const rod=layer(g,b=>{
    const cut=new T.Shape()
    const offset=Math.asin(w/r),run=Math.sqrt(r*r-w*w)
    cut.moveTo(run,w)
    cut.absarc(0,0,r,offset,tau-offset,false)
    cut.lineTo(L-run,-w)
    cut.absarc(L,0,r,Math.PI+offset,3*Math.PI-offset,false)
    cut.closePath()
    for(const x of [0,L]){
      const bore=new T.Path()
      bore.absarc(x,0,d*.041,0,tau,true)
      cut.holes.push(bore)
    }
    b.add(new T.ExtrudeGeometry(cut,{depth:2*h,bevelSegments:3,bevelSize:.004*d,
      bevelThickness:.004*d,curveSegments:44}).translate(0,0,-h),'brass')
    b.box([L-.215*d,.019*d,.009*d],[L*.5,0,.03*d],'brassRim',d*.004)
  })
  return (angle:number,x:number)=>{
    const u=d*.5*Math.cos(angle),v=d*.5*Math.sin(angle)
    rod.position.set(-u,p.height-v,d*.306)
    rod.rotation.z=Math.atan2(v,x+u)
    // Legacy takes may contain solver drift. Keep each bore centred
    // on its recorded pin. New recordings keep the nominal rod length.
    rod.scale.x=Math.hypot(x+u,v)/L
  }
}

/** Integrate the tangential speed at the contact in the roller frame.
 * During a ballistic separation the roller coasts on its bearing. */
export function tipTurns(take:Take,p:Part){
  const a=take.keys.indexOf(p.id+':0'),b=take.keys.indexOf(p.id+':1')
  const s=Math.sin(p.yaw/2),c=Math.cos(p.yaw/2),r=p.length*.074
  const stride=take.keys.length*7
  const turns=new Float64Array(take.samples.length/stride),track=take.samples
  let last=0,previous=0,speed=0
  for(let i=0;i<turns.length;i++){
    const j=i*stride+a*7
    const y=track[i*stride+b*7+1]-p.pos[1]-p.height
    const angle=2*Math.atan2(track[j+5]*c+track[j+3]*s,track[j+6]*c+track[j+4]*s)
    const delta=Math.atan2(Math.sin(angle-last),Math.cos(angle-last))
    if(i){
      const cam=eccentric(p,last+.5*delta)
      const u=(previous+y)*.5
      const contact=Math.hypot(cam.x,u-cam.y)
      if(contact<.575*p.length){
        speed=((r-u*(u-cam.y)/contact)*delta-(y-previous)*cam.x/contact)/r
      }else speed*=Math.exp(-1.9/take.fps)
      turns[i]=turns[i-1]+speed
    }
    last=angle
    previous=y
  }
  return turns
}

export function followerWheel(g:T.Group,p:Part){
  const d=p.length,cache=new WeakMap<Take,Float64Array>()
  const wheel=layer(g,b=>{
    b.at(zero,front,()=>b.turn([[d*.026,-.0525*d],[d*.068,-.0525*d],[.074*d,-.048*d],
      [.074*d,.048*d],[d*.068,.0525*d],[d*.026,.0525*d],[d*.026,-.0525*d]],'steel',96))
    b.box([.013*d,.02*d,.004*d],[0,.049*d,.0525*d],'scarlet',.002*d)
  })
  drive(g,p,(_part,_groups,take,t)=>{
    if(!take){wheel.rotation.z=0;return}
    if(!cache.has(take))cache.set(take,tipTurns(take,p))
    const seq=cache.get(take)!
    const at=Math.max(0,Math.min(seq.length-1,t*take.fps)),i=Math.floor(at),f=at-i
    wheel.rotation.z=seq[i]*(1-f)+seq[Math.ceil(at)]*f
  })
}
