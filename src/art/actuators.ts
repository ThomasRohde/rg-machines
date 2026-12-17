import * as T from 'three/webgpu'
import type {Part} from '../model.ts'
import {across,rotateX} from '../props/rig.ts'
import {powerAt,poweredFor} from '../props/power-recording.ts'
import type {Build} from './craft.ts'
import {drive,layer,strand} from './detail.ts'
import {Plate} from './joinery.ts'
import {indicator,winding} from './magnetic.ts'

const pi=Math.PI,tau=2*pi
type Pair=[number,number]

/** The feeler, socket and rubber share one striking plane. The return
 * spring sits on a pair of opposed shoulders, outside the sliding fit. */
export function plunger(b:Build,p:Part,fixed:boolean){
  const d=p.length
  if(fixed){
    winding(b,p)
    b.at([.2135*d,.036,-.012],across,()=>{
      b.turn([[.01227,0],[.01227,.00038],[.01201,.00078],[.01172,.00093],
        [.01017,.00093],[.00987,.00073],[.00987,0]],'bronze',80)
    })
    return
  }
  b.at([0,0,0],across,()=>{
    const tail=-.4365*d,back=.399*d,front=.467*d
    b.turn([[0,tail+.00064],[.00245,tail+.00064],[.00312,tail+.00022],
      [.00312,tail],[.00639,tail],[.00677,tail+.00013],[.007,tail+.00053],
      [.007,tail+.00144]],'steel',72)
    b.turn([[.007,tail+.00144],[.00689,tail+.00158],[.00689,tail+.00185],
      [.007,tail+.002]],'bronze',72)
    b.turn([[.007,tail+.002],[.007,back]],'steel',72)
    b.turn([[.007,back],[.00957,back],[.00997,back-.00052],[.0119,back-.00052],
      [.0123,back],[.01478,back],[.01533,back+.00021],[.01566,back+.00067],
      [.01566,front-.00245],[.01528,front-.00219]],p.material,88)
    b.turn([[.01528,front-.00219],[.01528,front-.0019]],'bronze',88)
    b.turn([[.01528,front-.0019],[.01587,front-.00173],[.016,front-.00144],
      [.016,front-.00055],[.01589,front-.00021],[.01543,front],[.01374,front],
      [.01355,front-.00016],[.01329,front-.00016],[.01313,front],[.00521,front],
      [.00505,front-.00014]],'rubber',88)
    b.turn([[.00505,front-.00014],[.00468,front],[.00366,front],[.00338,front-.00022],
      [.00338,front-.00062]],'brassRim',64)
    b.turn([[.00338,front-.00062],[0,front-.00062]],'soot',64)
  })
}

function spring(g:T.Group,p:Part){
  const d=p.length,n=Math.round(d*63+1)
  const update=strand(g,'steel',n*36,12)
  const x=.2135*d+.00079
  let last=NaN
  return (stroke:number)=>{
    if(last===stroke)return
    last=stroke
    const l=.399*d-.00041+stroke-x
    update(Math.min(.00076,Math.max(.00002,.43*l/n)),(v,u)=>{
      const a=tau*n*u
      v.set(x+l*u,.036+.01088*Math.cos(a),-.012+.01088*Math.sin(a))
    })
  }
}

/** A pressed brass grille. The slots are cut through the sheet so the
 * moving diaphragm is visible under the bridges from either side. */
function grille(b:Build){
  const plate=new T.Shape()
  plate.absarc(0,0,.01794,0,tau,false)
  for(let i=-3;i<=3;i++){
    const y=i*.00441,r=.00133,h=Math.sqrt(.01693**2-y*y)-r
    const slot=new T.Path()
    slot.moveTo(-h,y+r)
    slot.lineTo(h,y+r)
    slot.absarc(h,y,r,pi*.5,-pi*.5,true)
    slot.lineTo(-h,y-r)
    slot.absarc(-h,y,r,-pi*.5,-pi*1.5,true)
    slot.closePath()
    plate.holes.push(slot)
  }
  const cover=new T.ExtrudeGeometry(plate,{depth:.00108,curveSegments:32,steps:1,
    bevelSize:.000105,bevelThickness:.00011,bevelSegments:3})
  b.add(cover.rotateX(-pi*.5).translate(0,.04738,0),'brass')
}

export function sounder(b:Build,p:Part){
  const coat=p.material==='red'?'scarlet':'porcelain'
  b.at([0,0,-.011],undefined,()=>{
    b.turn([[0,.012],[.02988,.012],[.03056,.01231],[.031,.01321],[.031,.01521],
      [.03078,.01604],[.03028,.01669],[.02989,.01697]],coat,96)
    b.turn([[.02989,.01697],[.03007,.01714],[.03007,.01801],[.02971,.01834]],'brassRim',96)
    b.turn([[.02971,.01834],[.02937,.01881],[.02883,.04266],[.02868,.04451],
      [.02826,.04573],[.02755,.04698],[.0268,.04779],[.02622,.04827]],coat,96)
    b.at([0,.04827,0],rotateX(-pi*.5),()=>{
      const face=new Plate(b,0,0,Array.from({length:96},(_,i):Pair=>[
        .02622*Math.cos(i*tau/96),.02622*Math.sin(i*tau/96)]))
      face.circle(0,0,.01949,96)
      for(let i=0;i<6;i++)face.screw(.02294*Math.cos(i*pi/3),.02294*Math.sin(i*pi/3),.00188,'bronze')
      face.flat(coat)
    })
    b.turn([[.01949,.04827],[.01936,.04871],[.01911,.04894],[.01843,.04894],
      [.01813,.04873],[.01787,.04842],[.01787,.04735]],'brassRim',96)
    b.turn([[.01787,.04735],[.01787,.0398],[.01787,.035],[0,.035]],'soot',96)
    grille(b)
  })
}

function soundCone(g:T.Group){
  const rim=layer(g,b=>b.turn([[.01787,0],[.0173,.00008],[.0169,.00045],[.0164,.00157],
    [.01592,.00191],[.01527,.00199],[.01488,.00179],[.0145,.00164],
    [.01408,.00177],[.0132,.0027]],'rubber',80))
  const disk=layer(g,b=>{
    b.turn([[0,-.00019],[.0132,-.00019],[.0132,0],[.01293,.00019],
      [.01135,.00019],[.01102,.00004],[.01033,.00004],[.01006,.00019],
      [.00717,.00019],[.00658,.00032],[.00471,.00058],[.00295,.00072],[0,.00081]],'brassRim',80)
  })
  rim.position.set(0,.0398,-.011)
  disk.position.z=-.011
  return (travel:number)=>{
    const height=.0027+travel
    rim.scale.y=height/.0027
    disk.position.y=rim.position.y+height
  }
}

export function actuator(g:T.Group,p:Part){
  const lamps=indicator(g)
  const coil=p.kind==='solenoid'?spring(g,p):undefined
  const cone=p.kind==='buzzer'?soundCone(g):undefined
  drive(g,p,(part,groups,take,t)=>{
    const level=powerAt(take,part.id,t)
    lamps[0].visible=level===0
    lamps[1].visible=level>0
    if(coil){
      const key=groups.get(part.id+':0')
      const at=key?.position,b=g.position
      coil(at?(at.x-b.x)*Math.cos(part.yaw)-(at.z-b.z)*Math.sin(part.yaw):0)
    }
    if(cone){
      const age=level?poweredFor(take,part.id,t):0
      cone(.00156*level*Math.sin(tau*age*part.tune!.pitch))
    }
  })
}
