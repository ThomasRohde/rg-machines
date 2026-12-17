import * as T from 'three/webgpu'
import type { BodySpec,Part,V3 } from '../model.ts'
import type { Surface } from './materials.ts'
import { Build,front } from './craft.ts'
import { inlaid,Plate } from './joinery.ts'
import { ring,solid } from './detail.ts'
import { turn,sides,rotateX } from '../props/rig.ts'
import { tau } from '../props/gearing.ts'
import { boss,cutRack,cutWheel,wheelPitch } from '../props/teeth.ts'
import type { Turning } from '../props/turning.ts'

const zero:V3=[0,0,0],up=rotateX(-Math.PI/2)
const metal=(m:Surface)=>m==='brass'?'steel':'brass'

/** Machine the tooth faces flat. Each facet retains its own normal at
 * the broken edges of the tooth land, conical face and spoke openings. */
export function milled(b:Build,s:Turning){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(s.vertices,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(s.uv,2))
  for(const [coat,indices] of s.finishes){
    g.setIndex(indices)
    const cut=g.toNonIndexed()
    cut.computeVertexNormals()
    b.add(cut,coat)
  }
  g.dispose()
}

export function mount(b:Build,p:Part,body:BodySpec){
  const d=p.length
  for(const s of body.shapes){
    const [x,y,z]=s.pos
    switch(s.tag){
      case 'foot':
        inlaid(b,s.size,s.pos,'maple',s.size[1]*.135,{top:plate=>{
          for(const a of sides)plate.screw(d*(p.kind==='ratchet'?.381:.176)*a,0,d*.034,'bronze')
        }})
        break
      case 'stanchion':case 'pillar':{
        solid(b,s,'walnut',.098)
        const h=s.size[1]
        for(const a of sides){
          const depth=Math.min(d*.047,h*.125)
          b.box([d*.159,depth,s.size[2]+d*.024],[x,y+a*(h*.5-depth*1.67),z],'brass',depth*.132)
        }
        break
      }
      case 'hub':{
        const h=s.size[1]/2
        b.at(s.pos,front,()=>b.turn([[0,-h],[d*.081,-h],[d*.094,-h*.884],
          [d*.094,h*.872],[d*.08,h],[0,h]],'brass',72))
        for(const a of sides)ring(b,[x,y,z+a*h*.65],.094*d,.006*d,'bronze')
        break
      }
      case 'bracket':case 'bearing':solid(b,s,'brass');break
      case 'rail':
        inlaid(b,s.size,s.pos,'bronze',d*.006,{front:plate=>{
          for(const a of sides)plate.screw(a*.275*d,0,d*.017)
          plate.line(0,0,d*.379,d*.009,'brassRim')
        }})
        break
      case 'arm':solid(b,s,'walnut');break
      case 'column':case 'spindle':solid(b,s,'steel');break
    }
  }
}

function gear(b:Build,p:Part,first:boolean){
  const {r,back,front:top,side,phase,pitch}=wheelPitch(p,first)
  const d=p.length,w=Math.min(r,d*.5)
  const m=metal(first?p.material:metal(p.material))
  milled(b,cutWheel(p,first))
  b.at(zero,side&&!first?up:undefined,()=>{
    const {depth,head}=boss(p,first)
    b.at(zero,front,()=>{
      b.turn([[0,top-.004*w],[r*.205,top-.004*w],[r*.205,top+depth*.39],
        [r*.168,top+depth],[0,top+depth]],m,72)
      if(first||!side){
        const rear=Math.min(back-d*.009,-.092*d)
        b.turn([[0,rear],[.111*r,rear],[.192*r,back],[0,back]],'bronze',72)
      }
    })
    if(first||!side)b.screw([0,0,top+depth],head,front,'bronze')
    if(!side)ring(b,[0,0,top],r*.577,r*.013,'bronze',undefined,96)
    // The tiny timing studs are centred on the unbroken spoke roots,
    // well clear of the root fillets, even on a ten tooth wheel.
    for(let i=0;i<6;i++)b.at(zero,turn(phase-pitch/2+(i+.125)*tau/6),()=>{
      b.screw([r*(side?.444:.664),0,side?top*.65:top],r*.032,front,i?m:'scarlet')
    })
  })
}

export function transmissionStock(b:Build,p:Part,body:BodySpec){
  if(body.motion==='fixed')return mount(b,p,body)
  const first=body.key.endsWith(':0')
  if(first||p.kind!=='rack')return gear(b,p,first)
  const d=p.length,l=body.shapes[0].size[0]
  milled(b,cutRack(p))
  for(const s of body.shapes)if(s.tag==='stop')solid(b,s,'bronze')
  for(const a of sides){
    b.at([0,0,a*.082*d],a<0?[0,1,0,0]:undefined,()=>{
      for(const end of sides)b.screw([end*(l*.5-d*.119),-.013*d,0],d*.049,front,p.material)
      b.box([l-.49*d,.012*d,.005*d],[0,-.013*d,.001*d],p.material,.002*d)
    })
  }
}

function windingKey(b:Build,d:number){
  const bow=new T.Shape()
  bow.moveTo(-.067*d,-.109*d)
  for(const a of [-1,1]){
    const r=Math.hypot(.084,.06)*d,y=a*.207*d
    bow.quadraticCurveTo(a*.067*d,a*.122*d,a*.084*d,y-a*.060*d)
    const t=Math.atan2(.06,.084)
    bow.absarc(0,y,r,a<0?Math.PI-t:-t,a<0?tau+t:Math.PI+t,false)
    bow.quadraticCurveTo(-a*.067*d,a*.122*d,-a*.067*d,a*.109*d)
    bow.lineTo(-a*.067*d,-a*.109*d)
    const hole=new T.Path()
    hole.absarc(0,y,.068*d,0,tau,true)
    bow.holes.push(hole)
  }
  bow.closePath()
  b.add(new T.ExtrudeGeometry(bow,{depth:d*.034,bevelSegments:4,bevelSize:d*.007,
    bevelThickness:d*.006,curveSegments:42}).translate(0,0,d*.152),'brassRim')
  b.at(zero,front,()=>b.turn([[0,d*.065],[d*.053,d*.065],[d*.044,d*.112],
    [d*.044,d*.14],[d*.06,d*.148],[d*.06,d*.192],[d*.052,d*.214],[d*.042,d*.233],[0,d*.233]],'bronze',64))
  b.screw([0,0,d*.233],d*.033,front,'steel')
}

const circle=(r:number)=>Array.from({length:112},(_,i):[number,number]=>[r*Math.cos(tau*i/112),r*Math.sin(tau*i/112)])

export function springMotor(b:Build,p:Part,body:BodySpec){
  const d=p.length,coat=p.material==='red'?'scarlet':'brass'
  if(body.motion==='fixed'){
    mount(b,p,body)
    b.at([0,p.height,0],front,()=>{
      const band=(profile:[number,number][],m:Surface)=>b.turn(profile.map(([r,z])=>[r*d,z*d]),m,112)
      band([[.448,-.475],[.48,-.475],[.495,-.466],[.5,-.451],[.5,-.427]],'brassRim')
      band([[.5,-.427],[.5,.008]],coat)
      band([[.5,.008],[.5,.04],[.495,.056],[.482,.066],[.47,.066]],'brassRim')
      band([[.373,.066],[.368,.061],[.368,.03],[0,.03]],'bronze')
    })
    b.at([0,p.height,-d*.475],[0,1,0,0],()=>{
      const back=new Plate(b,0,0,circle(d*.448))
      back.disk(0,0,d*.324,'bronze',ring=>ring.disk(0,0,d*.305,coat,cap=>cap.screw(0,0,d*.078,'brass')),96)
      for(let i=0;i<6;i++)back.screw(.394*d*Math.cos(i*tau/6),.394*d*Math.sin(i*tau/6),d*.024)
      back.flat(coat)
    })
    b.at([0,p.height,d*.066],undefined,()=>{
      const dial=new Plate(b,0,0,circle(d*.47))
      dial.circle(0,0,d*.373,112)
      for(let j=-15;j<=15;j++){
        const a=j*1.63*Math.PI/30,r=j%5?.424:.391,w=j%5?.011:.017
        const tick=(v:number,f:number):[number,number]=>[d*(v*Math.sin(a)+f*Math.cos(a)),d*(v*Math.cos(a)-f*Math.sin(a))]
        dial.insert([tick(r,w/2),tick(.457,w/2),tick(.457,-w/2),tick(r,-w/2)],j%5?'parchment':'brassRim')
      }
      dial.flat('ebony')
    })
    return
  }
  b.at(zero,front,()=>{
    b.turn([[0,.037*d],[.354*d,.037*d],[.364*d,.047*d],[.364*d,.062*d],[.354*d,.072*d]],'brass',112)
  })
  b.at([0,0,d*.072],undefined,()=>{
    const rotor=new Plate(b,0,0,circle(d*.354))
    rotor.insert([[-.028*d,.169*d],[0,.332*d],[.028*d,.169*d]],'parchment')
    for(const a of sides)rotor.screw(a*.272*d,0,.032*d,'brassRim')
    rotor.flat('forest')
  })
  windingKey(b,d)
}
